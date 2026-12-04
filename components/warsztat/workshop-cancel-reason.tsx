'use client'

import { useId } from 'react'

export const CANCEL_REASONS = ['Przeciążenie kuchni', 'Brak składników', 'Zamykamy lokal', 'Poza strefą dostawy', 'Nie da się skontaktować z klientem', 'Na prośbę klienta'] as const
const OTHER = 'Inny powód'
const NONE = ''

export type CancelReasonValue = { choice: string; custom: string }
export const emptyCancelReason: CancelReasonValue = { choice: NONE, custom: '' }
export const cancelReasonText = (value: CancelReasonValue) => value.choice === OTHER ? value.custom.trim() : value.choice

export function WorkshopCancelReason({ value, onChange }: { value: CancelReasonValue; onChange: (value: CancelReasonValue) => void }) {
  const inputId = useId()
  const options = [NONE, ...CANCEL_REASONS, OTHER]
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-[12px] font-semibold text-[#5f5852]">Powód <span className="font-normal text-[#8b827a]">(klient zobaczy go w Yummy Club)</span></legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const active = value.choice === option
          return <button key={option || 'none'} type="button" aria-pressed={active} onClick={() => onChange({ ...value, choice: option })}
            className={`rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${active ? 'border-[#211e1b] bg-[#211e1b] text-white' : 'border-[#e3dcd4] bg-white text-[#3d3833] hover:bg-[#f7f3ef]'}`}>
            {option || 'Bez powodu'}
          </button>
        })}
      </div>
      {value.choice === OTHER && <div className="mt-2.5">
        <label htmlFor={inputId} className="sr-only">Wpisz powód</label>
        <input id={inputId} autoFocus maxLength={200} value={value.custom} onChange={(event) => onChange({ ...value, custom: event.target.value })} placeholder="Wpisz powód…"
          className="h-10 w-full rounded-xl border border-[#e3dcd4] bg-white px-3 text-[13px] outline-none focus:border-[#211e1b]" />
      </div>}
    </fieldset>
  )
}
