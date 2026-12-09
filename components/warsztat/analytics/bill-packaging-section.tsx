'use client'

import { useState } from 'react'
import type { FullPeriodReport } from '@/lib/analytics'
import { DataTable, PeriodPicker, Section, formatCount, formatMoney } from './analytics-parts'
import { lastDays, periodKey, usePeriodReport } from './profit-snapshot'
import { SectionTotal } from './section-period'

/** Pudełka i torby doliczane do rachunku: ile sprzedano, ile kosztowały i ile na nich zostaje. */
export function BillPackagingSection() {
  const [days, setDays] = useState(30)
  const { data, error, isLoading } = usePeriodReport<FullPeriodReport>(periodKey(lastDays(days), true))
  const packaging = data?.packaging
  const kinds = packaging?.kinds ?? []
  const missingCost = kinds.some((k) => !k.has_cost)

  return (
    <Section title="3. Opakowania doliczane do rachunku" description="Pudełka i torby, za które klient płaci osobno. Zarabiasz na nich różnicę między ceną na rachunku a ceną zakupu."
      aside={packaging && packaging.qty > 0 ? <SectionTotal label="Zostaje" value={formatMoney(packaging.revenue - packaging.cogs)} /> : null}>
      <div className="flex flex-col gap-3">
        <PeriodPicker value={days} onChange={setDays} />
        {error ? <p className="text-sm text-red-600">{error.message}</p>
          : isLoading && !data ? (
            <ul className="flex flex-col gap-2" aria-hidden="true">
              {Array.from({ length: 3 }, (_, i) => <li key={i} className="h-11 animate-pulse rounded-lg bg-zinc-100" />)}
            </ul>
          ) : (
            <DataTable empty="Brak opakowań doliczonych do rachunku w tym okresie."
              head={[{ label: 'Opakowanie' }, { label: 'Sztuk', align: 'right' }, { label: 'Klienci zapłacili', align: 'right' }, { label: 'Kosztowały cię', align: 'right' }, { label: 'Zostaje', align: 'right' }]}
              rows={kinds.map((k) => [
                <span key="n">{k.name}{!k.has_cost && <span className="ml-1.5 rounded bg-amber-50 px-1 py-0.5 text-[10px] font-bold text-amber-700">brak ceny zakupu</span>}</span>,
                formatCount(k.qty), formatMoney(k.revenue), k.has_cost ? formatMoney(k.cogs) : '–',
                k.has_cost ? <span key="m" className="text-emerald-700">{formatMoney(k.revenue - k.cogs)}</span> : <span key="m" className="text-zinc-400">?</span>,
              ])} />
          )}
        {missingCost && (
          <p className="rounded-lg bg-amber-50 p-2.5 text-xs leading-relaxed text-amber-800">
            {'Przy „brak ceny zakupu” nie wiemy, ile cię kosztuje opakowanie, więc liczymy je bez zysku. W „1. Składniki bazowe i opakowania” dodaj opakowanie (jednostka „szt”), wpisz cenę zakupu i w polu „Na rachunku jako” wybierz, które to opakowanie.'}
          </p>
        )}
      </div>
    </Section>
  )
}
