'use client'

import { useState } from 'react'
import { ChevronDown, Loader2, Star, Ticket } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/marketing'
import { itemsMenuValue, itemsToText, textToItems, VERIFY_LABELS, type ChallengeStat, type ChristmasAdminChallenge, type MenuPriceItem } from '@/lib/christmas-admin'
import { inputClass, labelClass } from '../menu-editor/form-styles'

type Draft = { title: string; description: string; stars: string; target: string; threshold: string; reward_title: string; items: string; active: boolean }

const toDraft = (c: ChristmasAdminChallenge): Draft => ({
  title: c.title,
  description: c.description,
  stars: String(c.stars),
  target: String(c.target),
  threshold: String(c.threshold),
  reward_title: c.reward_title ?? '',
  items: itemsToText(c.reward_items ?? []),
  active: c.active,
})

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–')

export function ChristmasChallengeRow({
  challenge,
  stat,
  menu,
  starCost,
  starMenuValue,
  foodCostPercent,
  clubMembers,
  onSave,
}: {
  challenge: ChristmasAdminChallenge
  stat?: ChallengeStat
  menu: MenuPriceItem[]
  starCost: number
  starMenuValue: number
  foodCostPercent: number
  clubMembers: number
  onSave: (challenge: ChristmasAdminChallenge) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(() => toDraft(challenge))
  const [saving, setSaving] = useState(false)

  const couponMenu = itemsMenuValue(challenge.reward_items ?? [], menu)
  const unitCost = challenge.stars * starCost + (couponMenu * foodCostPercent) / 100
  const customerValue = challenge.stars * starMenuValue + couponMenu
  const claimed = stat?.claimed ?? 0
  const completed = stat?.completed ?? 0
  const realized = (stat?.stars_issued ?? 0) * starCost + (stat?.coupons_used ?? 0) * ((couponMenu * foodCostPercent) / 100)

  async function save() {
    setSaving(true)
    const ok = await onSave({
      ...challenge,
      title: draft.title,
      description: draft.description,
      stars: Number(draft.stars) || 0,
      target: Number(draft.target) || 1,
      threshold: Number(draft.threshold.replace(',', '.')) || 0,
      reward_title: draft.reward_title || null,
      reward_items: textToItems(draft.items),
      active: draft.active,
    })
    setSaving(false)
    if (ok) setOpen(false)
  }

  return (
    <li className={cn('rounded-xl border bg-white', challenge.active ? 'border-zinc-200' : 'border-dashed border-zinc-300 opacity-70')}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-3 text-left">
        <span className="flex min-w-0 flex-1 basis-56 flex-col">
          <span className="flex items-center gap-2 text-sm font-bold text-zinc-900">
            {challenge.title}
            {!challenge.active && <span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-500">wyłączone</span>}
          </span>
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
            {challenge.reward_title && <span className="inline-flex items-center gap-1 font-semibold text-primary"><Ticket className="size-3" aria-hidden="true" />{challenge.reward_title}</span>}
            {challenge.stars > 0 && <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">+{challenge.stars}<Star className="size-3 fill-current" aria-hidden="true" /></span>}
            <span>· koszt {formatMoney(unitCost)} / klient · klient widzi {formatMoney(customerValue)}</span>
          </span>
        </span>
        <span className="flex items-center gap-4 text-xs tabular-nums text-zinc-600">
          <span className="flex flex-col items-end"><strong className="text-sm text-zinc-900">{completed}</strong>wykonało</span>
          <span className="flex flex-col items-end"><strong className="text-sm text-zinc-900">{claimed}</strong>odebrało ({pct(claimed, clubMembers)})</span>
          {challenge.reward_items?.length > 0 && (
            <span className="flex flex-col items-end"><strong className="text-sm text-zinc-900">{stat?.coupons_used ?? 0}/{stat?.coupons ?? 0}</strong>kuponów użytych</span>
          )}
          <span className="flex flex-col items-end"><strong className="text-sm text-zinc-900">{formatMoney(realized)}</strong>koszt dotąd</span>
          <ChevronDown className={cn('size-4 text-zinc-400 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div className="grid gap-3 border-t border-zinc-100 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor={`ch-title-${challenge.key}`} className={labelClass}>Nazwa</label>
            <input id={`ch-title-${challenge.key}`} value={draft.title} maxLength={60} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`ch-desc-${challenge.key}`} className={labelClass}>Opis dla klienta</label>
            <input id={`ch-desc-${challenge.key}`} value={draft.description} maxLength={160} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor={`ch-stars-${challenge.key}`} className={labelClass}>Stars</label>
            <input id={`ch-stars-${challenge.key}`} inputMode="numeric" value={draft.stars} onChange={(e) => setDraft({ ...draft, stars: e.target.value.replace(/\D/g, '') })} className={inputClass} />
            <p className="mt-1 text-[11px] text-zinc-500">0 = tylko kupon</p>
          </div>
          <div>
            <label htmlFor={`ch-target-${challenge.key}`} className={labelClass}>Cel</label>
            <input id={`ch-target-${challenge.key}`} inputMode="numeric" value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value.replace(/\D/g, '') })} className={inputClass} />
            <p className="mt-1 text-[11px] text-zinc-500">{VERIFY_LABELS[challenge.verify]}</p>
          </div>
          {challenge.verify === 'big_order' && (
            <div>
              <label htmlFor={`ch-threshold-${challenge.key}`} className={labelClass}>Min. kwota zamówienia (zł)</label>
              <input id={`ch-threshold-${challenge.key}`} inputMode="decimal" value={draft.threshold} onChange={(e) => setDraft({ ...draft, threshold: e.target.value })} className={inputClass} />
            </div>
          )}
          <div className="flex items-end">
            <label className="flex h-10 items-center gap-2 text-sm font-semibold text-zinc-700">
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="size-4 accent-primary" />
              Zadanie aktywne
            </label>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`ch-reward-${challenge.key}`} className={labelClass}>Nazwa kuponu (opcjonalnie)</label>
            <input id={`ch-reward-${challenge.key}`} value={draft.reward_title} maxLength={60} placeholder="np. Frytki gratis" onChange={(e) => setDraft({ ...draft, reward_title: e.target.value })} className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`ch-items-${challenge.key}`} className={labelClass}>Pozycje kuponu (nazwy jak w menu)</label>
            <textarea id={`ch-items-${challenge.key}`} rows={2} value={draft.items} placeholder="1x FRYTKI CIENKIE" onChange={(e) => setDraft({ ...draft, items: e.target.value })} className={`${inputClass} h-auto py-2`} />
          </div>
          <div className="flex justify-end sm:col-span-2 lg:col-span-4">
            <button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Zapisz zadanie
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
