import { describe, expect, it } from 'vitest'
import { MAX_RECEIPT_NAME, vatSuffixedName, withVatFloorNames, type FiscalReceipt, type ReceiptLine } from '../lib/fiscal-receipt'
import { isVatLockError, vatAdvice } from '../lib/posnet-vat-memory'

const line = (name: string, vatRate: number): ReceiptLine => ({ name, quantity: 1, unitPrice: 200, total: 200, vat: vatRate === 5 ? 'C' : vatRate === 23 ? 'A' : 'B', vatRate })
const receipt = (lines: ReceiptLine[], kind: FiscalReceipt['kind'] = 'receipt'): FiscalReceipt => ({
  version: 1, kind, id: 'doc', orderNumber: '#1', issuedAt: '', currency: 'PLN', lines, discount: 0, vatSummary: [], totalTax: 0, total: 200, payment: 'cash',
})

describe('vatAdvice', () => {
  const memory = { resetAt: null, names: [
    { name: 'Sos czosnkowy', minRate: 5, lastRate: 5, lastPrintedAt: '2026-11-22T12:43:00Z' },
    { name: 'Sos czosnkowy 8%', minRate: 8, lastRate: 8, lastPrintedAt: '2026-12-06T12:00:00Z' },
  ] }

  it('shows the suffixed receipt name when the selected rate is above the lock', () => {
    const advice = vatAdvice(memory, 8, 8)
    expect(advice.locked).toEqual([{ name: 'Sos czosnkowy', lockedRate: 5, printedAs: 'Sos czosnkowy 8%', since: '2026-11-22T12:43:00Z' }])
    expect(advice.suffixed.map((entry) => entry.name)).toEqual(['Sos czosnkowy 8%'])
  })

  it('has no lock at the locked rate and flags lowering', () => {
    const advice = vatAdvice(memory, 5, 8)
    expect(advice.locked).toEqual([])
    expect(advice.lowering).toBe(true)
  })

  it('forgets locks after a printer memory reset (empty history)', () => {
    expect(vatAdvice({ resetAt: '2026-12-07T00:00:00Z', names: [] }, 8, 8).locked).toEqual([])
  })
})

describe('isVatLockError', () => {
  it('detects the bridge 2106 message', () => {
    expect(isVatLockError(new Error('POSNET odrzucił polecenie (kod 2106). Sprawdź status drukarki przed ponowieniem.'))).toBe(true)
    expect(isVatLockError(new Error('Towar zablokowany (kod POSNET 2106).'))).toBe(true)
    expect(isVatLockError(new Error('POSNET odrzucił polecenie (kod 2054).'))).toBe(false)
  })
})

describe('withVatFloorNames', () => {
  it('renames a line sold at a higher rate than POSNET has locked (2106)', () => {
    const { receipt: out, changed } = withVatFloorNames(receipt([line('Sos czosnkowy', 8), line('Sztoser (Single)', 8)]), new Map([['Sos czosnkowy', 5], ['Sztoser (Single)', 8]]))
    expect(changed).toBe(true)
    expect(out.lines.map((l) => l.name)).toEqual(['Sos czosnkowy 8%', 'Sztoser (Single)'])
  })

  it('keeps names sold at the locked rate or lower', () => {
    const { changed } = withVatFloorNames(receipt([line('MILKSHAKE', 8), line('Sos serowy', 5)]), new Map([['MILKSHAKE', 23], ['Sos serowy', 5]]))
    expect(changed).toBe(false)
  })

  it('leaves refunds alone', () => {
    expect(withVatFloorNames(receipt([line('Sos czosnkowy', 8)], 'refund'), new Map([['Sos czosnkowy', 5]])).changed).toBe(false)
  })

  it('fits the POSNET name limit and is idempotent', () => {
    const long = 'X'.repeat(MAX_RECEIPT_NAME)
    const named = vatSuffixedName(long, 23)
    expect(Array.from(named).length).toBe(MAX_RECEIPT_NAME)
    expect(named.endsWith(' 23%')).toBe(true)
    expect(vatSuffixedName(named, 23)).toBe(named)
  })
})
