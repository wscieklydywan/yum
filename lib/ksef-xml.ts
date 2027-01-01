import {
  KSEF_VAT_RATES,
  normalizeNip,
  roundMoney,
  vatLetterToKsefRate,
  vatRatePercent,
  type KsefLineCalculated,
  type KsefLineInput,
  type KsefPaymentMethod,
  type KsefVatRate,
} from './ksef-types'

export const FA3_NAMESPACE = 'http://crd.gov.pl/wzor/2025/06/25/13775/'
export const FA3_SYSTEM_CODE = 'FA (3)'
export const FA3_SCHEMA_VERSION = '1-0E'

export type KsefInvoicePayload = {
  invoiceNumber: string
  issueDate: string
  saleDate: string
  seller: {
    nip: string
    name: string
    addressLine1: string
    addressLine2?: string
    country?: string
    email?: string
    phone?: string
    bankAccount?: string
  }
  buyer: {
    kind?: 'pl' | 'eu' | 'other'
    nip: string
    name: string
    addressLine1?: string
    addressLine2?: string
    country?: string
    email?: string
  }
  invoiceCity?: string
  currency?: string
  paymentMethod: KsefPaymentMethod
  paid: boolean
  paymentDueDate?: string | null
  /** Marks the invoice as FP (faktura do paragonu) per Polish VAT Act art. 109 ust. 3d. */
  isReceiptInvoice?: boolean
  receiptNumber?: string | null
  cashRegisterId?: string | null
  lines: KsefLineInput[]
}

