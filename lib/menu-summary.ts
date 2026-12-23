import type { MenuCategory, Product } from './menu'

const EMOJI_RE = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu

/** Marketing intro/outro sentences stripped on menu list cards so ingredients come first (full copy stays in modal). */
const FLUFF_PATTERNS: RegExp[] = [
  /^(lubisz [^?.!]+[?.!]\s*)/i,
  /^(ten burger jest dla ciebie[!.]?\s*)/i,
  /^(najbardziej klasyczne ujęcie tematu[.!]?\s*)/i,
  /^(klasyczne ujęcie tematu,?\s*(czyli\s*)?)/i,
  /^(smaki,?\s*które kocha każdy polak[!.]?\s*)/i,
  /^(cheeseburger w najlepszym wydaniu,?\s*(prosto i smacznie[.!]?)?\s*)/i,
  /^(kruche z zewnątrz,?\s*miękkie w środku amerykańskie ciacho[.!]?\s*)/i,
  /^(wypiekane na miejscu w yummy[.!]?\s*)/i,
  /^(słodka pychotka\s*)/i,
  /^(intensywnie czekoladowe ciasto[^.!?]*[.!?]\s*)/i,
  /^(dwa burgery [^.!?]+ w zestawie[.!]?\s*)/i,
  /^(dwa [A-ZĄĆĘŁŃÓŚŹŻ ]+ w zestawie[.!]?\s*)/i,
  /^(yummy box to idealny zestaw[^.!?]*[.!?]\s*)/i,
  /^(party box to nasza propozycja[^.!?]*[.!?]\s*)/i,
  /^(big boy to naprawdę zawodnik[^!.]*[!.]\s*)/i,
  /^(big boy i bekon to połączenie[^!.]*[!.]\s*)/i,
  /^(krążki cebulowe wyróżniają tego burgera[.!]?\s*)/i,
  /^(krążki cebulowe to wyróżnik tego burgera,?\s*(do tego\s*)?)/i,
  /^(chicken club salad to połączenie[^.!?]*[.!?]\s*)/i,
  /^(amerykański hit[^.!?]*[.!?]\s*)/i,
  /^(dużo mięsa[.!]?\s*dużo sera[.!]?\s*zero kompromisów[.!]?\s*)/i,
  /^(idealne połączenie\?\s*a jakże[!.]?\s*)/i,
  /^(kremowo,?\s*chrupko[^.!?]*[.!?]\s*)/i,
  /^(sztoser w leśnym wydaniu[.!]?\s*)/i,
  /^(sztoser z charakterem[.!]?\s*)/i,
  /^(ostry charakter,?\s*wyjątkowy smak[.!]?\s*)/i,
  /^(wszystko, czego potrzebujesz[.!]?\s*)/i,
  /^(zero kompromisów[.!]?\s*)/i,
  /^(prosto, smacznie i dokładnie tak, jak lubisz[.!]?\s*)/i,
  /^(lekka, sycąca i pełna smaku propozycja[^.!?]*[.!?]\s*)/i,
  /^(podwójnie i taniej[!.]?\s*)/i,
  /^(mniam[!.]?\s*)/i,
]

const TRAILING_FLUFF_RE =
  /\s*(?:-\s*(?:słodki|wyrazisty|idealnie pasujący)[^.!?]*|,\s*podwójnie i taniej!?|,?\s*mniam!?|(?:[.,]\s*|\s+)(?:Amerykański hit[^.!?]*|Dużo mięsa[^.!?]*|Zero kompromisów[^.!?]*|Idealne połączenie[^.!?]*|Sztoser w leśnym wydaniu[^.!?]*|Sztoser z charakterem[^.!?]*|Ostry charakter[^.!?]*|Wszystko, czego potrzebujesz[^.!?]*|Prosto, smacznie[^.!?]*|Lekka, sycąca[^.!?]*|Garlic & Herb Salad to[^.!?]*|Yummy BOX to[^.!?]*|Ciasteczkowy klasyk[^.!?]*|Słodki, kremowy[^.!?]*|Słodki, ciasteczkowy[^.!?]*|Gęsty, czekoladowo[^.!?]*|Mleczna czekolada[^.!?]*|Kremowa, ciasteczkowa[^.!?]*|Kremowa słodycz[^.!?]*|Idealne na mały głód[^.!?]*))[.!?]*\s*$/i

