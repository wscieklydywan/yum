'use client'

import { useState, type FormEvent } from 'react'
import { Crown, Loader2 } from 'lucide-react'
import { formatMoney } from '@/lib/marketing'
import { itemsMenuValue, itemsToText, textToItems, type ChristmasAdminSettings, type MenuPriceItem } from '@/lib/christmas-admin'
import { inputClass, labelClass } from '../menu-editor/form-styles'
import { StepNumber } from './help-parts'
import { UnsavedChangesBar } from '../unsaved-changes-bar'

const pad = (value: number) => String(value).padStart(2, '0')
const toLocalInput = (iso: string) => {
  const date = new Date(iso)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

type Draft = { starts: string; ends: string; runner_up: string; gift_runner_up: string; coupon_days: string; prizes: { title: string; short: string; items: string }[] }

const toDraft = (s: ChristmasAdminSettings): Draft => ({
  starts: toLocalInput(s.starts_at),
  ends: toLocalInput(s.ends_at),
  runner_up: String(s.runner_up_stars),
  gift_runner_up: String(s.gift_runner_up_stars ?? 0),
  coupon_days: String(s.coupon_days),
  prizes: [0, 1, 2].map((i) => ({ title: s.prizes[i]?.title ?? '', short: s.prizes[i]?.short ?? '', items: itemsToText(s.prizes[i]?.items ?? []) })),
})

export function ChristmasSettingsForm({
  settings,
  menu,
  foodCostPercent,
  starCost,
  onSave,
}: {
  settings: ChristmasAdminSettings
  menu: MenuPriceItem[]
  foodCostPercent: number
  starCost: number
  onSave: (settings: Partial<ChristmasAdminSettings>) => Promise<boolean>
}) {
  const [draft, setDraft] = useState(() => toDraft(settings))
  const [saving, setSaving] = useState(false)
  const locked = Boolean(settings.finalized_at)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    await onSave({
      starts_at: new Date(draft.starts).toISOString(),
      ends_at: new Date(draft.ends).toISOString(),
      runner_up_stars: Number(draft.runner_up) || 0,
      gift_runner_up_stars: Number(draft.gift_runner_up) || 0,
      coupon_days: Number(draft.coupon_days) || 21,
      prizes: draft.prizes.map((p, i) => ({ place: i + 1, title: p.title, short: p.short, items: textToItems(p.items) })),
    })
    setSaving(false)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5">
        <StepNumber n={1} />
        <h3 className="text-base font-black text-zinc-900">Termin i kupony</h3>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="xm-starts" className={labelClass}>Start</label>
          <input id="xm-starts" type="datetime-local" value={draft.starts} disabled={locked} onChange={(e) => setDraft({ ...draft, starts: e.target.value })} className={inputClass} />
        </div>
        <div>
          <label htmlFor="xm-ends" className={labelClass}>Koniec</label>
          <input id="xm-ends" type="datetime-local" value={draft.ends} disabled={locked} onChange={(e) => setDraft({ ...draft, ends: e.target.value })} className={inputClass} />
        </div>
        <div>
          <label htmlFor="xm-coupon-days" className={labelClass}>Kupony ważne (dni po końcu)</label>
          <input id="xm-coupon-days" inputMode="numeric" value={draft.coupon_days} onChange={(e) => setDraft({ ...draft, coupon_days: e.target.value.replace(/\D/g, '') })} className={inputClass} />
          <p className="mt-1 text-[11px] text-zinc-500">Kupony z zadań pracują w styczniu, gdy ruch spada.</p>
        </div>
        <div>
          <label htmlFor="xm-runner-up" className={labelClass}>Stars za miejsca 4–10</label>
          <input id="xm-runner-up" inputMode="numeric" value={draft.runner_up} disabled={locked} onChange={(e) => setDraft({ ...draft, runner_up: e.target.value.replace(/\D/g, '') })} className={inputClass} />
          <p className="mt-1 text-[11px] text-zinc-500">Koszt: {formatMoney((Number(draft.runner_up) || 0) * starCost)} / osoba</p>
        </div>
        <div>
          <label htmlFor="xm-gift-runner-up" className={labelClass}>Stars 4–10 (gra prezentowa)</label>
          <input id="xm-gift-runner-up" inputMode="numeric" value={draft.gift_runner_up} disabled={locked} onChange={(e) => setDraft({ ...draft, gift_runner_up: e.target.value.replace(/\D/g, '') })} className={inputClass} />
          <p className="mt-1 text-[11px] text-zinc-500">Koszt: {formatMoney((Number(draft.gift_runner_up) || 0) * starCost)} / osoba</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <StepNumber n={2} />
        <h3 className="flex items-center gap-2 text-base font-black text-zinc-900"><Crown className="size-4 text-primary" aria-hidden="true" />Nagrody TOP 3 rankingu</h3>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {draft.prizes.map((prize, index) => {
          const update = (patch: Partial<Draft['prizes'][number]>) => setDraft({ ...draft, prizes: draft.prizes.map((p, i) => (i === index ? { ...p, ...patch } : p)) })
          const value = itemsMenuValue(textToItems(prize.items), menu)
          return (
            <fieldset key={index} disabled={locked} className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">
              <legend className="px-1 text-sm font-black text-primary">{index + 1}. miejsce</legend>
              <div>
                <label htmlFor={`xm-prize-title-${index}`} className={labelClass}>Nazwa nagrody</label>
                <input id={`xm-prize-title-${index}`} value={prize.title} maxLength={80} onChange={(e) => update({ title: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label htmlFor={`xm-prize-short-${index}`} className={labelClass}>Krótka nazwa</label>
                <input id={`xm-prize-short-${index}`} value={prize.short} maxLength={40} onChange={(e) => update({ short: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label htmlFor={`xm-prize-items-${index}`} className={labelClass}>Pozycje z menu</label>
                <textarea id={`xm-prize-items-${index}`} rows={4} value={prize.items} onChange={(e) => update({ items: e.target.value })} className={`${inputClass} h-auto py-2`} />
              </div>
              <p className="text-xs text-zinc-500">
                W menu {formatMoney(value)} · koszt surowca ok. <strong className="text-zinc-800">{formatMoney((value * foodCostPercent) / 100)}</strong>
              </p>
            </fieldset>
          )
        })}
      </div>
      {locked && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Wydarzenie jest rozliczone – nagrody rankingu zostały już przyznane.</p>}
      <UnsavedChangesBar
        dirty={JSON.stringify(draft) !== JSON.stringify(toDraft(settings))}
        saving={saving}
        onReset={() => setDraft(toDraft(settings))}
        label="Zapisywanie ustawień wydarzenia"
        message="Masz niezapisane zmiany w wydarzeniu świątecznym – klienci zobaczą je po zapisaniu."
      />
    </form>
  )
}
