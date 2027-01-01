import 'server-only'
import { randomBytes } from 'node:crypto'
import {
  aes256CbcEncrypt,
  rsaOaepSha256Encrypt,
  sha256Base64,
  sha256Base64Url,
} from '@/lib/ksef-crypto'
import { KSEF_ENV_URLS, formatDateForQr, normalizeNip, type KsefEnvironment } from '@/lib/ksef-types'
import { FA3_SCHEMA_VERSION, FA3_SYSTEM_CODE } from '@/lib/ksef-xml'

type KsefCertEntry = {
  certificate: string
  validFrom: string
  validTo: string
  usage: string[]
}

const REQUEST_TIMEOUT_MS = 15_000

async function ksefFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  })
}

async function readErrorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')
  if (!text) return `Błąd KSeF (HTTP ${response.status}).`
  try {
    const parsed = JSON.parse(text) as {
      exception?: { exceptionDetailList?: Array<{ exceptionDescription?: string; exceptionCode?: number }> }
      status?: { description?: string; details?: string[] }
      title?: string
      detail?: string
    }
    const detail = parsed.exception?.exceptionDetailList?.[0]
    if (detail?.exceptionDescription) {
      return detail.exceptionCode
        ? `${detail.exceptionDescription} (kod ${detail.exceptionCode})`
        : detail.exceptionDescription
    }
    if (parsed.status?.description) {
      const extra = parsed.status.details?.length ? ` (${parsed.status.details.join('; ')})` : ''
      return `${parsed.status.description}${extra}`
    }
    return parsed.detail || parsed.title || `Błąd KSeF (HTTP ${response.status}).`
  } catch {
    return text.slice(0, 260)
  }
}

function baseUrl(env: KsefEnvironment): string {
  return KSEF_ENV_URLS[env].api
}

/** Fetches active KSeF v2 public key certificates and picks the valid one for the requested usage. */
export async function getKsefPublicCertificate(
  env: KsefEnvironment,
  usage: 'KsefTokenEncryption' | 'SymmetricKeyEncryption',
): Promise<string> {
  const response = await ksefFetch(`${baseUrl(env)}/security/public-key-certificates`)
  if (!response.ok) {
    throw new Error(`Nie udało się pobrać certyfikatów KSeF: ${await readErrorMessage(response)}`)
  }
  const certs = (await response.json()) as KsefCertEntry[]
  const now = Date.now()
  const matching = certs.filter((entry) => {
    const uses = Array.isArray(entry.usage) ? entry.usage : []
    const from = Date.parse(entry.validFrom)
    const to = Date.parse(entry.validTo)
    return uses.includes(usage) && (!Number.isFinite(from) || from <= now) && (!Number.isFinite(to) || to >= now)
  })
  const picked = matching[0] ?? certs.find((entry) => Array.isArray(entry.usage) && entry.usage.includes(usage))
  if (!picked?.certificate) {
    throw new Error(`Brak aktywnego certyfikatu KSeF dla operacji ${usage}.`)
  }
  return picked.certificate
}

export type KsefAuthTokens = {
  accessToken: string
  refreshToken?: string
}

/**
 * Authenticates in KSeF API v2 using a taxpayer's KSeF token:
 * 1) POST /auth/challenge
 * 2) RSA-OAEP-SHA256 encrypt `${token}|${timestampMs}`
 * 3) POST /auth/ksef-token
 * 4) Poll GET /auth/{referenceNumber} until status 200
 * 5) POST /auth/token/redeem
 */
