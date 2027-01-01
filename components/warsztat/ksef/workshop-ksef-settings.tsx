'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useEffect, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SettingsCard, SettingsField } from '../workshop-settings-layout'
import {
  KSEF_ENV_URLS,
  KSEF_STATUS_LABELS,
  formatNip,
  isValidPolishNip,
  normalizeNip,
  type KsefEnvironment,
  type KsefInvoiceStatus,
  type KsefInvoiceSummary,
  type KsefSettingsPublic,
} from '@/lib/ksef-types'
import { KsefInvoiceDialog } from './ksef-invoice-dialog'
import { KsefInvoicePreview } from './ksef-invoice-preview'
import { KSEF_ALERTS_KEY, KSEF_READY_KEY } from './use-ksef-alert-count'

const SETTINGS_KEY = '/api/workshop/ksef/settings'
const INVOICES_KEY = '/api/workshop/ksef/invoices'

const inputClass =
  'h-10 w-full rounded-lg border border-[#e5ded6] bg-white px-3 text-sm text-[#211e1b] outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 sm:w-80'
const pln = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`

const fetcher = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url, { cache: 'no-store' })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error ?? 'Nie udało się wczytać danych.')
  return data as T
}

function StatusBadge({ status }: { status: KsefInvoiceStatus }) {
  if (status === 'accepted') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
        <CheckCircle2 className="size-3" aria-hidden="true" />
        {KSEF_STATUS_LABELS[status]}
      </span>
    )
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
        <XCircle className="size-3" aria-hidden="true" />
        {KSEF_STATUS_LABELS[status]}
      </span>
    )
  }
  if (status === 'sent' || status === 'sending') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
        <Clock className="size-3" aria-hidden="true" />
        {KSEF_STATUS_LABELS[status]}
      </span>
    )
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-bold text-zinc-700">
      {KSEF_STATUS_LABELS[status]}
    </span>
  )
}

export function WorkshopKsefSettings() {
  const { mutate: globalMutate } = useSWRConfig()
  const { data: settingsData, isLoading: settingsLoading, mutate: mutateSettings } = useSWR<{
    ready: boolean
    settings: KsefSettingsPublic | null
    error?: string
  }>(SETTINGS_KEY, fetcher, { revalidateOnFocus: false, revalidateIfStale: false, dedupingInterval: 60_000 })

  const { data: invoicesData, mutate: mutateInvoices } = useSWR<{
    ready: boolean
    invoices: KsefInvoiceSummary[]
  }>(INVOICES_KEY, fetcher, { revalidateOnFocus: false, revalidateIfStale: false, dedupingInterval: 60_000 })

  const [enabled, setEnabled] = useState(false)
  const [environment, setEnvironment] = useState<KsefEnvironment>('test')
  const [sellerNip, setSellerNip] = useState('')
  const [sellerName, setSellerName] = useState('')
  const [sellerAddressLine1, setSellerAddressLine1] = useState('')
  const [sellerAddressLine2, setSellerAddressLine2] = useState('')
  const [sellerEmail, setSellerEmail] = useState('')
  const [sellerPhone, setSellerPhone] = useState('')
  const [sellerBankAccount, setSellerBankAccount] = useState('')
  const [invoicePrefix, setInvoicePrefix] = useState('FV')
  const [invoiceCity, setInvoiceCity] = useState('')
  const [ksefToken, setKsefToken] = useState('')
  const [tokenExpiresAt, setTokenExpiresAt] = useState('')
  const [hydrated, setHydrated] = useState(false)

  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null)
  const [newDialogOpen, setNewDialogOpen] = useState(false)
  const [previewInvoice, setPreviewInvoice] = useState<KsefInvoiceSummary | null>(null)

  useEffect(() => {
    const s = settingsData?.settings
    if (s && !hydrated) {
      setEnabled(s.enabled)
      setEnvironment(s.environment)
      setSellerNip(s.sellerNip)
      setSellerName(s.sellerName)
      setSellerAddressLine1(s.sellerAddressLine1)
      setSellerAddressLine2(s.sellerAddressLine2)
      setSellerEmail(s.sellerEmail)
      setSellerPhone(s.sellerPhone)
      setSellerBankAccount(s.sellerBankAccount)
      setInvoicePrefix(s.invoicePrefix)
      setInvoiceCity(s.invoiceCity)
      setTokenExpiresAt(s.tokenExpiresAt ?? '')
      setHydrated(true)
    }
  }, [settingsData, hydrated])

  if (settingsLoading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="size-6 animate-spin text-primary" aria-label="Wczytywanie ustawień KSeF" />
      </div>
    )
  }

  if (settingsData && !settingsData.ready) {
    return (
      <SettingsCard
        icon={AlertTriangle}
        title="Wymagana migracja bazy danych KSeF"
        description="Uruchom migrację 20270324_ksef_module.sql w Supabase, aby włączyć moduł e-faktur KSeF 2.0."
      />
    )
  }

  const saved = settingsData?.settings
  const invoices = invoicesData?.invoices ?? []
  const nowMs = Date.now()
  const rejectedCount = invoices.filter((inv) => inv.status === 'rejected').length
  const staleSentCount = invoices.filter((inv) => inv.status === 'sent' && nowMs - Date.parse(inv.sentAt ?? inv.createdAt) > 15 * 60_000).length
  const nipInvalid = sellerNip.trim().length > 0 && !isValidPolishNip(sellerNip)
  const canSend = Boolean(saved?.hasToken && saved?.sellerNip && saved?.sellerName && saved?.sellerAddressLine1)

  const tokenDaysLeft = saved?.tokenExpiresAt
    ? Math.ceil((new Date(`${saved.tokenExpiresAt}T23:59:59`).getTime() - Date.now()) / 86_400_000)
    : null

  async function save(clearToken = false) {
    if (sellerNip.trim() && !isValidPolishNip(sellerNip)) {
      toast.error('NIP sprzedawcy jest nieprawidłowy.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch(SETTINGS_KEY, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled,
          environment,
          sellerNip: normalizeNip(sellerNip),
          sellerName,
          sellerAddressLine1,
          sellerAddressLine2,
          sellerEmail,
          sellerPhone,
          sellerBankAccount,
          invoicePrefix,
          invoiceCity,
          ksefToken: ksefToken.trim() || undefined,
          tokenExpiresAt: tokenExpiresAt || null,
          clearToken,
        }),
      })
      const payload = (await response.json().catch(() => ({}))) as { settings?: KsefSettingsPublic; error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Nie udało się zapisać ustawień KSeF.')
      if (payload.settings) {
        await mutateSettings({ ready: true, settings: payload.settings }, { revalidate: false })
        void globalMutate(KSEF_READY_KEY)
      }
      setKsefToken('')
      toast.success(clearToken ? 'Usunięto token KSeF' : 'Zapisano ustawienia KSeF')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Nie udało się zapisać ustawień KSeF.')
    } finally {
      setSaving(false)
    }
  }

  async function testConnection() {
    setTesting(true)
    try {
      const response = await fetch(SETTINGS_KEY, { method: 'POST' })
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string; settings?: KsefSettingsPublic }
      if (payload.settings) {
        await mutateSettings({ ready: true, settings: payload.settings }, { revalidate: false })
        void globalMutate(KSEF_READY_KEY)
      }
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? 'Nie udało się połączyć z KSeF.')
      }
      toast.success(payload.message ?? 'Połączenie z KSeF działa!')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Błąd połączenia z KSeF.')
    } finally {
      setTesting(false)
    }
  }

  async function invoiceAction(id: string, action: 'send' | 'refresh') {
    setBusyInvoiceId(id)
    try {
      const response = await fetch(`${INVOICES_KEY}/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const payload = (await response.json().catch(() => ({}))) as { invoice?: KsefInvoiceSummary; error?: string }
      if (payload.invoice) {
        await mutateInvoices((curr) => ({
          ready: true,
          invoices: (curr?.invoices ?? []).map((inv) => (inv.id === id ? payload.invoice! : inv)),
        }), { revalidate: false })
        void globalMutate(KSEF_ALERTS_KEY)
      }
      if (!response.ok) throw new Error(payload.error ?? 'Operacja nie powiodła się.')
      toast.success(action === 'send' ? 'Wysłano fakturę do KSeF' : 'Odświeżono status z KSeF')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Błąd komunikacji z KSeF.')
    } finally {
      setBusyInvoiceId(null)
    }
  }

  async function deleteDraft(id: string) {
    setBusyInvoiceId(id)
    try {
      const response = await fetch(`${INVOICES_KEY}/${id}`, { method: 'DELETE' })
      const payload = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Nie udało się usunąć szkicu.')
      await mutateInvoices((curr) => ({
        ready: true,
        invoices: (curr?.invoices ?? []).filter((inv) => inv.id !== id),
      }), { revalidate: false })
      void globalMutate(KSEF_ALERTS_KEY)
      toast.success('Usunięto szkic faktury')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Nie udało się usunąć szkicu.')
    } finally {
      setBusyInvoiceId(null)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {(rejectedCount > 0 || staleSentCount > 0) && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            {rejectedCount > 0 && <p>Odrzucone faktury KSeF: {rejectedCount} - popraw błąd i wyślij ponownie poniżej.</p>}
            {staleSentCount > 0 && <p>Faktury oczekujące na potwierdzenie ponad 15 min: {staleSentCount} - kliknij „Status”, aby odświeżyć.</p>}
          </div>
        </div>
      )}
      {/* Krok 1: Dane sprzedawcy */}
      <SettingsCard
        icon={Building2}
        title="1. Dane sprzedawcy (Twoja firma)"
        description="Wpisz dane firmy, które trafią na każdą e-fakturę FA(3)."
        action={
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#f5f2ee] px-3 py-1.5 text-xs font-bold text-[#211e1b]">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="size-4 accent-primary"
            />
            Aktywny
          </label>
        }
        footer={
          <Button type="button" disabled={saving} onClick={() => void save(false)}>
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />}
            Zapisz dane firmy
          </Button>
        }
      >
        <div className="divide-y divide-[#f0ebe5]">
          <SettingsField label="NIP sprzedawcy" htmlFor="ksef-seller-nip" hint={nipInvalid ? 'Błędny NIP (niepoprawna suma kontrolna).' : '10 cyfr bez kresek lub z kreskami.'}>
            <input id="ksef-seller-nip" value={sellerNip} onChange={(e) => setSellerNip(e.target.value)} placeholder="np. 6423234493" inputMode="numeric" className={`${inputClass} ${nipInvalid ? 'border-red-400' : ''}`} />
          </SettingsField>
          <SettingsField label="Pełna nazwa firmy" htmlFor="ksef-seller-name">
            <input id="ksef-seller-name" value={sellerName} onChange={(e) => setSellerName(e.target.value)} placeholder="np. Nazwa Firmy Sp. z o.o." className={inputClass} />
          </SettingsField>
          <SettingsField label="Ulica i numer" htmlFor="ksef-seller-addr1">
            <input id="ksef-seller-addr1" value={sellerAddressLine1} onChange={(e) => setSellerAddressLine1(e.target.value)} placeholder="np. ul. Przykładowa 10" className={inputClass} />
          </SettingsField>
          <SettingsField label="Kod pocztowy i miasto" htmlFor="ksef-seller-addr2">
            <input id="ksef-seller-addr2" value={sellerAddressLine2} onChange={(e) => setSellerAddressLine2(e.target.value)} placeholder="np. 44-270 Rybnik" className={inputClass} />
          </SettingsField>
          <SettingsField label="Prefiks numeracji (opcjonalnie)" htmlFor="ksef-prefix" hint={`Domyślnie FV, np. ${invoicePrefix || 'FV'}/2026/12/0001.`}>
            <input id="ksef-prefix" value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())} placeholder="FV" className={inputClass} />
          </SettingsField>
          <SettingsField label="Miejsce wystawienia (opcjonalnie)" htmlFor="ksef-city">
            <input id="ksef-city" value={invoiceCity} onChange={(e) => setInvoiceCity(e.target.value)} placeholder="np. Rybnik" className={inputClass} />
          </SettingsField>
          <SettingsField label="E-mail i telefon (opcjonalnie)" htmlFor="ksef-email">
            <div className="flex w-full flex-col gap-2 sm:w-80 sm:flex-row">
              <input id="ksef-email" type="email" value={sellerEmail} onChange={(e) => setSellerEmail(e.target.value)} placeholder="biuro@firma.pl" className="h-10 w-full rounded-lg border border-[#e5ded6] bg-white px-3 text-sm text-[#211e1b] outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 sm:min-w-0 sm:flex-1" />
              <input value={sellerPhone} onChange={(e) => setSellerPhone(e.target.value)} placeholder="+48 ..." className="h-10 w-full rounded-lg border border-[#e5ded6] bg-white px-3 text-sm text-[#211e1b] outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 sm:w-32 sm:shrink-0" />
            </div>
          </SettingsField>
          <SettingsField label="Numer konta bankowego (opcjonalnie)" htmlFor="ksef-bank" hint="26 cyfr bez spacji i bez PL - potrzebne tylko przy przelewach.">
            <input id="ksef-bank" value={sellerBankAccount} onChange={(e) => setSellerBankAccount(e.target.value)} placeholder="np. 12345678901234567890123456" className={inputClass} />
          </SettingsField>
        </div>
      </SettingsCard>

      {/* Krok 2: Połączenie z KSeF 2.0 */}
      <SettingsCard
        icon={KeyRound}
        title="2. Połączenie z KSeF 2.0"
        description="Token jest szyfrowany (AES-256-GCM) i nigdy nie wraca w jawnej postaci do przeglądarki."
        action={
          <Button type="button" variant="outline" size="sm" disabled={testing || !saved?.hasToken} onClick={() => void testConnection()}>
            {testing ? <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />}
            Sprawdź połączenie
          </Button>
        }
        footer={
          <Button type="button" disabled={saving} onClick={() => void save(false)}>
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />}
            Zapisz token i środowisko
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          {saved?.lastTestMessage && (
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${
                saved.lastTestOk
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {saved.lastTestOk ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" />}
              <span>{saved.lastTestMessage}</span>
            </div>
          )}

          {tokenDaysLeft !== null && tokenDaysLeft <= 14 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <span>
                {tokenDaysLeft <= 0
                  ? 'Zapisany token KSeF wygasł. Wygeneruj nowy w portalu KSeF i wklej go poniżej.'
                  : `Zapisany token KSeF wygaśnie za ${tokenDaysLeft} dni. Zaplanuj jego odnowienie.`}
              </span>
            </div>
          )}

          <div className="divide-y divide-[#f0ebe5]">
            <SettingsField label="Środowisko KSeF" htmlFor="ksef-env" hint={KSEF_ENV_URLS[environment].hint}>
              <select
                id="ksef-env"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as KsefEnvironment)}
                className={inputClass}
              >
                {(['test', 'demo', 'prod'] as KsefEnvironment[]).map((env) => (
                  <option key={env} value={env}>{KSEF_ENV_URLS[env].label}</option>
                ))}
              </select>
            </SettingsField>

            <SettingsField
              label="Token autoryzacyjny KSeF"
              htmlFor="ksef-token"
              hint={saved?.hasToken ? `Zapisano token (${saved.tokenHint}). Wklej nowy tylko przy podmianie.` : 'Token z Aplikacji Podatnika KSeF 2.0.'}
            >
              <div className="flex w-full flex-col gap-2 sm:w-[26rem] sm:flex-row">
                <input
                  id="ksef-token"
                  type="password"
                  value={ksefToken}
                  onChange={(e) => setKsefToken(e.target.value)}
                  placeholder={saved?.hasToken ? 'Zostaw puste, by zachować obecny' : 'Wklej token KSeF...'}
                  className="h-11 w-full rounded-lg border border-[#e5ded6] bg-white px-3.5 text-sm text-[#211e1b] outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 sm:min-w-0 sm:flex-1"
                />
                {saved?.hasToken && (
                  <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void save(true)} className="h-11 shrink-0 text-red-600 hover:bg-red-50">
                    Usuń
                  </Button>
                )}
              </div>
            </SettingsField>

            <SettingsField
              label="Data wygaśnięcia tokena (opcjonalnie)"
              htmlFor="ksef-token-exp"
              hint="Przypomnienie przed wygaśnięciem (token działa maks. 365 dni)."
            >
              <input id="ksef-token-exp" type="date" value={tokenExpiresAt} onChange={(e) => setTokenExpiresAt(e.target.value)} className={inputClass} />
            </SettingsField>
          </div>

          <div className="rounded-xl border border-sky-100 bg-sky-50/70 p-3.5 text-xs leading-relaxed text-sky-950/85">
            <p className="font-bold text-sky-950">Jak skonfigurować KSeF (krok po kroku):</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4">
              <li>W sekcji wyżej wpisz <strong>NIP, pełną nazwę firmy i adres</strong>. Pola oznaczone jako <strong>(opcjonalnie)</strong> możesz zostawić puste (numeracja faktur zacznie się sama od <code>FV/...</code>, a numer konta bankowego trafia na fakturę tylko wtedy, gdy klient płaci przelewem, żeby wiedział na jaki rachunek wysłać pieniądze - przy gotówce i karcie nie jest potrzebny).</li>
              <li>Zaloguj się do <strong>Aplikacji Podatnika KSeF 2.0</strong> (Profilem Zaufanym, e-Dowodem lub podpisem kwalifikowanym) i w zakładce <strong>Tokeny</strong> wygeneruj token z uprawnieniem <strong>Wystawianie faktur</strong>.</li>
              <li>Wybierz środowisko (najpierw <strong>Testowe</strong> na próbę, docelowo <strong>Produkcyjne</strong>), wklej token powyżej i kliknij <strong>Zapisz token i środowisko</strong>, a potem <strong>Sprawdź połączenie</strong>.</li>
              <li>Gdy pojawi się <strong>zielony komunikat, że połączenie działa</strong>, zaznacz przełącznik <strong>Aktywny</strong> w pierwszej sekcji i kliknij <strong>Zapisz dane firmy</strong> - od tego momentu wystawianie faktur KSeF jest gotowe.</li>
            </ol>
            <p className="mt-2.5 border-t border-sky-200/60 pt-2 text-[11px] text-sky-900/80">
              Przy sprzedaży firmowej (B2B) faktura trafia bezpośrednio do KSeF bez drukowania paragonu. Faktury dla firm zagranicznych (UE i spoza UE) wystawisz przyciskiem <strong>Nowa faktura KSeF</strong> w sekcji poniżej.
            </p>
          </div>
        </div>
      </SettingsCard>

      {/* Krok 3: Lista faktur */}
      <SettingsCard
        icon={FileCheck2}
        title="3. Faktury KSeF (FA 3)"
        description="Wystawiaj faktury ręcznie albo prosto z karty zamówienia. Każda wysłana faktura otrzymuje kod QR do weryfikacji."
        action={
          <Button type="button" size="sm" onClick={() => setNewDialogOpen(true)}>
            <Plus className="mr-1.5 size-4" aria-hidden="true" />
            Nowa faktura KSeF
          </Button>
        }
      >
        {invoices.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#847c74]">
            Nie wystawiono jeszcze żadnej faktury KSeF.
          </p>
        ) : (
          <ul className="divide-y divide-[#f0ebe5]">
            {invoices.map((inv) => {
              const busy = busyInvoiceId === inv.id
              return (
                <li key={inv.id} className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[#211e1b]">{inv.invoiceNumber}</span>
                      <StatusBadge status={inv.status} />
                      {inv.environment !== 'prod' && (
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-600">{inv.environment}</span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#5b534c]">
                      {inv.buyerName} · NIP {formatNip(inv.buyerNip)} · {inv.issueDate}
                      {inv.orderNumber ? ` · zam. ${formatOrderNumber(inv.orderNumber)}` : ''}
                    </p>
                    {inv.ksefNumber && (
                      <p className="mt-0.5 truncate font-mono text-[11px] font-semibold text-emerald-700">{inv.ksefNumber}</p>
                    )}
                    {inv.errorMessage && (
                      <p className="mt-0.5 break-words text-[11px] font-medium text-red-600">{inv.errorMessage}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                    <span className="text-sm font-black tabular-nums text-[#211e1b]">{pln(inv.grossTotal)}</span>
                    <div className="flex items-center gap-1">
                      {(inv.status === 'draft' || inv.status === 'rejected') && (
                        <Button type="button" size="sm" variant="outline" disabled={busy || !canSend} onClick={() => void invoiceAction(inv.id, 'send')}>
                          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                          <span className="ml-1 hidden sm:inline">Wyślij</span>
                        </Button>
                      )}
                      {inv.status === 'sent' && (
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void invoiceAction(inv.id, 'refresh')}>
                          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                          <span className="ml-1 hidden sm:inline">Status</span>
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="outline" onClick={() => setPreviewInvoice(inv)} aria-label={`Podgląd ${inv.invoiceNumber}`}>
                        <Eye className="size-3.5" />
                      </Button>
                      <a
                        href={`/api/workshop/ksef/invoices/${inv.id}?format=xml`}
                        aria-label={`Pobierz XML ${inv.invoiceNumber}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#e5ded6] bg-white text-[#211e1b] hover:bg-[#faf8f5]"
                      >
                        <Download className="size-3.5" />
                      </a>
                      {(inv.status === 'draft' || inv.status === 'rejected') && (
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void deleteDraft(inv.id)} aria-label={`Usuń szkic ${inv.invoiceNumber}`} className="text-red-600 hover:bg-red-50">
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </SettingsCard>

      <KsefInvoiceDialog
        open={newDialogOpen}
        onOpenChange={setNewDialogOpen}
        canSendNow={canSend}
        allowForeignBuyer
        onCreated={() => {
          void mutateInvoices()
          void globalMutate(KSEF_ALERTS_KEY)
        }}
      />

      <KsefInvoicePreview
        invoice={previewInvoice}
        open={Boolean(previewInvoice)}
        onOpenChange={(open) => { if (!open) setPreviewInvoice(null) }}
      />
    </div>
  )
}