const SAUCE_PATTERNS: Array<{ re: RegExp; extract: (m: RegExpMatchArray) => string }> = [
  { re: /\bsosy,?\s+([^,.]+(?:\s+i\s+(?!\d|wołow|bekon|ser|sałat|pomidor|pikle|cebul|rukol)[^,.]+)?)/i, extract: (m) => m[1] },
  {
    re: /\bsos(?:em|y)?\s+(?:(?:autorski(?:m)?|nasz(?:ym)?|kremow(?:y|ym)|pikantn(?:y|ym)|wyjątkow(?:y|ym))[,\s]+)*(?!do wyboru\b)((?:(?!\s+(?:i|oraz)\s+(?:\d|wołow|bekon|ser|sałat|pomidor|pikle|cebul|rukol|placek|polędw))[^,.()])+)/i,
    extract: (m) => m[1],
  },
  { re: /\bsos(?:y)?\s+majonezow(?:e|y)\b/i, extract: () => 'majonezowe' },
  { re: /\bmajonez\s+([^,.]+)/i, extract: (m) => `majo ${m[1]}` },
  { re: /\brelish(?:em)?\s+(z\s+[^,.]+|bekonowy)/i, extract: (m) => `relish ${m[1]}` },
  { re: /\bautorski(?:m)?\s+sos(?:em)?\s*([^,.]*)/i, extract: (m) => (m[1]?.trim() ? m[1] : 'autorski Yummy') },
]

const COMPACT_CATEGORY_IDS = new Set(['frytki-dodatki', 'dodatki', 'sosy', 'napoje', 'kawa'])

export function isCompactMenuCategory(categoryId: string | null | undefined) {
  return Boolean(categoryId && COMPACT_CATEGORY_IDS.has(categoryId))
}

function capitalizeFirst(value: string) {
  const clean = value.trim()
  if (!clean) return ''
  return clean.charAt(0).toLocaleUpperCase('pl-PL') + clean.slice(1)
}

function cleanSauceLabel(raw: string) {
  const cleaned = raw
    .replace(/\b(?:nasz|naszym|autorski|autorskim|autorskie|kremowy|pikantny|słodki|wyrazisty|i idealnie pasujący do wołowiny)\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,.\s-]+|[,.\s-]+$/g, '')
    .trim()
  if (!cleaned || cleaned.length > 36) return null
  return capitalizeFirst(cleaned)
}

function isSaucePhrase(part: string) {
  return /\b(?:sos|sosy|majonez|relish|ketchup)\b/i.test(part)
}

function stripMarketingCopy(description: string, productName: string) {
  const nameLower = productName.trim().toLocaleLowerCase('pl-PL')
  const lines = description
    .replace(EMOJI_RE, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false
      const lower = line.toLocaleLowerCase('pl-PL')
      if (lower === nameLower) return false
      if (/^(?:dużo mięsa|amerykański hit|zero kompromisów|idealne połączenie|sztoser w leśnym|sztoser z charakterem|ostry charakter|kremowo, chrupko|ciasteczkowy klasyk)/i.test(lower)) {
        return false
      }
      return true
    })

  let text = lines.join(', ').replace(/\s+/g, ' ').trim()
  // Iteratively strip known conversational openers across sentence boundaries.
  for (let pass = 0; pass < 4; pass++) {
    const before = text
    for (const pattern of FLUFF_PATTERNS) {
      text = text.replace(pattern, '').trim()
    }
    if (text === before) break
  }

  for (let pass = 0; pass < 4; pass++) {
    const next = text.replace(TRAILING_FLUFF_RE, '').trim()
    if (next === text) break
    text = next
  }

  text = text
    .replace(/\b(?:a to wszystko w towarzystwie|w towarzystwie|a do tego|do tego|w środku znajdziesz|w zestawie znajdziesz|w sałatce znajdziesz)\b\s*/gi, ', ')
    .replace(/\b(?:oczywiście|również|mniam)\b[!.,]*/gi, '')
    .replace(/\(\s*\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l)\s*\)/gi, '')
    .replace(/\b(?:ok\.?\s*)?\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l)\b/gi, '')
    .replace(/\s*-\s*(?:słodki|wyrazisty|kremowy)[^,.]*/gi, '')
    .replace(/\s*(?:,\s*|\s+i\s+|\s+oraz\s+)(?:nasz|autorski[a-ząćęłńóśźż]*\s+)?$/i, '')
    .replace(/^[,.;:\s]+|[,.;:\s]+$/g, '')
    .replace(/\s+([.,])/g, '$1')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim()

  return text
}

const TRAILING_SAUCE_RE =
  /(?:,\s*|\s+i\s+|\s+oraz\s+)(?:(?:nasz|autorski|kremowy|pikantny|wyjątkowy)[,\s]+)*sos(?:u|em|y)?\b[^,.!?]*(?:\s+i\s+[^,.!?]{1,24})?[.!?]*$/i

