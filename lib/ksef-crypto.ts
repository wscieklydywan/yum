import 'server-only'
import {
  X509Certificate,
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  publicEncrypt,
  randomBytes,
} from 'node:crypto'

const SECRET_VERSION = 'v1'

function deriveStorageKey(): Buffer {
  const material = process.env.KSEF_ENCRYPTION_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!material) {
    throw new Error('Brak klucza szyfrującego na serwerze (KSEF_ENCRYPTION_KEY lub SUPABASE_SERVICE_ROLE_KEY).')
  }
  return createHash('sha256').update(`ksef-token-storage:${material}`).digest()
}

/** Encrypts a KSeF API token at rest in Supabase using AES-256-GCM. */
export function encryptKsefSecret(plaintext: string): string {
  const key = deriveStorageKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${SECRET_VERSION}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
}

/** Decrypts a stored KSeF API token on the server only. Never return the result to the client. */
export function decryptKsefSecret(stored: string): string {
  const parts = stored.split(':')
  if (parts.length !== 4 || parts[0] !== SECRET_VERSION) {
    throw new Error('Nieprawidłowy format zapisanego tokena KSeF.')
  }
  const key = deriveStorageKey()
  const iv = Buffer.from(parts[1], 'base64')
  const tag = Buffer.from(parts[2], 'base64')
  const data = Buffer.from(parts[3], 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

export function maskKsefToken(token: string): string {
  const clean = token.trim()
  if (clean.length <= 6) return '••••••'
  return `••••${clean.slice(-4)}`
}

/** Converts a base64-encoded DER X.509 certificate (returned by KSeF API v2) into a PEM certificate string. */
export function derBase64ToPem(derBase64: string): string {
  const clean = derBase64.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const lines = clean.match(/.{1,64}/g) ?? [clean]
  return `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----\n`
}

/** Encrypts bytes using RSAES-OAEP with SHA-256 and MGF1-SHA256, as required by KSeF API v2. */
export function rsaOaepSha256Encrypt(certDerBase64: string, plaintext: Buffer): string {
  const pem = derBase64ToPem(certDerBase64)
  const cert = new X509Certificate(pem)
  const encrypted = publicEncrypt(
    {
      key: cert.publicKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    plaintext,
  )
  return encrypted.toString('base64')
}

/** Encrypts invoice XML using AES-256-CBC (PKCS#7 padding). */
export function aes256CbcEncrypt(key: Buffer, iv: Buffer, plaintext: Buffer): Buffer {
  const cipher = createCipheriv('aes-256-cbc', key, iv)
  return Buffer.concat([cipher.update(plaintext), cipher.final()])
}

export function sha256Base64(data: Buffer): string {
  return createHash('sha256').update(data).digest('base64')
}

export function sha256Base64Url(data: Buffer): string {
  return createHash('sha256').update(data).digest('base64url')
}