export type CalculatedKsefTotals = {
  lines: KsefLineCalculated[]
  byVat: Record<KsefVatRate, { net: number; vat: number; gross: number }>
  netTotal: number
  vatTotal: number
  grossTotal: number
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function fmt(value: number): string {
  return roundMoney(value).toFixed(2)
}

function fmtQty(value: number): string {
  if (Number.isInteger(value)) return String(value)
  return value.toFixed(4).replace(/\.?0+$/, '')
}

/**
 * Calculates invoice line amounts and tax rate buckets from gross unit prices.
 * Grouping VAT calculation by rate prevents 0,01 PLN rounding drift between sum(lines) and P_13/P_14/P_15.
 */
export function calculateKsefTotals(lines: KsefLineInput[]): CalculatedKsefTotals {
  const byVat: Record<KsefVatRate, { net: number; vat: number; gross: number }> = {
    '23': { net: 0, vat: 0, gross: 0 },
    '8': { net: 0, vat: 0, gross: 0 },
    '5': { net: 0, vat: 0, gross: 0 },
    '0': { net: 0, vat: 0, gross: 0 },
    zw: { net: 0, vat: 0, gross: 0 },
  }

  const calculated: KsefLineCalculated[] = lines.map((line) => {
    const qty = Number(line.quantity)
    const unitGross = Number(line.unitPriceGross)
    const rate = KSEF_VAT_RATES.includes(line.vatRate) ? line.vatRate : '8'
    const pct = vatRatePercent(rate)

    const grossTotal = roundMoney(qty * unitGross)
    const netTotal = pct > 0 ? roundMoney(grossTotal / (1 + pct / 100)) : grossTotal
    const vatTotal = roundMoney(grossTotal - netTotal)
    const unitPriceNet = qty > 0 ? Math.round((netTotal / qty + Number.EPSILON) * 10000) / 10000 : 0

    byVat[rate].gross = roundMoney(byVat[rate].gross + grossTotal)
    byVat[rate].net = roundMoney(byVat[rate].net + netTotal)
    byVat[rate].vat = roundMoney(byVat[rate].vat + vatTotal)

    return {
      name: line.name.trim().slice(0, 256),
      unit: (line.unit || 'szt.').trim().slice(0, 20),
      quantity: qty,
      unitPriceGross: roundMoney(unitGross),
      vatRate: rate,
      grossTotal,
      netTotal,
      vatTotal,
      unitPriceNet,
    }
  })

  const netTotal = roundMoney(Object.values(byVat).reduce((sum, bucket) => sum + bucket.net, 0))
  const vatTotal = roundMoney(Object.values(byVat).reduce((sum, bucket) => sum + bucket.vat, 0))
  const grossTotal = roundMoney(Object.values(byVat).reduce((sum, bucket) => sum + bucket.gross, 0))

  return { lines: calculated, byVat, netTotal, vatTotal, grossTotal }
}

function ksefPaymentCode(method: KsefPaymentMethod): string {
  if (method === 'cash') return '1'
  if (method === 'card') return '2'
  return '6'
}

/**
 * Generates an FA(3) compliant XML document following the official schema order
 * (`http://crd.gov.pl/wzor/2025/06/25/13775/`).
 */
export function buildFa3Xml(payload: KsefInvoicePayload, now = new Date()): {
  xml: string
  totals: CalculatedKsefTotals
} {
  const totals = calculateKsefTotals(payload.lines)
  const createdAtIso = now.toISOString().replace(/\.\d{3}Z$/, 'Z')
  const currency = payload.currency || 'PLN'
  const sellerNip = normalizeNip(payload.seller.nip)
  const buyerKind = payload.buyer.kind ?? 'pl'
  const buyerCountry = (payload.buyer.country || 'PL').trim().toUpperCase().slice(0, 2)
  const buyerNip = buyerKind === 'pl' ? normalizeNip(payload.buyer.nip) : payload.buyer.nip.trim().toUpperCase()
  const buyerIdXml = buyerKind === 'eu'
    ? [
        `      <KodUE>${escapeXml(buyerCountry)}</KodUE>`,
        `      <NrVatUE>${escapeXml(buyerNip.startsWith(buyerCountry) ? buyerNip.slice(buyerCountry.length) : buyerNip)}</NrVatUE>`,
      ]
    : buyerKind === 'other'
    ? [
        ...(buyerCountry ? [`      <KodKraju>${escapeXml(buyerCountry)}</KodKraju>`] : []),
        `      <NrID>${escapeXml(buyerNip)}</NrID>`,
      ]
    : [`      <NIP>${escapeXml(buyerNip)}</NIP>`]

  const summaryLines: string[] = []
  if (totals.byVat['23'].gross > 0) {
    summaryLines.push(`    <P_13_1>${fmt(totals.byVat['23'].net)}</P_13_1>`)
    summaryLines.push(`    <P_14_1>${fmt(totals.byVat['23'].vat)}</P_14_1>`)
  }
  if (totals.byVat['8'].gross > 0) {
    summaryLines.push(`    <P_13_2>${fmt(totals.byVat['8'].net)}</P_13_2>`)
    summaryLines.push(`    <P_14_2>${fmt(totals.byVat['8'].vat)}</P_14_2>`)
  }
  if (totals.byVat['5'].gross > 0) {
    summaryLines.push(`    <P_13_3>${fmt(totals.byVat['5'].net)}</P_13_3>`)
    summaryLines.push(`    <P_14_3>${fmt(totals.byVat['5'].vat)}</P_14_3>`)
  }
  if (totals.byVat['0'].gross > 0) {
    summaryLines.push(`    <P_13_6_1>${fmt(totals.byVat['0'].net)}</P_13_6_1>`)
  }
  if (totals.byVat.zw.gross > 0) {
    summaryLines.push(`    <P_13_7>${fmt(totals.byVat.zw.net)}</P_13_7>`)
  }

  const rowXml = totals.lines
    .map((line, index) => {
      return [
        '    <FaWiersz>',
        `      <NrWierszaFa>${index + 1}</NrWierszaFa>`,
        `      <P_7>${escapeXml(line.name)}</P_7>`,
        `      <P_8A>${escapeXml(line.unit)}</P_8A>`,
        `      <P_8B>${fmtQty(line.quantity)}</P_8B>`,
        `      <P_9A>${line.unitPriceNet.toFixed(2)}</P_9A>`,
        `      <P_11>${fmt(line.netTotal)}</P_11>`,
        `      <P_11Vat>${fmt(line.vatTotal)}</P_11Vat>`,
        `      <P_12>${line.vatRate}</P_12>`,
        '    </FaWiersz>',
      ].join('\n')
    })
    .join('\n')

  const sellerContact: string[] = []
  if (payload.seller.email?.trim()) sellerContact.push(`      <Email>${escapeXml(payload.seller.email.trim())}</Email>`)
  if (payload.seller.phone?.trim()) sellerContact.push(`      <Telefon>${escapeXml(payload.seller.phone.trim())}</Telefon>`)

  const buyerAddress: string[] = []
  if (payload.buyer.addressLine1?.trim()) {
    buyerAddress.push('    <Adres>')
    buyerAddress.push(`      <KodKraju>${escapeXml(payload.buyer.country || 'PL')}</KodKraju>`)
    buyerAddress.push(`      <AdresL1>${escapeXml(payload.buyer.addressLine1.trim())}</AdresL1>`)
    if (payload.buyer.addressLine2?.trim()) {
      buyerAddress.push(`      <AdresL2>${escapeXml(payload.buyer.addressLine2.trim())}</AdresL2>`)
    }
    buyerAddress.push('    </Adres>')
  }

  const buyerContact = payload.buyer.email?.trim()
    ? [
        '    <DaneKontaktowe>',
        `      <Email>${escapeXml(payload.buyer.email.trim())}</Email>`,
        '    </DaneKontaktowe>',
      ]
    : []

  const paymentLines: string[] = ['    <Platnosc>']
  if (payload.paid) {
    paymentLines.push('      <Zaplacono>1</Zaplacono>')
    paymentLines.push(`      <DataZaplaty>${escapeXml(payload.saleDate)}</DataZaplaty>`)
  } else if (payload.paymentDueDate) {
    paymentLines.push('      <TerminPlatnosci>')
    paymentLines.push(`        <Termin>${escapeXml(payload.paymentDueDate)}</Termin>`)
    paymentLines.push('      </TerminPlatnosci>')
  }
  paymentLines.push(`      <FormaPlatnosci>${ksefPaymentCode(payload.paymentMethod)}</FormaPlatnosci>`)
  if (payload.seller.bankAccount?.trim() && payload.paymentMethod === 'transfer') {
    const nrb = payload.seller.bankAccount.replace(/\s+/g, '')
    if (/^\d{26}$/.test(nrb)) {
      paymentLines.push('      <RachunekBankowy>')
      paymentLines.push(`        <NrRB>${nrb}</NrRB>`)
      paymentLines.push('      </RachunekBankowy>')
    }
  }
  paymentLines.push('    </Platnosc>')

  const fpLines: string[] = []
  if (payload.isReceiptInvoice) {
    fpLines.push('    <FP>1</FP>')
  }
  if (payload.receiptNumber?.trim()) {
    fpLines.push('    <DodatkowyOpis>')
    fpLines.push('      <Klucz>Nr paragonu</Klucz>')
    fpLines.push(`      <Wartosc>${escapeXml(payload.receiptNumber.trim().slice(0, 100))}</Wartosc>`)
    fpLines.push('    </DodatkowyOpis>')
  }
  if (payload.cashRegisterId?.trim()) {
    fpLines.push('    <DodatkowyOpis>')
    fpLines.push('      <Klucz>Nr unikatowy kasy</Klucz>')
    fpLines.push(`      <Wartosc>${escapeXml(payload.cashRegisterId.trim().slice(0, 100))}</Wartosc>`)
    fpLines.push('    </DodatkowyOpis>')
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<Faktura xmlns="${FA3_NAMESPACE}">`,
    '  <Naglowek>',
    `    <KodFormularza kodSystemowy="${FA3_SYSTEM_CODE}" wersjaSchemy="${FA3_SCHEMA_VERSION}">FA</KodFormularza>`,
    '    <WariantFormularza>3</WariantFormularza>',
    `    <DataWytworzeniaFa>${createdAtIso}</DataWytworzeniaFa>`,
    '    <SystemInfo>Yummy Warsztat</SystemInfo>',
    '  </Naglowek>',
    '  <Podmiot1>',
    '    <DaneIdentyfikacyjne>',
    `      <NIP>${escapeXml(sellerNip)}</NIP>`,
    `      <Nazwa>${escapeXml(payload.seller.name.trim())}</Nazwa>`,
    '    </DaneIdentyfikacyjne>',
    '    <Adres>',
    `      <KodKraju>${escapeXml(payload.seller.country || 'PL')}</KodKraju>`,
    `      <AdresL1>${escapeXml(payload.seller.addressLine1.trim())}</AdresL1>`,
    ...(payload.seller.addressLine2?.trim()
      ? [`      <AdresL2>${escapeXml(payload.seller.addressLine2.trim())}</AdresL2>`]
      : []),
    '    </Adres>',
    ...(sellerContact.length ? ['    <DaneKontaktowe>', ...sellerContact, '    </DaneKontaktowe>'] : []),
    '  </Podmiot1>',
    '  <Podmiot2>',
    '    <DaneIdentyfikacyjne>',
    ...buyerIdXml,
    `      <Nazwa>${escapeXml(payload.buyer.name.trim())}</Nazwa>`,
    '    </DaneIdentyfikacyjne>',
    ...buyerAddress,
    ...buyerContact,
    '    <JST>2</JST>',
    '    <GV>2</GV>',
    '  </Podmiot2>',
    '  <Fa>',
    `    <KodWaluty>${escapeXml(currency)}</KodWaluty>`,
    `    <P_1>${escapeXml(payload.issueDate)}</P_1>`,
    ...(payload.invoiceCity?.trim() ? [`    <P_1M>${escapeXml(payload.invoiceCity.trim())}</P_1M>`] : []),
    `    <P_2>${escapeXml(payload.invoiceNumber)}</P_2>`,
    `    <P_6>${escapeXml(payload.saleDate)}</P_6>`,
    ...summaryLines,
    `    <P_15>${fmt(totals.grossTotal)}</P_15>`,
    '    <Adnotacje>',
    '      <P_16>2</P_16>',
    '      <P_17>2</P_17>',
    '      <P_18>2</P_18>',
    '      <P_18A>2</P_18A>',
    '      <Zwolnienie>',
    '        <P_19N>1</P_19N>',
    '      </Zwolnienie>',
    '      <NoweSrodkiTransportu>',
    '        <P_22N>1</P_22N>',
    '      </NoweSrodkiTransportu>',
    '      <P_23>2</P_23>',
    '      <PMarzy>',
    '        <P_PMarzyN>1</P_PMarzyN>',
    '      </PMarzy>',
    '    </Adnotacje>',
    '    <RodzajFaktury>VAT</RodzajFaktury>',
    ...fpLines,
    rowXml,
    ...paymentLines,
    '  </Fa>',
    '</Faktura>',
  ].join('\n')

  return { xml, totals }
}

export type OrderLikeForKsef = {
  items: Array<{
    name: string
    quantity: number
    unitPrice?: number | null
    vat?: string | null
    cancelled?: boolean
  }>
  discount?: number | null
  deliveryFee?: number | null
  paymentMethod?: string | null
}

/** Converts an order's billable lines into KSeF draft lines (gross unit prices, preserving VAT letters). */
export function buildKsefLinesFromOrder(order: OrderLikeForKsef): KsefLineInput[] {
  const active = order.items.filter(
    (item) => !item.cancelled && typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice > 0 && item.quantity > 0,
  )
  const rawTotal = active.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0)
  const discount = Math.max(0, Number(order.discount ?? 0))
  const factor = rawTotal > 0 && discount > 0 ? Math.max(0, (rawTotal - Math.min(discount, rawTotal)) / rawTotal) : 1

  const lines: KsefLineInput[] = active.map((item) => ({
    name: item.name,
    unit: 'szt.',
    quantity: item.quantity,
    unitPriceGross: roundMoney(Number(item.unitPrice) * factor),
    vatRate: vatLetterToKsefRate(item.vat),
  }))

  const deliveryFee = Number(order.deliveryFee ?? 0)
  if (deliveryFee > 0) {
    const dominantVat = lines[0]?.vatRate ?? '8'
    lines.push({
      name: 'Dostawa',
      unit: 'usł.',
      quantity: 1,
      unitPriceGross: roundMoney(deliveryFee),
      vatRate: dominantVat,
    })
  }

  return lines
}

export type KsefCorrectionPayload = {
  invoiceNumber: string
  issueDate: string
  original: {
    invoiceNumber: string
    issueDate: string
    saleDate: string
    ksefNumber: string | null
  }
  reason: string
  seller: KsefInvoicePayload['seller']
  buyer: KsefInvoicePayload['buyer']
  invoiceCity?: string
  currency?: string
  paymentMethod: KsefPaymentMethod
  /** Returned lines with POSITIVE quantity and gross unit price; XML emits negative (in minus) differences. */
  returnedLines: KsefLineInput[]
}

/**
 * Generates an FA(3) correcting invoice (`KOR`) for full or partial returns against an issued KSeF invoice.
 * Emits negative (in minus) `FaWiersz` and `P_13`/`P_14`/`P_15` deltas linked via `DaneFaKorygowanej`.
 */
export function buildFa3CorrectionXml(payload: KsefCorrectionPayload, now = new Date()): {
  xml: string
  totals: CalculatedKsefTotals
} {
  const positiveTotals = calculateKsefTotals(payload.returnedLines)
  const neg = (value: number) => (value === 0 ? 0 : -roundMoney(Math.abs(value)))
  const totals: CalculatedKsefTotals = {
    lines: positiveTotals.lines.map((line) => ({
      ...line,
      quantity: -Math.abs(line.quantity),
      netTotal: neg(line.netTotal),
      vatTotal: neg(line.vatTotal),
      grossTotal: neg(line.grossTotal),
    })),
    byVat: {
      '23': { net: neg(positiveTotals.byVat['23'].net), vat: neg(positiveTotals.byVat['23'].vat), gross: neg(positiveTotals.byVat['23'].gross) },
      '8': { net: neg(positiveTotals.byVat['8'].net), vat: neg(positiveTotals.byVat['8'].vat), gross: neg(positiveTotals.byVat['8'].gross) },
      '5': { net: neg(positiveTotals.byVat['5'].net), vat: neg(positiveTotals.byVat['5'].vat), gross: neg(positiveTotals.byVat['5'].gross) },
      '0': { net: neg(positiveTotals.byVat['0'].net), vat: 0, gross: neg(positiveTotals.byVat['0'].gross) },
      zw: { net: neg(positiveTotals.byVat.zw.net), vat: 0, gross: neg(positiveTotals.byVat.zw.gross) },
    },
    netTotal: neg(positiveTotals.netTotal),
    vatTotal: neg(positiveTotals.vatTotal),
    grossTotal: neg(positiveTotals.grossTotal),
  }

  const createdAtIso = now.toISOString().replace(/\.\d{3}Z$/, 'Z')
  const currency = payload.currency || 'PLN'
  const sellerNip = normalizeNip(payload.seller.nip)
  const buyerKind = payload.buyer.kind ?? 'pl'
  const buyerCountry = (payload.buyer.country || 'PL').trim().toUpperCase().slice(0, 2)
  const buyerNip = buyerKind === 'pl' ? normalizeNip(payload.buyer.nip) : payload.buyer.nip.trim().toUpperCase()
  const buyerIdXml = buyerKind === 'eu'
    ? [
        `      <KodUE>${escapeXml(buyerCountry)}</KodUE>`,
        `      <NrVatUE>${escapeXml(buyerNip.startsWith(buyerCountry) ? buyerNip.slice(buyerCountry.length) : buyerNip)}</NrVatUE>`,
      ]
    : buyerKind === 'other'
    ? [
        ...(buyerCountry ? [`      <KodKraju>${escapeXml(buyerCountry)}</KodKraju>`] : []),
        `      <NrID>${escapeXml(buyerNip)}</NrID>`,
      ]
    : [`      <NIP>${escapeXml(buyerNip)}</NIP>`]

  const summaryLines: string[] = []
  if (positiveTotals.byVat['23'].gross > 0) {
    summaryLines.push(`    <P_13_1>${fmt(totals.byVat['23'].net)}</P_13_1>`)
    summaryLines.push(`    <P_14_1>${fmt(totals.byVat['23'].vat)}</P_14_1>`)
  }
  if (positiveTotals.byVat['8'].gross > 0) {
    summaryLines.push(`    <P_13_2>${fmt(totals.byVat['8'].net)}</P_13_2>`)
    summaryLines.push(`    <P_14_2>${fmt(totals.byVat['8'].vat)}</P_14_2>`)
  }
  if (positiveTotals.byVat['5'].gross > 0) {
    summaryLines.push(`    <P_13_3>${fmt(totals.byVat['5'].net)}</P_13_3>`)
    summaryLines.push(`    <P_14_3>${fmt(totals.byVat['5'].vat)}</P_14_3>`)
  }
  if (positiveTotals.byVat['0'].gross > 0) {
    summaryLines.push(`    <P_13_6_1>${fmt(totals.byVat['0'].net)}</P_13_6_1>`)
  }
  if (positiveTotals.byVat.zw.gross > 0) {
    summaryLines.push(`    <P_13_7>${fmt(totals.byVat.zw.net)}</P_13_7>`)
  }

  const rowXml = totals.lines
    .map((line, index) => [
      '    <FaWiersz>',
      `      <NrWierszaFa>${index + 1}</NrWierszaFa>`,
      `      <P_7>${escapeXml(line.name)}</P_7>`,
      `      <P_8A>${escapeXml(line.unit)}</P_8A>`,
      `      <P_8B>${fmtQty(line.quantity)}</P_8B>`,
      `      <P_9A>${line.unitPriceNet.toFixed(2)}</P_9A>`,
      `      <P_11>${fmt(line.netTotal)}</P_11>`,
      `      <P_11Vat>${fmt(line.vatTotal)}</P_11Vat>`,
      `      <P_12>${line.vatRate}</P_12>`,
      '    </FaWiersz>',
    ].join('\n'))
    .join('\n')

  const sellerContact: string[] = []
  if (payload.seller.email?.trim()) sellerContact.push(`      <Email>${escapeXml(payload.seller.email.trim())}</Email>`)
  if (payload.seller.phone?.trim()) sellerContact.push(`      <Telefon>${escapeXml(payload.seller.phone.trim())}</Telefon>`)

  const buyerAddress: string[] = []
  if (payload.buyer.addressLine1?.trim()) {
    buyerAddress.push('    <Adres>')
    buyerAddress.push(`      <KodKraju>${escapeXml(payload.buyer.country || 'PL')}</KodKraju>`)
    buyerAddress.push(`      <AdresL1>${escapeXml(payload.buyer.addressLine1.trim())}</AdresL1>`)
    if (payload.buyer.addressLine2?.trim()) {
      buyerAddress.push(`      <AdresL2>${escapeXml(payload.buyer.addressLine2.trim())}</AdresL2>`)
    }
    buyerAddress.push('    </Adres>')
  }

  const buyerContact = payload.buyer.email?.trim()
    ? [
        '    <DaneKontaktowe>',
        `      <Email>${escapeXml(payload.buyer.email.trim())}</Email>`,
        '    </DaneKontaktowe>',
      ]
    : []

  const origRefLines = payload.original.ksefNumber?.trim()
    ? [
        '      <NrKSeF>1</NrKSeF>',
        `      <NrKSeFFaKorygowanej>${escapeXml(payload.original.ksefNumber.trim())}</NrKSeFFaKorygowanej>`,
      ]
    : ['      <NrKSeFN>1</NrKSeFN>']

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<Faktura xmlns="${FA3_NAMESPACE}">`,
    '  <Naglowek>',
    `    <KodFormularza kodSystemowy="${FA3_SYSTEM_CODE}" wersjaSchemy="${FA3_SCHEMA_VERSION}">FA</KodFormularza>`,
    '    <WariantFormularza>3</WariantFormularza>',
    `    <DataWytworzeniaFa>${createdAtIso}</DataWytworzeniaFa>`,
    '    <SystemInfo>Yummy Warsztat</SystemInfo>',
    '  </Naglowek>',
    '  <Podmiot1>',
    '    <DaneIdentyfikacyjne>',
    `      <NIP>${escapeXml(sellerNip)}</NIP>`,
    `      <Nazwa>${escapeXml(payload.seller.name.trim())}</Nazwa>`,
    '    </DaneIdentyfikacyjne>',
    '    <Adres>',
    `      <KodKraju>${escapeXml(payload.seller.country || 'PL')}</KodKraju>`,
    `      <AdresL1>${escapeXml(payload.seller.addressLine1.trim())}</AdresL1>`,
    ...(payload.seller.addressLine2?.trim()
      ? [`      <AdresL2>${escapeXml(payload.seller.addressLine2.trim())}</AdresL2>`]
      : []),
    '    </Adres>',
    ...(sellerContact.length ? ['    <DaneKontaktowe>', ...sellerContact, '    </DaneKontaktowe>'] : []),
    '  </Podmiot1>',
    '  <Podmiot2>',
    '    <DaneIdentyfikacyjne>',
    ...buyerIdXml,
    `      <Nazwa>${escapeXml(payload.buyer.name.trim())}</Nazwa>`,
    '    </DaneIdentyfikacyjne>',
    ...buyerAddress,
    ...buyerContact,
    '    <JST>2</JST>',
    '    <GV>2</GV>',
    '  </Podmiot2>',
    '  <Fa>',
    `    <KodWaluty>${escapeXml(currency)}</KodWaluty>`,
    `    <P_1>${escapeXml(payload.issueDate)}</P_1>`,
    ...(payload.invoiceCity?.trim() ? [`    <P_1M>${escapeXml(payload.invoiceCity.trim())}</P_1M>`] : []),
    `    <P_2>${escapeXml(payload.invoiceNumber)}</P_2>`,
    `    <P_6>${escapeXml(payload.original.saleDate)}</P_6>`,
    ...summaryLines,
    `    <P_15>${fmt(totals.grossTotal)}</P_15>`,
    '    <Adnotacje>',
    '      <P_16>2</P_16>',
    '      <P_17>2</P_17>',
    '      <P_18>2</P_18>',
    '      <P_18A>2</P_18A>',
    '      <Zwolnienie>',
    '        <P_19N>1</P_19N>',
    '      </Zwolnienie>',
    '      <NoweSrodkiTransportu>',
    '        <P_22N>1</P_22N>',
    '      </NoweSrodkiTransportu>',
    '      <P_23>2</P_23>',
    '      <PMarzy>',
    '        <P_PMarzyN>1</P_PMarzyN>',
    '      </PMarzy>',
    '    </Adnotacje>',
    '    <RodzajFaktury>KOR</RodzajFaktury>',
    `    <PrzyczynaKorekty>${escapeXml(payload.reason.trim().slice(0, 256) || 'Zwrot towaru')}</PrzyczynaKorekty>`,
    '    <DaneFaKorygowanej>',
    `      <DataWystFaKorygowanej>${escapeXml(payload.original.issueDate)}</DataWystFaKorygowanej>`,
    `      <NrFaKorygowanej>${escapeXml(payload.original.invoiceNumber)}</NrFaKorygowanej>`,
    ...origRefLines,
    '    </DaneFaKorygowanej>',
    rowXml,
    '    <Platnosc>',
    '      <Zaplacono>1</Zaplacono>',
    `      <DataZaplaty>${escapeXml(payload.issueDate)}</DataZaplaty>`,
    `      <FormaPlatnosci>${ksefPaymentCode(payload.paymentMethod)}</FormaPlatnosci>`,
    '    </Platnosc>',
    '  </Fa>',
    '</Faktura>',
  ].join('\n')

  return { xml, totals }
}