export async function authenticateWithKsefToken(params: {
  env: KsefEnvironment
  nip: string
  token: string
}): Promise<KsefAuthTokens> {
  const api = baseUrl(params.env)
  const nip = normalizeNip(params.nip)
  const token = params.token.trim()
  if (!token) throw new Error('Brak tokena KSeF w ustawieniach.')

  const [challengeRes, tokenCert] = await Promise.all([
    ksefFetch(`${api}/auth/challenge`, { method: 'POST' }),
    getKsefPublicCertificate(params.env, 'KsefTokenEncryption'),
  ])

  if (!challengeRes.ok) {
    throw new Error(`Nie udało się pobrać wyzwania KSeF: ${await readErrorMessage(challengeRes)}`)
  }
  const challengeData = (await challengeRes.json()) as { challenge: string; timestamp?: string; timestampMs?: number }
  const timestampMs =
    typeof challengeData.timestampMs === 'number'
      ? challengeData.timestampMs
      : challengeData.timestamp
        ? Date.parse(challengeData.timestamp)
        : Date.now()

  const encryptedToken = rsaOaepSha256Encrypt(tokenCert, Buffer.from(`${token}|${timestampMs}`, 'utf8'))

  const authRes = await ksefFetch(`${api}/auth/ksef-token`, {
    method: 'POST',
    body: JSON.stringify({
      challenge: challengeData.challenge,
      contextIdentifier: { type: 'Nip', value: nip },
      encryptedToken,
    }),
  })
  if (!authRes.ok) {
    throw new Error(`Błąd uwierzytelniania tokenem KSeF: ${await readErrorMessage(authRes)}`)
  }

  const authData = (await authRes.json()) as {
    referenceNumber: string
    authenticationToken: { token: string }
  }
  const tempToken = authData.authenticationToken?.token
  if (!tempToken || !authData.referenceNumber) {
    throw new Error('KSeF nie zwrócił tokena tymczasowego autoryzacji.')
  }

  // Poll asynchronous auth status (usually finishes in 1-2s).
  let ready = false
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 400 : 800))
    const statusRes = await ksefFetch(`${api}/auth/${encodeURIComponent(authData.referenceNumber)}`, {
      headers: { Authorization: `Bearer ${tempToken}` },
    })
    if (!statusRes.ok) {
      throw new Error(`Nie udało się sprawdzić statusu logowania KSeF: ${await readErrorMessage(statusRes)}`)
    }
    const statusData = (await statusRes.json()) as { status?: { code?: number; description?: string; details?: string[] } }
    const code = statusData.status?.code ?? 0
    if (code === 200) {
      ready = true
      break
    }
    if (code >= 400) {
      const extra = statusData.status?.details?.length ? ` (${statusData.status.details.join('; ')})` : ''
      throw new Error(statusData.status?.description ? `${statusData.status.description}${extra}` : `Autoryzacja KSeF odrzucona (kod ${code}).`)
    }
  }
  if (!ready) {
    throw new Error('Przekroczono czas oczekiwania na autoryzację w KSeF. Spróbuj ponownie za chwilę.')
  }

  const redeemRes = await ksefFetch(`${api}/auth/token/redeem`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tempToken}` },
  })
  if (!redeemRes.ok) {
    throw new Error(`Nie udało się odebrać tokena sesji KSeF: ${await readErrorMessage(redeemRes)}`)
  }
  const redeemed = (await redeemRes.json()) as {
    accessToken?: { token?: string } | string
    refreshToken?: { token?: string } | string
  }
  const accessToken = typeof redeemed.accessToken === 'string' ? redeemed.accessToken : redeemed.accessToken?.token
  const refreshToken = typeof redeemed.refreshToken === 'string' ? redeemed.refreshToken : redeemed.refreshToken?.token
  if (!accessToken) {
    throw new Error('KSeF nie zwrócił tokena dostępowego (accessToken).')
  }
  return { accessToken, refreshToken }
}

export type KsefSendResult = {
  sessionRef: string
  invoiceRef: string
  ksefNumber: string | null
  accepted: boolean
  rejected: boolean
  statusDescription: string | null
  qrUrl: string
}

export function buildKsefQrUrl(params: {
  env: KsefEnvironment
  sellerNip: string
  issueDate: string
  xml: string
}): string {
  const hash = sha256Base64Url(Buffer.from(params.xml, 'utf8'))
  const datePart = formatDateForQr(params.issueDate)
  return `${KSEF_ENV_URLS[params.env].qr}/${normalizeNip(params.sellerNip)}/${datePart}/${hash}`
}

/** Sends a single FA(3) XML invoice inside an interactive online session and closes it afterwards. */
export async function sendInvoiceViaKsefOnline(params: {
  env: KsefEnvironment
  accessToken: string
  sellerNip: string
  issueDate: string
  xml: string
}): Promise<KsefSendResult> {
  const api = baseUrl(params.env)
  const symCert = await getKsefPublicCertificate(params.env, 'SymmetricKeyEncryption')
  const aesKey = randomBytes(32)
  const iv = randomBytes(16)
  const encryptedSymmetricKey = rsaOaepSha256Encrypt(symCert, aesKey)

  const openRes = await ksefFetch(`${api}/sessions/online`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${params.accessToken}` },
    body: JSON.stringify({
      formCode: {
        systemCode: FA3_SYSTEM_CODE,
        schemaVersion: FA3_SCHEMA_VERSION,
        value: 'FA',
      },
      encryption: {
        encryptedSymmetricKey,
        initializationVector: iv.toString('base64'),
      },
    }),
  })
  if (!openRes.ok) {
    throw new Error(`Nie udało się otworzyć sesji wysyłki KSeF: ${await readErrorMessage(openRes)}`)
  }
  const opened = (await openRes.json()) as { referenceNumber: string }
  const sessionRef = opened.referenceNumber

  const xmlBuffer = Buffer.from(params.xml, 'utf8')
  const encryptedBuffer = aes256CbcEncrypt(aesKey, iv, xmlBuffer)

  let invoiceRef = ''
  try {
    const sendRes = await ksefFetch(`${api}/sessions/online/${encodeURIComponent(sessionRef)}/invoices`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${params.accessToken}` },
      body: JSON.stringify({
        invoiceHash: sha256Base64(xmlBuffer),
        invoiceSize: xmlBuffer.length,
        encryptedInvoiceHash: sha256Base64(encryptedBuffer),
        encryptedInvoiceSize: encryptedBuffer.length,
        encryptedInvoiceContent: encryptedBuffer.toString('base64'),
      }),
    })
    if (!sendRes.ok) {
      throw new Error(`KSeF odrzucił wysyłkę faktury: ${await readErrorMessage(sendRes)}`)
    }
    const sentData = (await sendRes.json()) as { referenceNumber: string }
    invoiceRef = sentData.referenceNumber
  } finally {
    await ksefFetch(`${api}/sessions/online/${encodeURIComponent(sessionRef)}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${params.accessToken}` },
    }).catch(() => {})
  }

  let ksefNumber: string | null = null
  let accepted = false
  let rejected = false
  let statusDescription: string | null = null

  for (let attempt = 0; attempt < 4; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 500 : 900))
    const status = await checkKsefInvoiceStatus({
      env: params.env,
      accessToken: params.accessToken,
      sessionRef,
      invoiceRef,
    }).catch(() => null)
    if (!status) continue
    ksefNumber = status.ksefNumber
    accepted = status.accepted
    rejected = status.rejected
    statusDescription = status.statusDescription
    if (accepted || rejected) break
  }

  return {
    sessionRef,
    invoiceRef,
    ksefNumber,
    accepted,
    rejected,
    statusDescription,
    qrUrl: buildKsefQrUrl({
      env: params.env,
      sellerNip: params.sellerNip,
      issueDate: params.issueDate,
      xml: params.xml,
    }),
  }
}

export async function checkKsefInvoiceStatus(params: {
  env: KsefEnvironment
  accessToken: string
  sessionRef: string
  invoiceRef: string
}): Promise<{ ksefNumber: string | null; accepted: boolean; rejected: boolean; statusDescription: string | null }> {
  const api = baseUrl(params.env)
  const response = await ksefFetch(
    `${api}/sessions/${encodeURIComponent(params.sessionRef)}/invoices/${encodeURIComponent(params.invoiceRef)}`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } },
  )
  if (!response.ok) {
    throw new Error(`Nie udało się sprawdzić statusu faktury: ${await readErrorMessage(response)}`)
  }
  const data = (await response.json()) as {
    ksefNumber?: string
    status?: { code?: number; description?: string; details?: string[] }
  }
  const code = data.status?.code ?? 0
  const extra = data.status?.details?.length ? ` (${data.status.details.join('; ')})` : ''
  return {
    ksefNumber: data.ksefNumber ?? null,
    accepted: code === 200 || Boolean(data.ksefNumber),
    rejected: code >= 400,
    statusDescription: data.status?.description ? `${data.status.description}${extra}` : null,
  }
}
