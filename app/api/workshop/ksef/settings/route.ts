import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES, MANAGER_ROLES } from '@/lib/workshop-auth'
import { authenticateWithKsefToken } from '@/lib/ksef-client'
import { encryptKsefSecret, maskKsefToken } from '@/lib/ksef-crypto'
import {
  getDecryptedToken,
  isMissingKsefTableError,
  loadKsefSettingsRow,
  toPublicSettings,
  type KsefSettingsRow,
} from '@/lib/ksef-server'
import { isValidPolishNip, normalizeNip, normalizePrefix, type KsefEnvironment } from '@/lib/ksef-types'

const noStore = { 'Cache-Control': 'private, no-store' }
const ENVIRONMENTS: KsefEnvironment[] = ['test', 'demo', 'prod']
const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

export async function GET() {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  try {
    const row = await loadKsefSettingsRow()
    if (!row) {
      return NextResponse.json({ ready: false, settings: null }, { headers: noStore })
    }
    return NextResponse.json({ ready: true, settings: toPublicSettings(row) }, { headers: noStore })
  } catch (error) {
    if (isMissingKsefTableError(error)) {
      return NextResponse.json({ ready: false, settings: null, error: 'Brak migracji bazy danych KSeF.' }, { headers: noStore })
    }
    return NextResponse.json({ error: 'Nie udało się wczytać ustawień KSeF.' }, { status: 503, headers: noStore })
  }
}

export async function PUT(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400, headers: noStore })

  const environment = ENVIRONMENTS.includes(body.environment as KsefEnvironment)
    ? (body.environment as KsefEnvironment)
    : 'test'
  const sellerNipRaw = clean(body.sellerNip, 20)
  const sellerNip = normalizeNip(sellerNipRaw)
  if (sellerNip && !isValidPolishNip(sellerNip)) {
    return NextResponse.json({ error: 'NIP sprzedawcy jest nieprawidłowy (błędna suma kontrolna).' }, { status: 400, headers: noStore })
  }

  const enabled = Boolean(body.enabled)
  const sellerName = clean(body.sellerName, 200)
  const sellerAddressLine1 = clean(body.sellerAddressLine1, 200)
  const sellerAddressLine2 = clean(body.sellerAddressLine2, 200)
  const sellerCountry = clean(body.sellerCountry, 2).toUpperCase() || 'PL'
  const sellerEmail = clean(body.sellerEmail, 120)
  const sellerPhone = clean(body.sellerPhone, 30)
  const sellerBankAccount = clean(body.sellerBankAccount, 40).replace(/\s+/g, '')
  const invoicePrefix = normalizePrefix(clean(body.invoicePrefix, 12))
  const invoiceCity = clean(body.invoiceCity, 80)
  const tokenInput = clean(body.ksefToken, 500)
  const clearToken = Boolean(body.clearToken)
  const tokenExpiresAtRaw = clean(body.tokenExpiresAt, 10)
  const tokenExpiresAt = /^\d{4}-\d{2}-\d{2}$/.test(tokenExpiresAtRaw) ? tokenExpiresAtRaw : null

  if (sellerBankAccount && !/^\d{26}$/.test(sellerBankAccount)) {
    return NextResponse.json({ error: 'Numer konta bankowego (NRB) musi mieć dokładnie 26 cyfr.' }, { status: 400, headers: noStore })
  }

  if (enabled) {
    if (!sellerNip || !isValidPolishNip(sellerNip)) {
      return NextResponse.json({ error: 'Aby włączyć KSeF, wpisz poprawny 10-cyfrowy NIP sprzedawcy.' }, { status: 400, headers: noStore })
    }
    if (!sellerName || !sellerAddressLine1) {
      return NextResponse.json({ error: 'Aby włączyć KSeF, uzupełnij nazwę firmy i adres siedziby.' }, { status: 400, headers: noStore })
    }
  }

  const patch: Record<string, unknown> = {
    enabled,
    environment,
    seller_nip: sellerNip,
    seller_name: sellerName,
    seller_address_line1: sellerAddressLine1,
    seller_address_line2: sellerAddressLine2,
    seller_country: sellerCountry,
    seller_email: sellerEmail,
    seller_phone: sellerPhone,
    seller_bank_account: sellerBankAccount,
    invoice_prefix: invoicePrefix,
    invoice_city: invoiceCity,
    token_expires_at: tokenExpiresAt,
    updated_at: new Date().toISOString(),
  }

  if (clearToken) {
    patch.ksef_token_encrypted = null
    patch.token_hint = null
    patch.last_test_ok = null
    patch.last_test_message = null
    patch.last_test_at = null
  } else if (tokenInput) {
    try {
      patch.ksef_token_encrypted = encryptKsefSecret(tokenInput)
      patch.token_hint = maskKsefToken(tokenInput)
      patch.last_test_ok = null
      patch.last_test_message = null
      patch.last_test_at = null
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Nie udało się zaszyfrować tokena KSeF.' },
        { status: 500, headers: noStore },
      )
    }
  }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('ksef_settings')
    .upsert({ id: 1, ...patch }, { onConflict: 'id' })
    .select('*')
    .single()

  if (error) {
    if (isMissingKsefTableError(error)) {
      return NextResponse.json({ error: 'Brak migracji bazy danych KSeF.' }, { status: 503, headers: noStore })
    }
    return NextResponse.json({ error: 'Nie udało się zapisać ustawień KSeF.' }, { status: 503, headers: noStore })
  }

  return NextResponse.json({ settings: toPublicSettings(data as KsefSettingsRow) }, { headers: noStore })
}

/** Tests authentication with KSeF API v2 using the saved NIP, environment, and encrypted token. */
export async function POST() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const admin = createAdminClient()
  let row: KsefSettingsRow | null = null
  try {
    row = await loadKsefSettingsRow()
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Błąd odczytu ustawień KSeF.' }, { status: 503, headers: noStore })
  }
  if (!row) {
    return NextResponse.json({ error: 'Najpierw zapisz ustawienia KSeF.' }, { status: 400, headers: noStore })
  }
  if (!row.seller_nip || !isValidPolishNip(row.seller_nip)) {
    return NextResponse.json({ error: 'Wpisz i zapisz poprawny NIP sprzedawcy.' }, { status: 400, headers: noStore })
  }

  const nowIso = new Date().toISOString()
  try {
    const token = getDecryptedToken(row)
    await authenticateWithKsefToken({
      env: row.environment,
      nip: row.seller_nip,
      token,
    })
    const message = `Połączono poprawnie ze środowiskiem ${row.environment === 'prod' ? 'produkcyjnym' : row.environment === 'demo' ? 'demo' : 'testowym'} KSeF 2.0.`
    const { data: updated } = await admin
      .from('ksef_settings')
      .update({ last_test_at: nowIso, last_test_ok: true, last_test_message: message })
      .eq('id', 1)
      .select('*')
      .single()

    return NextResponse.json(
      { ok: true, message, settings: updated ? toPublicSettings(updated as KsefSettingsRow) : toPublicSettings(row) },
      { headers: noStore },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Nie udało się połączyć z KSeF.'
    const { data: updated } = await admin
      .from('ksef_settings')
      .update({ last_test_at: nowIso, last_test_ok: false, last_test_message: message })
      .eq('id', 1)
      .select('*')
      .single()

    return NextResponse.json(
      { ok: false, error: message, settings: updated ? toPublicSettings(updated as KsefSettingsRow) : toPublicSettings(row) },
      { status: 400, headers: noStore },
    )
  }
}
