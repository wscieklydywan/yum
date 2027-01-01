import { flavors, getPackage, isPartyBoxMenuProduct, packages, type CateringPackage } from './catering'
import type { Product, ProductComponent, Station } from './menu'
import { displayName, setFields, setKeyFor, type ResolvedSelection, type SeparateLine } from './menu-config'
import type { VatLetter } from './vat'

const flavorName = (id: string) => flavors.find((f) => f.id === id)?.name ?? id

export type BoxBurgerCount = { name: string; count: number }

export type OrderItemDraft = {
  productId?: string
  quantity: number
  name: string
  options?: string
  unitPrice: number
  station: Station
  vat?: VatLetter
  set?: string
  setTitle?: string
  label?: string
}

export type BoxOrderLine = OrderItemDraft & { set: string; label: string }

const BUSINESS_SUFFIX_RE = /\bbusiness\s*box\s*(s|m|l)\b/i
const PARTY_X2_RE = /270|\bx\s*2\b|×\s*2/i
const BURGER_ITEM_RE = /burger/i
const CASHIER_ITEM_RE = /\b(pepsi|mirinda|7up|woda|sok|nap[óo]j|lemoniada)\b/i
const DEFAULT_INCLUDED_DRINK_PLN = 5

const round = (value: number) => Math.round(value * 100) / 100

function miniBurgerWord(count: number) {
  if (count === 1) return 'mini burger'
  const last = count % 10
  const lastTwo = count % 100
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'mini burgery' : 'mini burgerów'
}

export function componentStation(label: string, fallback: Station = 'kitchen'): Station {
  return CASHIER_ITEM_RE.test(label) ? 'cashier' : fallback
}

/** Matches a menu product or variant/name to its Party Box or Business Box package definition. */
export function resolveBoxPackage({
  productId,
  category,
  productName,
  variantName,
  price,
}: {
  productId?: string
  category?: string | null
  productName: string
  variantName?: string
  price?: number
}): CateringPackage | null {
  const isBox =
    isPartyBoxMenuProduct({ id: productId ?? '', category: category ?? '' }) ||
    category === 'business-box' ||
    /\b(party|business)\s*box\b/i.test(`${variantName ?? ''} ${productName}`)
  if (!isBox) return null

  const hay = `${variantName ?? ''} ${productName}`.toLocaleLowerCase('pl-PL')
  const businessMatch = hay.match(BUSINESS_SUFFIX_RE)
  if (businessMatch) {
    return getPackage(`business-${businessMatch[1].toLowerCase()}`) ?? null
  }
  if (/business/i.test(hay)) {
    const businessPackages = packages.filter((pkg) => pkg.group === 'business')
    if (typeof price === 'number' && Number.isFinite(price)) {
      return [...businessPackages].sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))[0] ?? null
    }
    return businessPackages[0] ?? null
  }

  if (PARTY_X2_RE.test(hay) || (typeof price === 'number' && price >= 240)) {
    return getPackage('party-box-x2') ?? getPackage('party-box') ?? null
  }
  return getPackage('party-box') ?? null
}

/** Extracts selected burger flavors from a configured box product and removes that redundant list from `baseDetails`. */
export function extractBoxSelectionDetails(
  product: Product,
  resolved: Extract<ResolvedSelection, { ok: true }>,
): { burgers: BoxBurgerCount[]; remainingBaseDetails: string[]; variantName?: string } {
  const groups = product.modifierGroups ?? []
  const submitted = resolved.selection.modifiers ?? {}
  const burgerDetailsToStrip = new Set<string>()
  const counts = new Map<string, number>()

  for (const group of groups) {
    const ids = submitted[group.id] ?? []
    if (ids.length === 0) continue
    if (!BURGER_ITEM_RE.test(group.name) && !BURGER_ITEM_RE.test(group.id)) continue
    const names = ids
      .map((id) => group.options.find((option) => option.id === id)?.name)
      .filter((name): name is string => Boolean(name))
    if (names.length === 0) continue
    burgerDetailsToStrip.add(`${group.name}: ${names.join(', ')}`)
    for (const name of names) {
      const clean = name.trim()
      counts.set(clean, (counts.get(clean) ?? 0) + 1)
    }
  }

  const variantName = resolved.selection.variantId
    ? product.variants?.find((entry) => entry.id === resolved.selection.variantId)?.name
    : undefined

  return {
    burgers: [...counts.entries()].map(([name, count]) => ({ name, count })),
    remainingBaseDetails: resolved.baseDetails.filter((detail) => !burgerDetailsToStrip.has(detail)),
    variantName,
  }
}

