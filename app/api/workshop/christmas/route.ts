import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import type { ChristmasAdminChallenge, ChristmasAdminData, ChristmasAdminSettings, MenuPriceItem, PrizeItem } from '@/lib/christmas-admin'

type Admin = ReturnType<typeof createAdminClient>

const SETTINGS = 'starts_at, ends_at, prizes, runner_up_stars, gift_runner_up_stars, coupon_days, finalized_at'
const CHALLENGES = 'key, title, description, stars, verify, target, threshold, stage, reward_title, reward_items, active, sort'

async function load(admin: Admin): Promise<ChristmasAdminData | null> {
  const [settings, challenges, stats, menu] = await Promise.all([
    admin.from('christmas_settings').select(SETTINGS).eq('id', 1).single(),
    admin.from('christmas_challenges').select(CHALLENGES).order('sort'),
    admin.rpc('christmas_admin_stats'),
    admin.from('menu_products').select('id, name, price').eq('available', true).order('name'),
  ])
  if (settings.error || challenges.error || stats.error || menu.error) return null
  return {
    settings: { ...settings.data, runner_up_stars: Number(settings.data.runner_up_stars), gift_runner_up_stars: Number(settings.data.gift_runner_up_stars), coupon_days: Number(settings.data.coupon_days) } as ChristmasAdminSettings,
    challenges: (challenges.data ?? []).map((c) => ({ ...c, threshold: Number(c.threshold) })) as ChristmasAdminChallenge[],
    stats: stats.data as ChristmasAdminData['stats'],
    menu: (menu.data ?? []).map((item) => ({ id: item.id, name: item.name, price: Number(item.price) })),
  }
}

export async function GET() {
  const [auth, data] = await Promise.all([authorizeRoles(MANAGER_ROLES), load(createAdminClient()).catch(() => null)])
  if ('response' in auth) return auth.response
  if (!data) return NextResponse.json({ error: 'Nie udało się wczytać świątecznego wydarzenia.' }, { status: 503 })
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
}

const int = (value: unknown, min: number, max: number) => {
  const number = Number(value)
  return Number.isInteger(number) && number >= min && number <= max ? number : null
}
const text = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max)

/** Pozycje muszą istnieć w menu – inaczej kupon jest nie do zrealizowania przy kasie. */
function resolveItems(raw: unknown, menu: MenuPriceItem[]): PrizeItem[] | string {
  if (!Array.isArray(raw)) return 'Nieprawidłowa lista pozycji.'
  if (raw.length > 10) return 'Najwyżej 10 pozycji w jednej nagrodzie.'
  const byName = new Map(menu.map((item) => [item.name.toLowerCase(), item]))
  const items: PrizeItem[] = []
  for (const entry of raw as Partial<PrizeItem>[]) {
    const name = text(entry?.name, 80)
    const quantity = int(entry?.quantity, 1, 10)
    if (!name) continue
    if (quantity === null) return `Ilość „${name}” musi być od 1 do 10.`
    const product = byName.get(name.toLowerCase())
    if (!product) return `Nie ma w menu pozycji „${name}”. Wpisz nazwę dokładnie jak w karcie.`
    items.push({ name: product.name, quantity, product_id: product.id, ...(entry?.choice ? { choice: true } : {}) })
  }
  return items
}

