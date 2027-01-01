'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AnalyticsReport } from '@/lib/analytics'
import { formatCount, formatMoney, formatPercent } from './analytics-parts'

const shortDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })
const longDay = (day: string) => {
  const text = new Date(`${day}T12:00:00`).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}
const axisMoney = (value: number) => (value >= 1000 ? `${(value / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} tys.` : `${value}`)

const COGS_COLOR = '#d4d4d8'
const KEPT_COLOR = '#10b981'

type Point = { day: string; label: string; orders: number; net: number; cogs: number; kept: number }

export function DailyProfitChart({ daily }: { daily: AnalyticsReport['daily'] }) {
  const points: Point[] = daily.map((d) => ({ day: d.day, label: shortDay(d.day), orders: d.orders, net: d.net, cogs: Math.min(d.cogs, d.net), kept: Math.round(Math.max(0, d.net - d.cogs) * 100) / 100 }))
  const withSales = points.filter((p) => p.net > 0)
  const best = withSales.reduce<Point | null>((top, p) => (!top || p.kept > top.kept ? p : top), null)
  const avgKept = withSales.length ? withSales.reduce((sum, p) => sum + p.kept, 0) / withSales.length : 0

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-zinc-700" aria-label="Legenda wykresu">
        <li className="flex items-center gap-2"><span className="size-3 rounded-sm" style={{ background: KEPT_COLOR }} aria-hidden="true" />Zostało po surowcach</li>
        <li className="flex items-center gap-2"><span className="size-3 rounded-sm" style={{ background: COGS_COLOR }} aria-hidden="true" />Poszło na surowce</li>
        <li className="text-zinc-500">Cały słupek = sprzedaż dnia</li>
      </ul>

      <div className="h-64 w-full sm:h-72" role="img" aria-label="Wykres: sprzedaż każdego dnia podzielona na koszt surowców i kwotę, która została">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer={false} data={points} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke="#f4f4f5" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717a' }} tickLine={false} axisLine={false} minTickGap={16} />
            <YAxis tick={{ fontSize: 11, fill: '#71717a' }} tickLine={false} axisLine={false} width={52} tickFormatter={axisMoney} />
            <Tooltip cursor={{ fill: '#f4f4f5' }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const p = payload[0].payload as Point
              return (
                <div className="min-w-48 rounded-xl border border-zinc-200 bg-white p-3 text-xs shadow-lg">
                  <p className="font-bold text-zinc-900">{longDay(p.day)}</p>
                  <p className="text-zinc-500">{`${formatCount(p.orders)} zamówień`}</p>
                  <dl className="mt-2 flex flex-col gap-1">
                    <Row label="Sprzedaż" value={formatMoney(p.net)} />
                    <Row label="Surowce" value={`− ${formatMoney(p.cogs)}`} dot={COGS_COLOR} />
                    <Row label="Zostało" value={formatMoney(p.kept)} dot={KEPT_COLOR} strong />
                  </dl>
                  {p.net > 0 && <p className="mt-2 border-t border-zinc-100 pt-2 text-zinc-500">{`Zostało ${formatPercent((p.kept / p.net) * 100)} sprzedaży`}</p>}
                </div>
              )
            }} />
            <Bar dataKey="cogs" stackId="day" fill={COGS_COLOR} />
            <Bar dataKey="kept" stackId="day" fill={KEPT_COLOR} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {best && (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-xl bg-emerald-50 p-3">
            <dt className="text-xs font-semibold text-emerald-800">Najlepszy dzień</dt>
            <dd className="mt-0.5 text-sm text-emerald-950"><span className="font-black">{longDay(best.day)}</span>{` – zostało ${formatMoney(best.kept)} z ${formatMoney(best.net)} sprzedaży`}</dd>
          </div>
          <div className="rounded-xl bg-zinc-50 p-3">
            <dt className="text-xs font-semibold text-zinc-600">Średnio dziennie zostaje</dt>
            <dd className="mt-0.5 text-sm text-zinc-900"><span className="font-black tabular-nums">{formatMoney(avgKept)}</span>{` (liczone z ${withSales.length} dni ze sprzedażą)`}</dd>
          </div>
        </dl>
      )}
    </div>
  )
}

function Row({ label, value, dot, strong }: { label: string; value: string; dot?: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="flex items-center gap-1.5 text-zinc-600">{dot && <span className="size-2 rounded-sm" style={{ background: dot }} aria-hidden="true" />}{label}</dt>
      <dd className={strong ? 'font-black tabular-nums text-emerald-700' : 'font-semibold tabular-nums text-zinc-900'}>{value}</dd>
    </div>
  )
}