/** Converts catering reservation flavor map `{ farmer: 2, bosski: 2 }` into ordered burger counts. */
export function boxBurgersFromFlavorMap(flavorsMap: Record<string, number> | null | undefined): BoxBurgerCount[] {
  if (!flavorsMap || typeof flavorsMap !== 'object') return []
  return Object.entries(flavorsMap)
    .filter(([, count]) => Number(count) > 0)
    .map(([flavorId, count]) => ({ name: flavorName(flavorId), count: Number(count) }))
}

function cleanSummaryItem(label: string) {
  return label.replace(/\s*\([^)]*\)\s*$/g, '').trim()
}

type BundledPart = {
  label: string
  station: Station
  vat?: VatLetter
  explicitPrice?: number
}

/**
 * Normalizes prices across a bundled set so each distinct VAT letter has a positive fiscal line
 * and the sum of all lines equals `totalPrice` to the grosz, while same-VAT siblings stay 0 zl.
 */
function buildBundledLines({
  parts,
  extraLines = [],
  productId,
  quantity,
  mainName,
  setTitle,
  options,
  baseUnitPrice,
  mainVat,
  setKey,
}: {
  parts: BundledPart[]
  extraLines?: SeparateLine[]
  productId?: string
  quantity: number
  mainName: string
  setTitle: string
  options?: string
  baseUnitPrice: number
  mainVat?: VatLetter
  setKey: string
}): OrderItemDraft[] {
  const safeMainVat = mainVat
  const partVatsSeen = new Set<VatLetter | undefined>(safeMainVat ? [safeMainVat] : [])

  // Decide which bundled parts/zero-priced extras need a carved-out price share because they carry a distinct VAT.
  const carvedPartIndices = new Set<number>()
  parts.forEach((part, idx) => {
    if (idx === 0) return
    const pVat = part.vat ?? safeMainVat
    if (pVat && safeMainVat && pVat !== safeMainVat && (!partVatsSeen.has(pVat) || (part.explicitPrice ?? 0) > 0)) {
      partVatsSeen.add(pVat)
      carvedPartIndices.add(idx)
    }
  })

  const carvedExtraIndices = new Set<number>()
  extraLines.forEach((extra, idx) => {
    if (extra.unitPrice > 0) return
    const eVat = extra.vat ?? safeMainVat
    if (eVat && safeMainVat && eVat !== safeMainVat && !partVatsSeen.has(eVat)) {
      partVatsSeen.add(eVat)
      carvedExtraIndices.add(idx)
    }
  })

  const baseCents = Math.max(0, Math.round(baseUnitPrice * 100))
  const totalCarvedSlots = carvedPartIndices.size + carvedExtraIndices.size
  let remainingBaseCents = baseCents

  const partCents = parts.map((part, idx) => {
    if (!carvedPartIndices.has(idx) || baseCents <= 1) return 0
    const suggested = part.explicitPrice && part.explicitPrice > 0 ? Math.round(part.explicitPrice * 100) : Math.round(DEFAULT_INCLUDED_DRINK_PLN * 100)
    const maxAllowed = Math.max(0, remainingBaseCents - 1)
    const take = Math.min(maxAllowed, Math.max(1, suggested))
    remainingBaseCents -= take
    return take
  })

  const extraCarvedCents = extraLines.map((extra, idx) => {
    if (!carvedExtraIndices.has(idx) || baseCents <= 1 || totalCarvedSlots === 0) return 0
    const suggested = extra.includedPrice && extra.includedPrice > 0 ? Math.round(extra.includedPrice * 100) : Math.round(DEFAULT_INCLUDED_DRINK_PLN * 100)
    const maxAllowed = Math.max(0, remainingBaseCents - 1)
    const take = Math.min(maxAllowed, Math.max(1, suggested))
    remainingBaseCents -= take
    return take
  })

  const leadPart = parts[0]
  const bundledDrafts: OrderItemDraft[] = parts.map((part, index) => {
    const lineVat = part.vat ?? safeMainVat
    if (index === 0) {
      return {
        ...(productId ? { productId } : {}),
        quantity,
        name: mainName,
        ...(options ? { options } : {}),
        unitPrice: remainingBaseCents / 100,
        station: leadPart.station,
        ...(lineVat ? { vat: lineVat } : {}),
        set: setKey,
        setTitle,
        label: leadPart.label,
      }
    }
    const cents = partCents[index]
    return {
      quantity,
      name: cents > 0 ? `${part.label} (zestaw)` : `${part.label} (${setTitle})`,
      unitPrice: cents / 100,
      station: part.station,
      ...(lineVat ? { vat: lineVat } : {}),
      set: setKey,
      label: part.label,
    }
  })

  const extraDrafts: OrderItemDraft[] = extraLines.map((extra, idx) => {
    const carvedCents = extraCarvedCents[idx]
    const finalUnitPrice = extra.unitPrice > 0 ? extra.unitPrice : carvedCents / 100
    const vat = extra.vat ?? safeMainVat
    return {
      quantity,
      name: extra.name,
      unitPrice: finalUnitPrice,
      station: extra.station,
      ...(vat ? { vat } : {}),
      ...setFields({ ...extra, inSet: true }, setKey),
    }
  })

  return [...bundledDrafts, ...extraDrafts]
}