export async function PATCH(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = (await request.json().catch(() => null)) as { settings?: Partial<ChristmasAdminSettings>; challenge?: Partial<ChristmasAdminChallenge> } | null
  if (!body || (!body.settings && !body.challenge)) return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400 })

  const admin = createAdminClient()
  const { data: menuRows, error: menuError } = await admin.from('menu_products').select('id, name, price')
  if (menuError) return NextResponse.json({ error: 'Nie udało się wczytać menu.' }, { status: 503 })
  const menu = (menuRows ?? []).map((item) => ({ id: item.id, name: item.name, price: Number(item.price) }))

  if (body.settings) {
    const s = body.settings
    const startsAt = new Date(String(s.starts_at))
    const endsAt = new Date(String(s.ends_at))
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
      return NextResponse.json({ error: 'Koniec wydarzenia musi być po jego starcie.' }, { status: 400 })
    }
    const runnerUp = int(s.runner_up_stars, 0, 2000)
    if (runnerUp === null) return NextResponse.json({ error: 'Stars za miejsca 4–10: 0–2000.' }, { status: 400 })
    const giftRunnerUp = int(s.gift_runner_up_stars, 0, 2000)
    if (giftRunnerUp === null) return NextResponse.json({ error: 'Stars za miejsca 4–10 w grze prezentowej: 0–2000.' }, { status: 400 })
    const couponDays = int(s.coupon_days, 1, 90)
    if (couponDays === null) return NextResponse.json({ error: 'Ważność kuponów: 1–90 dni.' }, { status: 400 })
    if (!Array.isArray(s.prizes) || s.prizes.length !== 3) return NextResponse.json({ error: 'Podaj nagrody dla miejsc 1–3.' }, { status: 400 })
    const prizes = []
    for (const [index, prize] of s.prizes.entries()) {
      const title = text(prize?.title, 80)
      if (!title) return NextResponse.json({ error: `Nagroda za ${index + 1}. miejsce potrzebuje nazwy.` }, { status: 400 })
      const items = resolveItems(prize?.items, menu)
      if (typeof items === 'string') return NextResponse.json({ error: `${index + 1}. miejsce: ${items}` }, { status: 400 })
      if (items.length === 0) return NextResponse.json({ error: `${index + 1}. miejsce: dodaj co najmniej jedną pozycję z menu.` }, { status: 400 })
      prizes.push({ place: index + 1, title, short: text(prize?.short, 40) || title.slice(0, 40), items })
    }
    const { error } = await admin
      .from('christmas_settings')
      .update({ starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), runner_up_stars: runnerUp, gift_runner_up_stars: giftRunnerUp, coupon_days: couponDays, prizes, updated_at: new Date().toISOString() })
      .eq('id', 1)
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać ustawień.' }, { status: 503 })
  }

  if (body.challenge) {
    const c = body.challenge
    const key = text(c.key, 40)
    const title = text(c.title, 60)
    const description = text(c.description, 160)
    const stars = int(c.stars, 0, 2000)
    const target = int(c.target, 1, 400)
    const threshold = Number(c.threshold ?? 0)
    if (!key || !title || !description) return NextResponse.json({ error: 'Zadanie potrzebuje nazwy i opisu.' }, { status: 400 })
    if (stars === null) return NextResponse.json({ error: 'Stars: 0–2000.' }, { status: 400 })
    if (target === null) return NextResponse.json({ error: 'Cel: 1–400.' }, { status: 400 })
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1000) return NextResponse.json({ error: 'Kwota progu: 0–1000 zł.' }, { status: 400 })
    const items = resolveItems(c.reward_items ?? [], menu)
    if (typeof items === 'string') return NextResponse.json({ error: items }, { status: 400 })
    const rewardTitle = text(c.reward_title, 60)
    if (items.length > 0 && !rewardTitle) return NextResponse.json({ error: 'Kupon potrzebuje nazwy, np. „Frytki gratis”.' }, { status: 400 })
    if (items.length === 0 && stars === 0) return NextResponse.json({ error: 'Zadanie musi dawać Stars albo kupon.' }, { status: 400 })
    const { error } = await admin
      .from('christmas_challenges')
      .update({ title, description, stars, target, threshold, active: Boolean(c.active), reward_title: items.length > 0 ? rewardTitle : null, reward_items: items })
      .eq('key', key)
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać zadania.' }, { status: 503 })
  }

  const data = await load(admin)
  if (!data) return NextResponse.json({ error: 'Zapisano, ale nie udało się odświeżyć danych.' }, { status: 503 })
  return NextResponse.json(data)
}
