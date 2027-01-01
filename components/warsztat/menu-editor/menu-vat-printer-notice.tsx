'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { Info, LoaderCircle, ReceiptText, TriangleAlert } from 'lucide-react'
import { vatAdvice, type PosnetVatMemory } from '@/lib/posnet-vat-memory'
import { VAT_RATES, type VatLetter } from '@/lib/vat'

const SWR_ONCE = { revalidateOnFocus: false, revalidateIfStale: false, keepPreviousData: true } as const
const dateFormat = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })
const formatDate = (iso: string) => dateFormat.format(new Date(iso))

async function fetchMemory(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Nie udało się odczytać historii stawek kasy.')
  return (await response.json()) as PosnetVatMemory
}

function useSettledValue(value: string, delay = 500) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

/**
 * Explains POSNET's VAT lock next to the menu VAT field: lowering a rate is fine, but a name once
 * sold at a lower rate cannot go back up, so receipts carry a rate suffix ("Sos czosnkowy 8%").
 */
export function MenuVatPrinterNotice({ name, vat, savedVat }: { name: string; vat: VatLetter | ''; savedVat: VatLetter | null }) {
  const lookupName = useSettledValue(name.trim())
  const key = lookupName.length >= 2 ? `/api/workshop/posnet-vat?name=${encodeURIComponent(lookupName)}` : null
  const { data, isLoading, mutate } = useSWR(key, fetchMemory, SWR_ONCE)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)

  const rate = vat ? VAT_RATES[vat] : null
  const savedRate = savedVat ? VAT_RATES[savedVat] : null
  const advice = vatAdvice(data, rate, savedRate)
  const hasLocks = advice.locked.length > 0
  const changing = rate !== null && savedRate !== null && rate !== savedRate
  if (!rate || (!hasLocks && !advice.lowering && !changing && advice.suffixed.length === 0)) return null

  async function recordReset() {
    setResetting(true)
    try {
      const response = await fetch('/api/workshop/posnet-vat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'Zgłoszone z edytora menu' }) })
      if (!response.ok) throw new Error()
      const { resetAt } = (await response.json()) as { resetAt: string }
      await mutate({ resetAt, names: [] }, { revalidate: true })
      setConfirmReset(false)
      toast.success('Zapisano czyszczenie pamięci kasy', { description: 'Od teraz system liczy blokady stawek od nowa i nie dopisuje stawek do starych nazw.' })
    } catch {
      toast.error('Nie udało się zapisać czyszczenia pamięci kasy.')
    } finally {
      setResetting(false)
    }
  }

  const first = advice.locked[0]
  return <div role="status" className="mt-2 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
    {(changing || hasLocks) && <p className="rounded-lg bg-card px-2.5 py-1.5 text-xs text-foreground">
      <span className="font-semibold">Zasada kasy fiskalnej: </span>
      zmiana stawki VAT w dół jest zawsze możliwa, ale powrót do wyższej stawki wymaga innej nazwy pozycji na paragonie. System dopisuje wtedy stawkę sam (np. „Sos czosnkowy 8%”).
    </p>}
    {hasLocks && <div className="flex gap-2">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm font-semibold text-amber-950">Kasa ma tę nazwę zablokowaną na {first.lockedRate}%</p>
        <p>
          {`„${first.name}” było już sprzedane po ${first.lockedRate}%. Kasa fiskalna nie pozwala wrócić do wyższej stawki pod tą samą nazwą (błąd 2106), dlatego przy ${rate}% system sam drukuje tę pozycję pod inną nazwą:`}
        </p>
        <p className="flex items-center gap-1.5 self-start rounded-md bg-card px-2 py-1 font-mono text-xs text-foreground"><ReceiptText className="size-3.5 shrink-0" aria-hidden="true" />{first.printedAs}</p>
        {advice.locked.length > 1 && <p>{`Dotyczy też ${advice.locked.length - 1} ${advice.locked.length - 1 === 1 ? 'innego wariantu' : 'innych wariantów'} tej pozycji (np. „${advice.locked[1].name}”).`}</p>}
        <p className="text-amber-800">{`Jeśli wolisz paragon bez dopisku, ustaw z powrotem ${first.lockedRate}%.`}</p>
      </div>
    </div>}

    {!hasLocks && advice.lowering && <div className="flex gap-2">
      <Info className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-amber-950">{`Obniżasz stawkę z ${savedRate}% na ${rate}%`}</p>
        <p>{`Obniżenie jest dozwolone. Ale po pierwszej sprzedaży po ${rate}% kasa zapamięta tę stawkę dla nazwy „${lookupName || name}” i powrót do ${savedRate}% pod tą samą nazwą będzie niemożliwy. Wtedy na paragonie system dopisze stawkę, np. „${lookupName || name} ${savedRate}%”.`}</p>
      </div>
    </div>}

    {!hasLocks && !advice.lowering && changing && <div className="flex gap-2">
      <Info className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
      <p>{`Podwyższenie stawki z ${savedRate}% na ${rate}% przejdzie bez zmiany nazwy – kasa nie sprzedawała tej pozycji po niższej stawce${data?.resetAt ? ' od ostatniego czyszczenia pamięci' : ''}. Jeśli kasa mimo to odrzuci nazwę (np. bo ktoś nabił ją ręcznie), system przy ponownym wydruku sam doda dopisek stawki.`}</p>
    </div>}

    {advice.suffixed.length > 0 && <p className="flex gap-2">
      <ReceiptText className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
      <span>{`Na paragonach ta pozycja była już drukowana z dopiskiem stawki: ${advice.suffixed.slice(0, 3).map((entry) => `„${entry.name}”`).join(', ')}${advice.suffixed.length > 3 ? '…' : ''}. To normalne po zmianie VAT – w raportach to ta sama pozycja z menu.`}</span>
    </p>}

    {(hasLocks || advice.suffixed.length > 0) && <div className="flex flex-col gap-1.5 border-t border-amber-200 pt-2">
      <p className="text-amber-800">
        {data?.resetAt ? `Pamięć towarów kasy czyszczona: ${formatDate(data.resetAt)}. ` : ''}
        Jeśli serwisant POSNET wyczyścił bazę towarów w kasie, zapisz to – system przestanie dopisywać stawki do nazw.
      </p>
      {confirmReset
        ? <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-amber-950">Potwierdzasz, że serwis wyczyścił bazę towarów kasy?</span>
            <button type="button" disabled={resetting} onClick={() => void recordReset()} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-amber-900 px-3 font-semibold text-amber-50 disabled:opacity-60">
              {resetting && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}Tak, wyczyszczona
            </button>
            <button type="button" disabled={resetting} onClick={() => setConfirmReset(false)} className="h-7 rounded-full px-2 font-semibold underline underline-offset-2">Anuluj</button>
          </div>
        : <button type="button" onClick={() => setConfirmReset(true)} className="self-start font-semibold underline underline-offset-2 hover:text-amber-950">Serwisant wyczyścił pamięć towarów kasy</button>}
    </div>}
    {isLoading && !data && <p className="flex items-center gap-1.5 text-amber-800"><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />Sprawdzam historię kasy…</p>}
  </div>
}