/** Expands a Party Box or Business Box into grouped kitchen/bar sub-items while keeping billing on the lead line. */
export function expandBoxOrderItems({
  pkg,
  burgerCounts = [],
  customComponents,
  productId,
  quantity,
  mainName,
  setTitle,
  options,
  unitPrice,
  station = 'kitchen',
  vat,
  setKey,
}: {
  pkg: CateringPackage
  burgerCounts?: BoxBurgerCount[]
  customComponents?: ProductComponent[]
  productId?: string
  quantity: number
  mainName: string
  setTitle?: string
  options?: string
  unitPrice: number
  station?: Station
  vat?: VatLetter
  setKey: string
}): BoxOrderLine[] {
  const parts: BundledPart[] = []

  let chosenBurgers = 0
  for (const entry of burgerCounts) {
    if (!entry.name.trim() || entry.count <= 0) continue
    chosenBurgers += entry.count
    const label = entry.count === 1 ? entry.name.trim() : `${entry.name.trim()} (${entry.count} szt.)`
    parts.push({ label, station, vat })
  }

  if (customComponents && customComponents.length > 0) {
    for (const comp of customComponents) {
      if (BURGER_ITEM_RE.test(comp.name) && chosenBurgers > 0) continue
      parts.push({
        label: comp.name,
        station: comp.station,
        vat: comp.vat,
        ...(comp.price !== undefined ? { explicitPrice: comp.price } : {}),
      })
    }
  } else {
    const burgerSummaryItem = pkg.items.find((entry) => BURGER_ITEM_RE.test(entry))
    const totalBurgers = pkg.burgers > 0 ? pkg.burgers : 0
    if (chosenBurgers === 0) {
      if (burgerSummaryItem) {
        parts.push({ label: cleanSummaryItem(burgerSummaryItem), station, vat })
      } else if (totalBurgers > 0) {
        parts.push({ label: `${totalBurgers} ${miniBurgerWord(totalBurgers)}`, station, vat })
      }
    } else if (totalBurgers > chosenBurgers) {
      const remaining = totalBurgers - chosenBurgers
      parts.push({ label: `${remaining} ${miniBurgerWord(remaining)} (mix)`, station, vat })
    }

    for (const entry of pkg.items) {
      const clean = entry.trim()
      if (!clean || BURGER_ITEM_RE.test(clean)) continue
      parts.push({ label: clean, station: componentStation(clean, station), vat })
    }
  }

  if (parts.length === 0) {
    parts.push({ label: cleanSummaryItem(mainName), station, vat })
  }

  const groupTitle = displayName((setTitle ?? mainName).trim())
  return buildBundledLines({
    parts,
    productId,
    quantity,
    mainName,
    setTitle: groupTitle,
    options,
    baseUnitPrice: unitPrice,
    mainVat: vat,
    setKey,
  }) as BoxOrderLine[]
}

/**
 * Builds order items for any menu product (configured or plain), splitting Party Box,
 * Business Box, and Workshop-configured set components onto their stations and VAT rates.
 */
