import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES, MANAGER_ROLES } from '@/lib/workshop-auth'
import { invalidatesPublic, PUBLIC_CATERING_TAG } from '@/lib/public-cache'
import { loadCateringPackages } from '@/lib/catering-server'
import { parsePackageAddons, parsePackageBreakdown, type CateringPackageStatus } from '@/lib/catering'
import { parseVat } from '@/lib/vat'

const VALID_STATUSES = new Set<CateringPackageStatus>(['active', 'coming_soon', 'hidden'])

function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48)
}

async function handlePATCH(request: Request) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : ''
  if (!slug) return NextResponse.json({ error: 'Brak identyfikatora zestawu.' }, { status: 400 })

  const isManager = (MANAGER_ROLES as readonly string[]).includes(auth.role)
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }

  if (body?.status !== undefined) {
    const status = typeof body.status === 'string' ? (body.status as CateringPackageStatus) : null
    if (!status || !VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Nieprawidłowy status.' }, { status: 400 })
    }
    updates.status = status
  }

  const managerFields = ['name', 'group', 'audience', 'price', 'burgers', 'items', 'addons', 'vat', 'vatMode', 'itemBreakdown', 'image', 'featured', 'sort']
  const wantsManagerEdit = managerFields.some((k) => body?.[k] !== undefined)
  if (wantsManagerEdit && !isManager) {
    return NextResponse.json({ error: 'Edycja cen i zawartości wymaga uprawnień menedżera.' }, { status: 403 })
  }

  if (wantsManagerEdit) {
    if (body?.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : ''
      if (name.length < 2) return NextResponse.json({ error: 'Podaj nazwę zestawu.' }, { status: 400 })
      updates.name = name
    }
    if (body?.group !== undefined) {
      if (body.group !== 'party' && body.group !== 'business') {
        return NextResponse.json({ error: 'Wybierz grupę: Party Box lub Business Box.' }, { status: 400 })
      }
      updates.group_id = body.group
    }
    if (body?.audience !== undefined) {
      const audience = typeof body.audience === 'string' ? body.audience.trim().slice(0, 80) : ''
      if (audience.length < 2) return NextResponse.json({ error: 'Podaj opis (np. Dla 3-4 osób).' }, { status: 400 })
      updates.audience = audience
    }
    if (body?.price !== undefined) {
      const price = typeof body.price === 'number' ? body.price : Number(body.price)
      if (!Number.isFinite(price) || price < 0 || price > 50000) {
        return NextResponse.json({ error: 'Podaj poprawną cenę.' }, { status: 400 })
      }
      updates.price = Math.round(price * 100) / 100
    }
    if (body?.burgers !== undefined) {
      const burgers = typeof body.burgers === 'number' ? body.burgers : Number(body.burgers)
      if (!Number.isInteger(burgers) || burgers < 1 || burgers > 200) {
        return NextResponse.json({ error: 'Liczba mini burgerów musi być od 1 do 200.' }, { status: 400 })
      }
      updates.burgers = burgers
    }
    if (body?.items !== undefined) {
      if (!Array.isArray(body.items)) return NextResponse.json({ error: 'Nieprawidłowa lista pozycji.' }, { status: 400 })
      const cleaned = body.items.map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
      if (cleaned.length === 0) return NextResponse.json({ error: 'Dodaj przynajmniej jedną pozycję składu.' }, { status: 400 })
      updates.items = cleaned
    }
    if (body?.addons !== undefined) {
      if (body.addons === null) {
        updates.addons = null
      } else {
        const parsedAddons = parsePackageAddons(body.addons)
        if (!parsedAddons) return NextResponse.json({ error: 'Nieprawidłowa lista dodatków.' }, { status: 400 })
        updates.addons = parsedAddons
      }
    }
    if (body?.vat !== undefined) {
      const vat = parseVat(body.vat)
      if (!vat) return NextResponse.json({ error: 'Wybierz stawkę VAT (A, B, C lub D).' }, { status: 400 })
      updates.vat = vat
    }
    if (body?.vatMode !== undefined) {
      if (body.vatMode !== 'single' && body.vatMode !== 'items') {
        return NextResponse.json({ error: 'Nieprawidłowy tryb VAT.' }, { status: 400 })
      }
      updates.vat_mode = body.vatMode
    }
    if (body?.itemBreakdown !== undefined) {
      const parsedBreakdown = parsePackageBreakdown(body.itemBreakdown)
      if ((body.vatMode === 'items' || updates.vat_mode === 'items') && parsedBreakdown.length === 0) {
        return NextResponse.json({ error: 'Dodaj przynajmniej jedną pozycję w rozbiciu VAT.' }, { status: 400 })
      }
      updates.item_breakdown = parsedBreakdown
    }
    if (body?.image !== undefined) {
      const img = typeof body.image === 'string' ? body.image.trim() : ''
      if (img) updates.image = img
    }
    if (body?.featured !== undefined) {
      updates.featured = Boolean(body.featured)
    }
    if (body?.sort !== undefined) {
      const sort = typeof body.sort === 'number' ? body.sort : Number(body.sort)
      if (Number.isInteger(sort)) updates.sort = sort
    }
  }

  if (Object.keys(updates).length <= 1) {
    return NextResponse.json({ error: 'Brak zmian do zapisania.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { error } = await admin.from('catering_packages').update(updates).eq('slug', slug)
  if (error) {
    console.error('[workshop-catering-packages:PATCH]', error)
    return NextResponse.json({ error: 'Nie udało się zapisać zestawu.' }, { status: 500 })
  }

  revalidatePath('/catering')
  revalidatePath('/')
  const list = await loadCateringPackages(admin, true)
  return NextResponse.json({ packages: list })
}

async function handlePOST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : ''
  if (name.length < 2) return NextResponse.json({ error: 'Podaj nazwę zestawu.' }, { status: 400 })

  const group = body?.group === 'business' ? 'business' : body?.group === 'party' ? 'party' : null
  if (!group) return NextResponse.json({ error: 'Wybierz grupę zestawu.' }, { status: 400 })

  const audience = typeof body?.audience === 'string' ? body.audience.trim().slice(0, 80) : ''
  if (audience.length < 2) return NextResponse.json({ error: 'Podaj opis (np. Dla 6-8 osób).' }, { status: 400 })

  const price = typeof body?.price === 'number' ? body.price : Number(body?.price)
  if (!Number.isFinite(price) || price < 0 || price > 50000) return NextResponse.json({ error: 'Podaj poprawną cenę.' }, { status: 400 })

  const burgers = typeof body?.burgers === 'number' ? body.burgers : Number(body?.burgers)
  if (!Number.isInteger(burgers) || burgers < 1 || burgers > 200) {
    return NextResponse.json({ error: 'Podaj liczbę burgerów (1-200).' }, { status: 400 })
  }

  const items = Array.isArray(body?.items) ? body.items.map((x) => String(x).trim()).filter(Boolean).slice(0, 20) : []
  if (items.length === 0) return NextResponse.json({ error: 'Dodaj przynajmniej jedną pozycję składu.' }, { status: 400 })

  const status = typeof body?.status === 'string' && VALID_STATUSES.has(body.status as CateringPackageStatus)
    ? (body.status as CateringPackageStatus)
    : 'active'
  const addons = body?.addons === undefined || body?.addons === null ? null : parsePackageAddons(body.addons) ?? null
  const vat = body?.vat !== undefined ? parseVat(body.vat) ?? 'B' : 'B'
  const vatMode = body?.vatMode === 'items' ? 'items' : 'single'
  const itemBreakdown = body?.itemBreakdown !== undefined ? parsePackageBreakdown(body.itemBreakdown) : []
  if (vatMode === 'items' && itemBreakdown.length === 0) {
    return NextResponse.json({ error: 'Dodaj przynajmniej jedną pozycję w rozbiciu VAT.' }, { status: 400 })
  }

  const baseSlug = slugify(name) || `box-${Date.now()}`
  const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`
  const image = typeof body?.image === 'string' && body.image.trim()
    ? body.image.trim()
    : group === 'party'
      ? '/images/rewards/friends-box.webp'
      : '/images/rewards/chicken-party.webp'

  const admin = createAdminClient()
  const { error } = await admin.from('catering_packages').insert({
    slug,
    group_id: group,
    name,
    audience,
    price: Math.round(price * 100) / 100,
    burgers,
    items,
    addons,
    vat,
    vat_mode: vatMode,
    item_breakdown: itemBreakdown,
    image,
    featured: Boolean(body?.featured),
    status,
    sort: 100,
  })
  if (error) {
    console.error('[workshop-catering-packages:POST]', error)
    return NextResponse.json({ error: 'Nie udało się utworzyć zestawu.' }, { status: 500 })
  }

  revalidatePath('/catering')
  revalidatePath('/')
  const list = await loadCateringPackages(admin, true)
  return NextResponse.json({ packages: list }, { status: 201 })
}

async function handleDELETE(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const slug = new URL(request.url).searchParams.get('slug')?.trim() ?? ''
  if (!slug) return NextResponse.json({ error: 'Brak identyfikatora zestawu.' }, { status: 400 })

  const admin = createAdminClient()
  const { error } = await admin.from('catering_packages').delete().eq('slug', slug)
  if (error) {
    console.error('[workshop-catering-packages:DELETE]', error)
    return NextResponse.json({ error: 'Nie udało się usunąć zestawu.' }, { status: 500 })
  }

  revalidatePath('/catering')
  revalidatePath('/')
  const list = await loadCateringPackages(admin, true)
  return NextResponse.json({ packages: list })
}

export const PATCH = invalidatesPublic([PUBLIC_CATERING_TAG], handlePATCH)
export const POST = invalidatesPublic([PUBLIC_CATERING_TAG], handlePOST)
export const DELETE = invalidatesPublic([PUBLIC_CATERING_TAG], handleDELETE)