export type MenuCardSummary = {
  /** Concise ingredients / content copy ready for single or 2-line display. */
  ingredientsText: string
  /** Extracted sauce/dip pill label (rendered subtly on burgers/wraps/salads), without the "Sos:" prefix. */
  sauceLabel: string | null
}

/**
 * Formats a menu product into a scannable ingredient line + optional sauce pill,
 * keeping marketing storytelling intact inside the product dialog.
 */
export function summarizeMenuProduct(product: Pick<Product, 'name' | 'description' | 'ingredients' | 'category' | 'variantLabel'>): MenuCardSummary {
  const showSaucePill = !COMPACT_CATEGORY_IDS.has(product.category) && product.category !== 'napoje' && product.category !== 'milkshake' && product.category !== 'desery' && product.category !== 'shake-desery'

  if (product.ingredients && product.ingredients.length > 0) {
    const sauces: string[] = []
    const items: string[] = []
    for (const ing of product.ingredients) {
      if (showSaucePill && isSaucePhrase(ing)) {
        const cleaned = cleanSauceLabel(ing.replace(/^sosy?\s+/i, ''))
        if (cleaned) sauces.push(cleaned)
        else items.push(ing)
      } else {
        items.push(ing)
      }
    }
    const listText = (items.length > 0 ? items : product.ingredients).join(', ')
    return {
      ingredientsText: capitalizeFirst(listText),
      sauceLabel: sauces.length > 0 ? sauces.slice(0, 2).join(' · ') : null,
    }
  }

  const cleaned = stripMarketingCopy(product.description ?? '', product.name)
  let sauceLabel: string | null = null

  if (showSaucePill && cleaned) {
    for (const { re, extract } of SAUCE_PATTERNS) {
      const match = cleaned.match(re)
      if (!match) continue
      const candidate = cleanSauceLabel(extract(match))
      if (candidate) {
        sauceLabel = candidate
        break
      }
    }
  }

  let bodyText = cleaned
  if (sauceLabel) {
    const withoutTrailing = bodyText.replace(TRAILING_SAUCE_RE, '').replace(/[,.\s]+$/g, '').trim()
    if (withoutTrailing.length >= 15 && withoutTrailing !== bodyText) {
      bodyText = withoutTrailing
    }
  }

  const fallbackText = bodyText || (product.description ?? '').replace(EMOJI_RE, '').trim() || product.variantLabel || ''
  return {
    ingredientsText: capitalizeFirst(fallbackText),
    sauceLabel,
  }
}

export type MenuCategorySection = {
  category: MenuCategory
  items: Product[]
}

/**
 * Groups live products under active categories in the exact display order used
 * across homepage, Yummy Club, and the full restaurant menu card.
 */
export function groupMenuByCategory(categories: MenuCategory[], products: Product[]): MenuCategorySection[] {
  const sections: MenuCategorySection[] = []
  for (const category of categories) {
    const items = products.filter((product) => product.category === category.id)
    if (items.length > 0) sections.push({ category, items })
  }
  return sections
}

export type BurgerSubKind = 'classic' | 'junior' | 'vege'

export function isVegeBadge(badge: string | null | undefined): boolean {
  return (badge ?? '').trim().toLocaleLowerCase('pl-PL') === 'vege'
}

export function classifyBurgerFilter(product: Pick<Product, 'name' | 'badge'>): BurgerSubKind {
  if (isVegeBadge(product.badge)) return 'vege'
  if (/\bjunior\b/i.test(product.name)) return 'junior'
  return 'classic'
}

export type BurgerSubSection = {
  id: BurgerSubKind
  label: string
  subtitle?: string
  items: Product[]
}

const BURGER_SECTION_META: Array<Omit<BurgerSubSection, 'items'>> = [
  { id: 'classic', label: 'Wołowe' },
  { id: 'junior', label: 'Juniory', subtitle: 'mniejsze burgery' },
  { id: 'vege', label: 'Vege', subtitle: 'bez mięsa' },
]

export function splitBurgerSections(products: Product[]): BurgerSubSection[] {
  const byKind: Record<BurgerSubKind, Product[]> = {
    classic: [],
    junior: [],
    vege: [],
  }
  for (const product of products) {
    byKind[classifyBurgerFilter(product)].push(product)
  }
  return BURGER_SECTION_META
    .map((meta) => ({ ...meta, items: byKind[meta.id] }))
    .filter((section) => section.items.length > 0)
}