export function buildMenuProductOrderItems({
  product,
  resolved,
  note = '',
  quantity,
  startIndex,
}: {
  product: Pick<Product, 'id' | 'name' | 'price' | 'category' | 'variants' | 'modifierGroups' | 'components'> & { station?: Station; vat?: VatLetter | null }
  resolved?: Extract<ResolvedSelection, { ok: true }> | null
  note?: string
  quantity: number
  startIndex: number
}): OrderItemDraft[] {
  const cleanNote = note.trim()
  const mainVat = product.vat ?? undefined
  const vat = mainVat ? { vat: mainVat } : {}
  const station: Station = product.station ?? 'kitchen'
  const components = product.components ?? []

  if (!resolved) {
    const pkg = resolveBoxPackage({ productId: product.id, category: product.category, productName: product.name, price: Number(product.price) })
    if (pkg) {
      return expandBoxOrderItems({
        pkg,
        customComponents: components.length > 0 ? components : undefined,
        productId: product.id,
        quantity,
        mainName: product.name,
        ...(cleanNote ? { options: cleanNote } : {}),
        unitPrice: Number(product.price),
        station,
        ...vat,
        setKey: `z${startIndex}`,
      })
    }

    if (components.length > 0) {
      const setTitle = displayName(product.name)
      return buildBundledLines({
        parts: components.map((comp) => ({
          label: comp.name,
          station: comp.station,
          vat: comp.vat,
          ...(comp.price !== undefined ? { explicitPrice: comp.price } : {}),
        })),
        productId: product.id,
        quantity,
        mainName: product.name,
        setTitle,
        ...(cleanNote ? { options: cleanNote } : {}),
        baseUnitPrice: Number(product.price),
        mainVat,
        setKey: `z${startIndex}`,
      })
    }

    return [{
      productId: product.id,
      quantity,
      name: product.name,
      ...(cleanNote ? { options: cleanNote } : {}),
      unitPrice: Number(product.price),
      station,
      ...vat,
    }]
  }

  const selectionInfo = extractBoxSelectionDetails(product as Product, resolved)
  const pkg = resolveBoxPackage({
    productId: product.id,
    category: product.category,
    productName: product.name,
    variantName: selectionInfo.variantName,
    price: resolved.baseUnitPrice,
  })
  if (pkg) {
    const setKey = `z${startIndex}`
    const options = [...selectionInfo.remainingBaseDetails, cleanNote].filter(Boolean).join(', ')
    const boxLines = expandBoxOrderItems({
      pkg,
      burgerCounts: selectionInfo.burgers,
      customComponents: components.length > 0 ? components : undefined,
      productId: product.id,
      quantity,
      mainName: product.name,
      setTitle: selectionInfo.variantName ? displayName(selectionInfo.variantName) : product.name,
      ...(options ? { options } : {}),
      unitPrice: resolved.baseUnitPrice,
      station,
      ...vat,
      setKey,
    })
    const extraLines: OrderItemDraft[] = resolved.separateLines.map((extra) => ({
      quantity,
      name: extra.name,
      unitPrice: extra.unitPrice,
      station: extra.station,
      ...(extra.vat ?? mainVat ? { vat: extra.vat ?? mainVat } : {}),
      ...setFields(extra, setKey),
    }))
    return [...boxLines, ...extraLines]
  }

  if (components.length > 0) {
    const setKey = `z${startIndex}`
    const options = [...resolved.baseDetails, cleanNote].filter(Boolean).join(', ')
    const setTitle = displayName(selectionInfo.variantName ?? product.name)
    return buildBundledLines({
      parts: components.map((comp) => ({
        label: comp.name,
        station: comp.station,
        vat: comp.vat,
        ...(comp.price !== undefined ? { explicitPrice: comp.price } : {}),
      })),
      extraLines: resolved.separateLines,
      productId: product.id,
      quantity,
      mainName: product.name,
      setTitle,
      ...(options ? { options } : {}),
      baseUnitPrice: resolved.baseUnitPrice,
      mainVat,
      setKey,
    })
  }

  // Regular product with modifier set / drink / sauce: allocate included cross-VAT drinks if any,
  // and always preserve per-option VAT (e.g. VAT A on Pepsi).
  const hasCarvedZeroExtra = resolved.separateLines.some((extra) => extra.unitPrice === 0 && extra.vat && mainVat && extra.vat !== mainVat)
  if (hasCarvedZeroExtra) {
    const setKey = `z${startIndex}`
    const options = [...resolved.baseDetails, cleanNote].filter(Boolean).join(', ')
    return buildBundledLines({
      parts: [{ label: displayName(product.name), station, vat: mainVat }],
      extraLines: resolved.separateLines,
      productId: product.id,
      quantity,
      mainName: product.name,
      setTitle: displayName(product.name),
      ...(options ? { options } : {}),
      baseUnitPrice: resolved.baseUnitPrice,
      mainVat,
      setKey,
    })
  }

  const options = [...resolved.baseDetails, cleanNote].filter(Boolean).join(', ')
  const set = setKeyFor(resolved.separateLines, startIndex)
  return [
    {
      productId: product.id,
      quantity,
      name: product.name,
      ...(options ? { options } : {}),
      unitPrice: resolved.baseUnitPrice,
      station,
      ...vat,
      ...(set ? { set } : {}),
    },
    ...resolved.separateLines.map((extra) => ({
      quantity,
      name: extra.name,
      unitPrice: extra.unitPrice,
      station: extra.station,
      ...(extra.vat ?? mainVat ? { vat: extra.vat ?? mainVat } : {}),
      ...setFields(extra, set),
    })),
  ]
}
