'use client'

import { useId, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { BadgePercent, LoaderCircle, Pencil, Plus, Shuffle, Store, Globe, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SettingsCard, SettingsSwitch, settingsInputClass } from './workshop-settings-layout'

type Staff = { id: string; email: string; full_name: string | null; role: string }
type Discount = { id: string; code: string; user_id: string | null; percent: number; online: boolean; active: boolean; note: string; uses_count: number; last_used_at: string | null }
type Data = { discounts: Discount[]; staff: Staff[] }
type Draft = { id?: string; code: string; percent: string; userId: string; online: boolean; note: string; active: boolean }

const API = '/api/workshop/employee-discounts'
const EMPTY: Draft = { code: '', percent: '30', userId: '', online: false, note: '', active: true }
const SWR_OPTIONS = { revalidateOnFocus: false, revalidateIfStale: false, keepPreviousData: true }

async function fetchData(url: string): Promise<Data> {
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'Nie udało się pobrać zniżek pracowniczych.')
  return result
}

const normalizeCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24)

function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return `PRAC-${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')}`
}

const staffName = (staff: Staff | undefined) => staff ? staff.full_name || staff.email : null
const usedLabel = (iso: string | null) => iso ? new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : null

export function WorkshopEmployeeDiscounts() {
  const { data, error, isLoading, mutate } = useSWR<Data>(API, fetchData, SWR_OPTIONS)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const formId = useId()
  const staff = data?.staff ?? []
  const discounts = data?.discounts ?? []
  const editing = Boolean(draft.id)

  async function send(method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, query = '') {
    setBusy(true)
    setFeedback(null)
    try {
      const response = await fetch(`${API}${query}`, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Nie udało się zapisać zmian.')
      await mutate(result as Data, { revalidate: false })
      return true
    } catch (cause) {
      setFeedback({ tone: 'error', text: cause instanceof Error ? cause.message : 'Nie udało się zapisać zmian.' })
      return false
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const ok = await send(editing ? 'PATCH' : 'POST', { ...draft, online: draft.online && Boolean(draft.userId) })
    if (ok) {
      setFeedback({ tone: 'ok', text: editing ? 'Zniżka zapisana.' : `Kod ${draft.code} gotowy – przekaż go pracownikowi.` })
      setDraft(EMPTY)
    }
  }

  const toggleActive = (discount: Discount, active: boolean) =>
    send('PATCH', { id: discount.id, code: discount.code, percent: discount.percent, userId: discount.user_id ?? '', online: discount.online, note: discount.note, active })

  async function remove(discount: Discount) {
    if (!window.confirm(`Usunąć zniżkę pracowniczą ${discount.code}?`)) return
    if (await send('DELETE', undefined, `?id=${encodeURIComponent(discount.id)}`) && draft.id === discount.id) setDraft(EMPTY)
  }

  const edit = (discount: Discount) => {
    setFeedback(null)
    setDraft({ id: discount.id, code: discount.code, percent: String(discount.percent), userId: discount.user_id ?? '', online: discount.online, note: discount.note, active: discount.active })
  }

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }))

  return <>
    <SettingsCard icon={BadgePercent} title="Zniżki pracownicze" titleId="employee-discounts-title" description="Pracownik podaje kod przy barze, a kasjer wpisuje go w polu kodu przy nowym zamówieniu. Kiosk nie przyjmuje tych kodów.">
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error.message}</p>}
      {isLoading ? <p className="text-sm text-[#817970]">Wczytywanie…</p> : discounts.length === 0 ? <p className="text-sm text-[#817970]">Nie ma jeszcze zniżek pracowniczych. Dodaj pierwszą poniżej.</p> : (
        <ul className="-my-2 flex flex-col divide-y divide-[#f0ebe5]">
          {discounts.map((discount) => {
            const owner = staffName(staff.find((person) => person.id === discount.user_id))
            const lastUsed = usedLabel(discount.last_used_at)
            return (
              <li key={discount.id} className={`flex flex-wrap items-center gap-3 py-3 ${discount.active ? '' : 'opacity-60'}`}>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#211e1b]">{discount.code}</span>
                    <span className="rounded-full bg-[#fbf1ea] px-2 py-0.5 text-[11px] font-bold text-primary">-{discount.percent}%</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#f3efea] px-2 py-0.5 text-[11px] font-semibold text-[#5d554e]">
                      {discount.online ? <Globe className="size-3" aria-hidden="true" /> : <Store className="size-3" aria-hidden="true" />}
                      {discount.online ? 'Bar i online' : 'Tylko bar'}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#817970]">
                    {owner ?? 'Dowolny pracownik'}{discount.note ? ` · ${discount.note}` : ''} · użyto {discount.uses_count}×{lastUsed ? ` (ostatnio ${lastUsed})` : ''}
                  </p>
                </div>
                <SettingsSwitch checked={discount.active} disabled={busy} onChange={(value) => void toggleActive(discount, value)} label={`Aktywna: ${discount.code}`} />
                <button type="button" disabled={busy} onClick={() => edit(discount)} aria-label={`Edytuj ${discount.code}`} className="grid size-9 place-items-center rounded-lg text-[#80786f] hover:bg-[#f3efea] hover:text-[#211e1b] disabled:opacity-50"><Pencil className="size-4" aria-hidden="true" /></button>
                <button type="button" disabled={busy} onClick={() => void remove(discount)} aria-label={`Usuń ${discount.code}`} className="grid size-9 place-items-center rounded-lg text-[#80786f] hover:bg-red-50 hover:text-red-700 disabled:opacity-50"><Trash2 className="size-4" aria-hidden="true" /></button>
              </li>
            )
          })}
        </ul>
      )}
    </SettingsCard>

    <SettingsCard
      icon={editing ? Pencil : Plus}
      title={editing ? `Edytuj zniżkę ${draft.code}` : 'Nowa zniżka pracownicza'}
      titleId="employee-discount-form-title"
      description="Ustal procent i zdecyduj, czy kod działa tylko przy barze, czy także w zamówieniach online na koncie pracownika."
      action={editing ? <Button type="button" variant="ghost" size="sm" onClick={() => { setDraft(EMPTY); setFeedback(null) }}><X className="size-4" aria-hidden="true" />Anuluj</Button> : undefined}
    >
      <form id={formId} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#48423d]">
          Kod
          <span className="flex gap-2">
            <input value={draft.code} onChange={(event) => update('code', normalizeCode(event.target.value))} required minLength={3} maxLength={24} placeholder="np. PRAC-ANNA" autoComplete="off" className={`${settingsInputClass} min-w-0 flex-1 font-mono uppercase`} />
            <Button type="button" variant="outline" onClick={() => update('code', randomCode())} aria-label="Wygeneruj losowy kod"><Shuffle className="size-4" aria-hidden="true" /></Button>
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#48423d]">
          Zniżka (%)
          <input type="number" inputMode="decimal" min={0.01} max={100} step={0.01} value={draft.percent} onChange={(event) => update('percent', event.target.value)} required className={settingsInputClass} />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#48423d]">
          Pracownik
          <select value={draft.userId} onChange={(event) => { const userId = event.target.value; setDraft((current) => ({ ...current, userId, online: userId ? current.online : false })) }} className={settingsInputClass}>
            <option value="">Dowolny pracownik (tylko bar)</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{staffName(person)}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#48423d]">
          Notatka (opcjonalnie)
          <input value={draft.note} onChange={(event) => update('note', event.target.value)} maxLength={120} placeholder="np. posiłek pracowniczy" className={settingsInputClass} />
        </label>

        <fieldset className="flex flex-col gap-2 sm:col-span-2">
          <legend className="mb-1.5 text-xs font-semibold text-[#48423d]">Gdzie działa kod</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <ScopeOption name={`${formId}-scope`} checked={!draft.online} onSelect={() => update('online', false)} icon={Store} title="Tylko przy barze" text="Kasjer wpisuje kod przy zamówieniu w warsztacie." />
            <ScopeOption name={`${formId}-scope`} checked={draft.online} disabled={!draft.userId} onSelect={() => update('online', true)} icon={Globe} title="Przy barze i online" text={draft.userId ? 'Online działa tylko po zalogowaniu na konto tego pracownika.' : 'Najpierw wybierz pracownika.'} />
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button disabled={busy} type="submit">{busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : editing ? <Pencil className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}{editing ? 'Zapisz zmiany' : 'Dodaj zniżkę'}</Button>
          {feedback && <p role={feedback.tone === 'error' ? 'alert' : 'status'} className={`text-[13px] ${feedback.tone === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>{feedback.text}</p>}
        </div>
      </form>
    </SettingsCard>
  </>
}

function ScopeOption({ name, checked, disabled, onSelect, icon: Icon, title, text }: { name: string; checked: boolean; disabled?: boolean; onSelect: () => void; icon: typeof Store; title: string; text: string }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 ${checked ? 'border-primary bg-[#fbf1ea]' : 'border-[#e5ded6] bg-white hover:border-[#d6cdc3]'} ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} className="sr-only" />
      <Icon className={`mt-0.5 size-4 shrink-0 ${checked ? 'text-primary' : 'text-[#8b827a]'}`} aria-hidden="true" />
      <span className="flex flex-col gap-0.5">
        <span className="text-[13px] font-semibold text-[#2b2622]">{title}</span>
        <span className="text-[12px] font-normal leading-relaxed text-[#8b827a]">{text}</span>
      </span>
    </label>
  )
}
