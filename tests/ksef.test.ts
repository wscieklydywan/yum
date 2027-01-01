import { describe, expect, it } from 'vitest'
import { formatDateForQr, formatNip, isValidPolishNip, normalizeNip, vatLetterToKsefRate } from '../lib/ksef-types'
import { FA3_NAMESPACE, buildFa3CorrectionXml, buildFa3Xml, buildKsefLinesFromOrder, calculateKsefTotals } from '../lib/ksef-xml'

describe('KSeF helpers', () => {
  it('validates Polish NIP checksums correctly', () => {
    expect(isValidPolishNip('6423234493')).toBe(true)
    expect(isValidPolishNip('642-323-44-93')).toBe(true)
    expect(isValidPolishNip('6423234494')).toBe(false)
    expect(isValidPolishNip('0000000000')).toBe(false)
    expect(isValidPolishNip('12345')).toBe(false)
    expect(normalizeNip('642-323-44-93')).toBe('6423234493')
    expect(formatNip('6423234493')).toBe('642-323-44-93')
  })

  it('maps menu VAT letters to KSeF rates and formats QR dates', () => {
    expect(vatLetterToKsefRate('A')).toBe('23')
    expect(vatLetterToKsefRate('B')).toBe('8')
    expect(vatLetterToKsefRate('C')).toBe('5')
    expect(vatLetterToKsefRate('D')).toBe('0')
    expect(formatDateForQr('2026-12-29')).toBe('29-12-2026')
  })

  it('calculates mixed-rate VAT totals without rounding drift', () => {
    const totals = calculateKsefTotals([
      { name: 'Burger Classic', unit: 'szt.', quantity: 2, unitPriceGross: 35, vatRate: '8' },
      { name: 'Pepsi 0.5l', unit: 'szt.', quantity: 1, unitPriceGross: 10, vatRate: '23' },
    ])
    expect(totals.grossTotal).toBe(80)
    expect(totals.byVat['8'].gross).toBe(70)
    expect(totals.byVat['23'].gross).toBe(10)
    expect(Number((totals.netTotal + totals.vatTotal).toFixed(2))).toBe(80)
  })

  it('generates valid FA(3) XML structure with required tags and escaping', () => {
    const { xml } = buildFa3Xml(
      {
        invoiceNumber: 'FV/2026/12/0001',
        issueDate: '2026-12-29',
        saleDate: '2026-12-29',
        invoiceCity: 'Rybnik',
        seller: {
          nip: '642-323-44-93',
          name: 'Test & Firma Sp. z o.o.',
          addressLine1: 'ul. Przykładowa 1',
          addressLine2: '44-270 Rybnik',
          email: 'biuro@example.com',
        },
        buyer: {
          nip: '5260250995',
          name: 'Nabywca <Test>',
          addressLine1: 'ul. Kupiecka 5',
        },
        paymentMethod: 'card',
        paid: true,
        isReceiptInvoice: true,
        receiptNumber: '01234',
        cashRegisterId: 'ABC1234567',
        lines: [
          { name: 'Burger & Frytki', unit: 'szt.', quantity: 1, unitPriceGross: 40, vatRate: '8' },
          { name: 'Napój', unit: 'szt.', quantity: 1, unitPriceGross: 12.3, vatRate: '23' },
        ],
      },
      new Date('2026-12-29T12:00:00Z'),
    )

    expect(xml).toContain(`xmlns="${FA3_NAMESPACE}"`)
    expect(xml).toContain('kodSystemowy="FA (3)" wersjaSchemy="1-0E"')
    expect(xml).toContain('<WariantFormularza>3</WariantFormularza>')
    expect(xml).toContain('<Nazwa>Test &amp; Firma Sp. z o.o.</Nazwa>')
    expect(xml).toContain('<Nazwa>Nabywca &lt;Test&gt;</Nazwa>')
    expect(xml).toContain('<JST>2</JST>')
    expect(xml).toContain('<GV>2</GV>')
    expect(xml).toContain('<P_13_1>10.00</P_13_1>')
    expect(xml).toContain('<P_14_1>2.30</P_14_1>')
    expect(xml).toContain('<P_13_2>37.04</P_13_2>')
    expect(xml).toContain('<P_14_2>2.96</P_14_2>')
    expect(xml).toContain('<P_15>52.30</P_15>')
    expect(xml).toContain('<P_19N>1</P_19N>')
    expect(xml).toContain('<P_22N>1</P_22N>')
    expect(xml).toContain('<P_PMarzyN>1</P_PMarzyN>')
    expect(xml).toContain('<FP>1</FP>')
    expect(xml).toContain('<Klucz>Nr paragonu</Klucz>')
    expect(xml).toContain('<Wartosc>01234</Wartosc>')
    expect(xml).toContain('<Klucz>Nr unikatowy kasy</Klucz>')
    expect(xml).toContain('<Wartosc>ABC1234567</Wartosc>')
    expect(xml.indexOf('<FP>1</FP>')).toBeLessThan(xml.indexOf('<DodatkowyOpis>'))
    expect(xml.indexOf('<DodatkowyOpis>')).toBeLessThan(xml.indexOf('<FaWiersz>'))
    expect(xml.indexOf('<FaWiersz>')).toBeLessThan(xml.indexOf('<Platnosc>'))
    expect(xml).toContain('<FormaPlatnosci>2</FormaPlatnosci>')
  })

  it('converts order items with discount and delivery fee to KSeF draft lines', () => {
    const lines = buildKsefLinesFromOrder({
      items: [
        { name: 'Burger', quantity: 2, unitPrice: 40, vat: 'B' },
        { name: 'Cola', quantity: 1, unitPrice: 20, vat: 'A' },
        { name: 'Anulowane', quantity: 1, unitPrice: 15, vat: 'B', cancelled: true },
      ],
      discount: 10,
      deliveryFee: 8,
    })
    expect(lines).toHaveLength(3)
    expect(lines[0]).toMatchObject({ name: 'Burger', unitPriceGross: 36, vatRate: '8' })
    expect(lines[1]).toMatchObject({ name: 'Cola', unitPriceGross: 18, vatRate: '23' })
    expect(lines[2]).toMatchObject({ name: 'Dostawa', unitPriceGross: 8, unit: 'usł.' })
  })

  it('generates valid FA(3) KOR correcting invoice XML with negative deltas', () => {
    const { xml, totals } = buildFa3CorrectionXml(
      {
        invoiceNumber: 'KOR/2026/12/0001',
        issueDate: '2026-12-30',
        original: {
          invoiceNumber: 'FV/2026/12/0001',
          issueDate: '2026-12-29',
          saleDate: '2026-12-29',
          ksefNumber: '6423234493-20261229-ABC123DEF456-99',
        },
        reason: 'Zwrot towaru',
        seller: {
          nip: '6423234493',
          name: 'Yummy Test',
          addressLine1: 'ul. Testowa 1',
        },
        buyer: {
          nip: '5260250995',
          name: 'Klient Firma',
        },
        paymentMethod: 'cash',
        returnedLines: [
          { name: 'Burger Classic', unit: 'szt.', quantity: 1, unitPriceGross: 27, vatRate: '8' },
        ],
      },
      new Date('2026-12-30T10:00:00Z'),
    )

    expect(totals.grossTotal).toBe(-27)
    expect(xml).toContain('<RodzajFaktury>KOR</RodzajFaktury>')
    expect(xml).toContain('<PrzyczynaKorekty>Zwrot towaru</PrzyczynaKorekty>')
    expect(xml).toContain('<DataWystFaKorygowanej>2026-12-29</DataWystFaKorygowanej>')
    expect(xml).toContain('<NrFaKorygowanej>FV/2026/12/0001</NrFaKorygowanej>')
    expect(xml).toContain('<NrKSeF>1</NrKSeF>')
    expect(xml).toContain('<NrKSeFFaKorygowanej>6423234493-20261229-ABC123DEF456-99</NrKSeFFaKorygowanej>')
    expect(xml).toContain('<P_8B>-1</P_8B>')
    expect(xml).toContain('<P_15>-27.00</P_15>')
    expect(xml.indexOf('<DaneFaKorygowanej>')).toBeLessThan(xml.indexOf('<FaWiersz>'))
  })

  it('supports foreign EU and non-EU buyers in FA(3) Podmiot2 without Polish NIP', () => {
    const eu = buildFa3Xml({
      invoiceNumber: 'FV/2026/12/0002',
      issueDate: '2026-12-30',
      saleDate: '2026-12-30',
      seller: { nip: '6423234493', name: 'Yummy Test', addressLine1: 'ul. Testowa 1' },
      buyer: { kind: 'eu', country: 'DE', nip: 'DE123456789', name: 'Berlin GmbH' },
      paymentMethod: 'card',
      paid: true,
      lines: [{ name: 'Burger', unit: 'szt.', quantity: 1, unitPriceGross: 30, vatRate: '8' }],
    })
    expect(eu.xml).toContain('<KodUE>DE</KodUE>')
    expect(eu.xml).toContain('<NrVatUE>123456789</NrVatUE>')
    expect(eu.xml.split('<Podmiot2>')[1]).not.toContain('<NIP>')

    const nonEu = buildFa3Xml({
      invoiceNumber: 'FV/2026/12/0003',
      issueDate: '2026-12-30',
      saleDate: '2026-12-30',
      seller: { nip: '6423234493', name: 'Yummy Test', addressLine1: 'ul. Testowa 1' },
      buyer: { kind: 'other', country: 'US', nip: '987654321', name: 'Acme LLC' },
      paymentMethod: 'transfer',
      paid: true,
      lines: [{ name: 'Catering', unit: 'usł.', quantity: 1, unitPriceGross: 500, vatRate: '8' }],
    })
    expect(nonEu.xml).toContain('<KodKraju>US</KodKraju>')
    expect(nonEu.xml).toContain('<NrID>987654321</NrID>')
    expect(nonEu.xml.split('<Podmiot2>')[1]).not.toContain('<NIP>')
  })
})
