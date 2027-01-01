'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  CalendarClock,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ImagePlus,
  Mail,
  MapPin,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  SlidersHorizontal,
  Store,
  Trash2,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  addonsForPackage,
  cateringAddons,
  flavors,
  formatPln,
  getPackage,
  normalizeClockInput,
  occasionLabels,
  type CateringAddon,
  type CateringBoxItemBreakdown,
  type CateringPackage,
  type CateringPackageStatus,
  type CateringReservationRow,
  type CateringReservationStatus,
  type CateringVatMode,
} from '@/lib/catering'
import { VAT_LETTERS, VAT_RATES, vatLabel, type VatLetter } from '@/lib/vat'
import { sendJson } from '@/lib/analytics'
import { cn } from '@/lib/utils'
import { mutate as mutateCache } from 'swr'
import { WORKSHOP_CATERING_KEY, WORKSHOP_CATERING_PACKAGES_KEY, WORKSHOP_CATERING_SUMMARY_KEY, useWorkshopCatering, type WorkshopCateringMenuProduct } from './use-workshop-catering'
import { useWarsawDayKey } from '../use-now'
import { MenuImageCropper } from '../menu-editor/menu-image-cropper'
import { ReservationDialog } from '@/components/catering/reservation-dialog'
import { openReservation } from '@/lib/reservation-events'

function formatCateringEventDate(isoDate: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return isoDate
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
  if (Number.isNaN(date.getTime())) return isoDate
  const weekday = new Intl.DateTimeFormat('pl-PL', { weekday: 'short', timeZone: 'UTC' }).format(date).replace(/\.$/, '')
  return `${match[3]}.${match[2]}.${match[1]} (${weekday})`
}

function cateringDateLabel(isoDate: string, todayKey: string): { label: string; isToday: boolean } {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  const todayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey.trim())
  if (dateMatch && todayMatch) {
    const targetMs = Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]), 12)
    const todayMs = Date.UTC(Number(todayMatch[1]), Number(todayMatch[2]) - 1, Number(todayMatch[3]), 12)
    const diffDays = Math.round((targetMs - todayMs) / 86_400_000)
    if (diffDays === 0) return { label: 'Dzisiaj', isToday: true }
    if (diffDays === 1) return { label: 'Jutro', isToday: false }
    if (diffDays === 2) return { label: 'Pojutrze', isToday: false }
  }
  return { label: formatCateringEventDate(isoDate), isToday: false }
}

const flavorName = (id: string) => flavors.find((f) => f.id === id)?.name ?? id
const addonName = (id: string, pkg?: CateringPackage | null) =>
  pkg?.addons?.find((a) => a.id === id)?.name ?? cateringAddons.find((a) => a.id === id)?.name ?? id

const STATUS_META: Record<CateringReservationStatus, { label: string; badge: string }> = {
  new: { label: 'Nowa', badge: 'bg-red-600 text-white border-red-600' },
  confirmed: { label: 'Potwierdzona', badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  completed: { label: 'Zrealizowana', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'Anulowana', badge: 'bg-zinc-100 text-zinc-500 border-zinc-200' },
}

const PKG_STATUS_OPTIONS: Array<{ id: CateringPackageStatus; label: string; activeClass: string }> = [
  { id: 'active', label: 'Dostępny', activeClass: 'bg-emerald-600 text-white shadow-sm' },
  { id: 'coming_soon', label: 'Wkrótce', activeClass: 'bg-amber-500 text-white shadow-sm' },
  { id: 'hidden', label: 'Wyłączony', activeClass: 'bg-zinc-700 text-white shadow-sm' },
]

type Tab = 'orders' | 'packages'

type ReservationDraft = {
  id: number
  reference: string
  package_name: string
  quantity: number
  delivery_fee: string
  distance_km: number | null
  suggested_delivery_fee: number | null
  event_date: string
  time_slot: string
  fulfillment: 'pickup' | 'delivery'
  address: string
  customer_name: string
  phone: string
  notes: string
  status: CateringReservationStatus
}

type PackageAddonDraft = {
  id: string
  name: string
  description: string
  price: string
  image: string
  menuProductId?: string
  vat: VatLetter
}

type PackageBreakdownDraft = {
  name: string
  price: string
  vat: VatLetter
  menuProductId?: string
}

type PackageDraft = {
  mode: 'create' | 'edit'
  slug?: string
  group: 'party' | 'business'
  name: string
  audience: string
  price: string
  burgers: string
  itemsText: string
  image: string
  featured: boolean
  status: CateringPackageStatus
  vat: VatLetter
  vatMode: CateringVatMode
  itemBreakdown: PackageBreakdownDraft[]
  addons: PackageAddonDraft[]
}

const toAddonDrafts = (list: CateringAddon[]): PackageAddonDraft[] =>
  list.map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    price: String(a.price),
    image: a.image,
    vat: a.vat ?? 'B',
    ...(a.menuProductId ? { menuProductId: a.menuProductId } : {}),
  }))

function slugifyId(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40)
}

function defaultPackageImage(group: 'party' | 'business') {
  return group === 'party' ? '/images/rewards/friends-box.webp' : '/images/rewards/chicken-party.webp'
}

function emptyPackageDraft(): PackageDraft {
  return {
    mode: 'create',
    group: 'party',
    name: '',
    audience: 'Dla 4-6 osób',
    price: '180',
    burgers: '6',
    itemsText: '6 mini burgerów\n6 polędwiczek\n500 g frytek',
    image: defaultPackageImage('party'),
    featured: false,
    status: 'active',
    vat: 'B',
    vatMode: 'single',
    itemBreakdown: [
      { name: 'Mini burgery i przekąski', price: '180', vat: 'B' },
    ],
    addons: toAddonDrafts(cateringAddons),
  }
}

function draftFromPackage(pkg: CateringPackage): PackageDraft {
  const breakdown: PackageBreakdownDraft[] =
    pkg.itemBreakdown && pkg.itemBreakdown.length > 0
      ? pkg.itemBreakdown.map((b) => ({
          name: b.name,
          price: String(b.price),
          vat: b.vat,
          ...(b.menuProductId ? { menuProductId: b.menuProductId } : {}),
        }))
      : [{ name: pkg.name, price: String(pkg.price), vat: pkg.vat ?? 'B' }]
  return {
    mode: 'edit',
    slug: pkg.slug,
    group: pkg.group,
    name: pkg.name,
    audience: pkg.audience,
    price: String(pkg.price),
    burgers: String(pkg.burgers),
    itemsText: pkg.items.join('\n'),
    image: pkg.image || defaultPackageImage(pkg.group),
    featured: Boolean(pkg.featured),
    status: pkg.status ?? 'active',
    vat: pkg.vat ?? 'B',
    vatMode: pkg.vatMode ?? 'single',
    itemBreakdown: breakdown,
    addons: toAddonDrafts(addonsForPackage(pkg)),
  }
}

export function WorkshopCatering({
  barMode = false,
  onSentToBoard,
}: {
  barMode?: boolean
  onSentToBoard?: (order: { id: string; number: number }) => void
} = {}) {
  const { rows, packages, menuProducts, canEditPackages, newCount, error, isLoading, mutate } = useWorkshopCatering(true)
  const todayKey = useWarsawDayKey()
  const [tab, setTab] = useState<Tab>('orders')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'all' | 'delivery' | 'pickup'>('all')
  const [sortBy, setSortBy] = useState<'time' | 'distance'>('time')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [editingReservation, setEditingReservation] = useState<ReservationDraft | null>(null)
  const [editingPackage, setEditingPackage] = useState<PackageDraft | null>(null)
  const [deliveryDrafts, setDeliveryDrafts] = useState<Record<number, string>>({})
  const [pickerValue, setPickerValue] = useState('')
  const [breakdownPickerValue, setBreakdownPickerValue] = useState('')
  const [cropBoxImageSrc, setCropBoxImageSrc] = useState<string | null>(null)
  const boxImageInputRef = useRef<HTMLInputElement | null>(null)
  const [saving, setSaving] = useState(false)

  function closeBoxCrop() {
    if (cropBoxImageSrc) URL.revokeObjectURL(cropBoxImageSrc)
    setCropBoxImageSrc(null)
  }

  function closePackageModal() {
    closeBoxCrop()
    setEditingPackage(null)
  }

  function pickBoxImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Wybierz plik graficzny.')
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      toast.error('Zdjęcie jest za duże (maks. 25 MB).')
      return
    }
    if (cropBoxImageSrc) URL.revokeObjectURL(cropBoxImageSrc)
    setCropBoxImageSrc(URL.createObjectURL(file))
  }

  async function uploadBoxImage(blob: Blob) {
    const form = new FormData()
    form.append('file', blob, 'catering-box.webp')
    form.append('folder', 'catering')
    const response = await fetch('/api/workshop/menu/image', { method: 'POST', body: form })
    const result = (await response.json().catch(() => ({}))) as { url?: string; error?: string }
    if (!response.ok || !result.url) throw new Error(result.error ?? 'Nie udało się wgrać zdjęcia.')
    setEditingPackage((prev) => (prev ? { ...prev, image: result.url! } : prev))
    closeBoxCrop()
    toast.success(`Zdjęcie boxa wgrane (${Math.round(blob.size / 1024)} KB, WebP)`)
  }

  async function updateStatus(id: number, status: CateringReservationStatus) {
    setBusyKey(`res-${id}`)
    try {
      await sendJson(WORKSHOP_CATERING_KEY, 'PATCH', { id, status })
      toast.success(`Zmieniono status na: ${STATUS_META[status].label}`)
      await mutate()
      void mutateCache(WORKSHOP_CATERING_SUMMARY_KEY)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusyKey(null)
    }
  }

  async function saveQuickDeliveryFee(r: CateringReservationRow) {
    const raw = deliveryDrafts[r.id] ?? String(r.delivery_fee ?? 0)
    const fee = Number(raw.replace(',', '.'))
    if (!Number.isFinite(fee) || fee < 0 || fee > 5000) {
      toast.error('Podaj poprawną cenę dostawy.')
      return
    }
    setBusyKey(`res-${r.id}`)
    try {
      await sendJson(WORKSHOP_CATERING_KEY, 'PATCH', { id: r.id, delivery_fee: fee })
      toast.success(`Zapisano koszt dostawy: ${formatPln(fee)}`)
      setDeliveryDrafts((prev) => {
        const copy = { ...prev }
        delete copy[r.id]
        return copy
      })
      await mutate()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusyKey(null)
    }
  }

  async function sendToBoard(r: CateringReservationRow) {
    const rawFee = deliveryDrafts[r.id]
    const parsedFee = rawFee !== undefined ? Number(rawFee.replace(',', '.')) : undefined
    if (rawFee !== undefined && (!Number.isFinite(parsedFee) || (parsedFee ?? 0) < 0)) {
      toast.error('Podaj poprawną cenę dostawy przed wysłaniem.')
      return
    }
    setBusyKey(`res-${r.id}`)
    try {
      const res = (await sendJson('/api/workshop/catering/send-to-board', 'POST', {
        id: r.id,
        ...(r.fulfillment === 'delivery' && parsedFee !== undefined ? { deliveryFee: parsedFee } : {}),
      })) as {
        ok: boolean
        order: { id: string; number: number; status: string }
      }
      toast.success(`Katering ${r.reference} wrzucony na bar i kuchnię jako ${formatOrderNumber(res.order.number)}`)
      await mutate()
      void mutateCache(WORKSHOP_CATERING_SUMMARY_KEY)
      onSentToBoard?.(res.order)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusyKey(null)
    }
  }

  async function saveReservationEdit(event: React.FormEvent) {
    event.preventDefault()
    if (!editingReservation) return
    const deliveryFee = editingReservation.fulfillment === 'delivery'
      ? Number(editingReservation.delivery_fee.replace(',', '.'))
      : 0
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0 || deliveryFee > 5000) {
      toast.error('Podaj poprawną cenę dostawy.')
      return
    }
    setSaving(true)
    try {
      await sendJson(WORKSHOP_CATERING_KEY, 'PATCH', {
        id: editingReservation.id,
        status: editingReservation.status,
        event_date: editingReservation.event_date,
        time_slot: editingReservation.time_slot,
        fulfillment: editingReservation.fulfillment,
        delivery_fee: deliveryFee,
        address: editingReservation.fulfillment === 'delivery' ? editingReservation.address : '',
        quantity: editingReservation.quantity,
        customer_name: editingReservation.customer_name,
        phone: editingReservation.phone,
        notes: editingReservation.notes,
      })
      toast.success(`Zapisano zmiany dla ${editingReservation.reference}`)
      setEditingReservation(null)
      await mutate()
      void mutateCache(WORKSHOP_CATERING_SUMMARY_KEY)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function setPackageStatus(pkg: CateringPackage, status: CateringPackageStatus) {
    setBusyKey(`pkg-${pkg.slug}`)
    try {
      await sendJson(WORKSHOP_CATERING_PACKAGES_KEY, 'PATCH', { slug: pkg.slug, status })
      const label = PKG_STATUS_OPTIONS.find((o) => o.id === status)?.label ?? status
      toast.success(`${pkg.name}: ${label}`)
      await mutate()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusyKey(null)
    }
  }

  async function savePackageEdit(event: React.FormEvent) {
    event.preventDefault()
    if (!editingPackage) return
    const items = editingPackage.itemsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const price = Number(editingPackage.price.replace(',', '.'))
    const burgers = Number(editingPackage.burgers)
    const parsedAddons: CateringAddon[] = editingPackage.addons.flatMap((a, idx) => {
      const name = a.name.trim()
      const addonPrice = Number(a.price.replace(',', '.'))
      if (!name || !Number.isFinite(addonPrice) || addonPrice < 0) return []
      return [{
        id: a.id.trim() || slugifyId(name) || `addon-${idx + 1}`,
        name,
        description: a.description.trim(),
        price: Math.round(addonPrice * 100) / 100,
        image: a.image || '/images/rewards/friends-box.webp',
        vat: a.vat,
        ...(a.menuProductId ? { menuProductId: a.menuProductId } : {}),
      }]
    })

    const parsedBreakdown: CateringBoxItemBreakdown[] = editingPackage.itemBreakdown.flatMap((b) => {
      const name = b.name.trim()
      const itemPrice = Number(b.price.replace(',', '.'))
      if (!name || !Number.isFinite(itemPrice) || itemPrice < 0) return []
      return [{
        name,
        price: Math.round(itemPrice * 100) / 100,
        vat: b.vat,
        ...(b.menuProductId ? { menuProductId: b.menuProductId } : {}),
      }]
    })

    setSaving(true)
    try {
      const payload = {
        ...(editingPackage.mode === 'edit' ? { slug: editingPackage.slug } : {}),
        group: editingPackage.group,
        name: editingPackage.name.trim(),
        audience: editingPackage.audience.trim(),
        price,
        burgers,
        items,
        addons: parsedAddons,
        vat: editingPackage.vat,
        vatMode: editingPackage.vatMode,
        itemBreakdown: parsedBreakdown,
        image: editingPackage.image || defaultPackageImage(editingPackage.group),
        featured: editingPackage.featured,
        status: editingPackage.status,
      }
      await sendJson(WORKSHOP_CATERING_PACKAGES_KEY, editingPackage.mode === 'create' ? 'POST' : 'PATCH', payload)
      toast.success(editingPackage.mode === 'create' ? 'Dodano nowy zestaw cateringowy' : `Zapisano: ${editingPackage.name}`)
      closePackageModal()
      await mutate()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  function addAddonFromPicker(value: string) {
    if (!editingPackage || !value) return
    const usedIds = new Set(editingPackage.addons.map((a) => a.id))
    let nextAddon: PackageAddonDraft | null = null
    if (value.startsWith('preset:')) {
      const preset = cateringAddons.find((a) => a.id === value.slice(7))
      if (preset) {
        const [draft] = toAddonDrafts([preset])
        nextAddon = draft
      }
    } else if (value.startsWith('menu:')) {
      const prod: WorkshopCateringMenuProduct | undefined = menuProducts.find((p) => p.id === value.slice(5))
      if (prod) {
        const baseId = slugifyId(prod.name) || 'dodatek'
        let id = baseId
        let n = 2
        while (usedIds.has(id)) id = `${baseId}-${n++}`
        nextAddon = {
          id,
          name: prod.name,
          description: 'Dodatkowa porcja z menu',
          price: String(prod.price),
          image: prod.image,
          vat: prod.vat,
          menuProductId: prod.id,
        }
      }
    }
    if (!nextAddon) return
    setEditingPackage({ ...editingPackage, addons: [...editingPackage.addons, nextAddon] })
    setPickerValue('')
  }

  function addCustomAddon() {
    if (!editingPackage) return
    const next: PackageAddonDraft = {
      id: `custom-${Date.now().toString(36)}`,
      name: '',
      description: '',
      price: '10',
      image: '/images/rewards/friends-box.webp',
      vat: 'B',
    }
    setEditingPackage({ ...editingPackage, addons: [...editingPackage.addons, next] })
  }

  function addBreakdownFromMenu(productId: string) {
    if (!editingPackage || !productId) return
    const prod = menuProducts.find((p) => p.id === productId)
    if (!prod) return
    setEditingPackage({
      ...editingPackage,
      itemBreakdown: [
        ...editingPackage.itemBreakdown,
        { name: prod.name, price: String(prod.price), vat: prod.vat, menuProductId: prod.id },
      ],
    })
    setBreakdownPickerValue('')
  }

  async function deleteCustomPackage(pkg: PackageDraft) {
    if (!pkg.slug) return
    if (!window.confirm(`Usunąć zestaw „${pkg.name}”? Zamiast usuwać możesz go też ustawić jako Wyłączony.`)) return
    setSaving(true)
    try {
      const response = await fetch(`${WORKSHOP_CATERING_PACKAGES_KEY}?slug=${encodeURIComponent(pkg.slug)}`, { method: 'DELETE' })
      const body = (await response.json().catch(() => null)) as { error?: string } | null
      if (!response.ok) throw new Error(body?.error ?? 'Nie udało się usunąć zestawu.')
      toast.success(`Usunięto zestaw: ${pkg.name}`)
      setEditingPackage(null)
      await mutate()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const activeRows = rows.filter((r) => r.status === 'new' || r.status === 'confirmed')
  const activeSum = activeRows.reduce((sum, r) => sum + Number(r.total_price ?? 0), 0)
  const openCount = activeRows.length
  const deliveryCount = activeRows.filter((r) => r.fulfillment === 'delivery').length
  const pickupCount = activeRows.filter((r) => r.fulfillment === 'pickup').length
  const activeFulfillment =
    fulfillmentFilter === 'delivery' && deliveryCount > 0
      ? 'delivery'
      : fulfillmentFilter === 'pickup' && pickupCount > 0
      ? 'pickup'
      : 'all'
  const sortReservations = (list: CateringReservationRow[]) =>
    [...list].sort((a, b) => {
      if (sortBy === 'distance') {
        const da = a.fulfillment === 'delivery' && a.distance_km != null ? a.distance_km : Number.POSITIVE_INFINITY
        const db = b.fulfillment === 'delivery' && b.distance_km != null ? b.distance_km : Number.POSITIVE_INFINITY
        if (da !== db) return da - db
      }
      const ta = `${a.event_date} ${a.time_slot}`
      const tb = `${b.event_date} ${b.time_slot}`
      return ta.localeCompare(tb)
    })
  const visibleActiveRows = activeFulfillment === 'all' ? activeRows : activeRows.filter((r) => r.fulfillment === activeFulfillment)
  const newRows = sortReservations(visibleActiveRows.filter((r) => r.status === 'new'))
  const confirmedRows = sortReservations(visibleActiveRows.filter((r) => r.status === 'confirmed'))
  const archivedRows = sortReservations(rows.filter((r) => r.status === 'completed' || r.status === 'cancelled'))
  const hasDistanceSort = activeRows.some((r) => r.fulfillment === 'delivery' && r.distance_km != null)
  const hasFulfillmentToggle = deliveryCount > 0 && pickupCount > 0

  function renderReservationCard(r: CateringReservationRow) {
    const meta = STATUS_META[r.status] ?? STATUS_META.new
    const flavorList = Object.entries(r.flavors ?? {}).filter(([, count]) => count > 0)
    const addonList = Object.entries(r.addons ?? {}).filter(([, count]) => count > 0)
    const busy = busyKey === `res-${r.id}`
    const linkedActive = r.linked_order && r.linked_order.status !== 'cancelled' ? r.linked_order : null
    const isNew = r.status === 'new'
    return (
      <article
        key={r.id}
        className={cn(
          'flex flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]',
          isNew ? 'border-red-300 ring-1 ring-red-200' : 'border-zinc-200/80',
          r.fulfillment === 'delivery' ? 'type-delivery' : 'type-pickup',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="type-band inline-flex items-center gap-1.5 rounded-br-xl px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider">
            {r.fulfillment === 'delivery' ? (
              <>
                <Truck className="size-3.5" aria-hidden="true" />
                Dostawa{r.distance_km != null ? ` · ${r.distance_km.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km` : ''}
              </>
            ) : (
              <>
                <Store className="size-3.5" aria-hidden="true" />
                Na wynos
              </>
            )}
          </span>
          <span className="px-4 pt-2 text-right text-[11px] text-zinc-400">
            Wysłano: {new Date(r.created_at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}
          </span>
        </div>

        <div className="flex flex-1 flex-col p-4 pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-primary">{r.reference}</span>
          <span className={cn('rounded-full border px-2.5 py-0.5 text-[11px] font-bold', meta.badge)}>{meta.label}</span>
          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-600">
            {occasionLabels[r.occasion] ?? r.occasion}
          </span>
          {linkedActive && (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-900">
              <ChefHat className="size-3" aria-hidden="true" />
              Na barze {formatOrderNumber(linkedActive.number)}
            </span>
          )}
          {r.fulfillment === 'delivery' && r.distance_km != null && r.suggested_delivery_fee === null && Number(r.delivery_fee ?? 0) === 0 && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">Poza strefą</span>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {(() => {
              const dateInfo = cateringDateLabel(r.event_date, todayKey)
              const highlightToday = dateInfo.isToday && r.status !== 'cancelled' && r.status !== 'completed'
              return (
                <div
                  title={formatCateringEventDate(r.event_date)}
                  className={cn(
                    'mb-1.5 inline-flex flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[14px] font-extrabold tracking-tight sm:text-[15px]',
                    highlightToday
                      ? 'bg-[#1f1c19] text-white'
                      : 'bg-zinc-100 text-zinc-900',
                  )}
                >
                  <CalendarClock className={cn('size-4 shrink-0', highlightToday ? 'text-white/80' : 'text-primary')} aria-hidden="true" />
                  <span className="tabular-nums">{dateInfo.label}</span>
                  <span className="opacity-40">·</span>
                  <span className={cn('tabular-nums', highlightToday ? 'text-white' : 'text-primary')}>{r.time_slot}</span>
                </div>
              )
            })()}
            <h3 className="text-base font-extrabold leading-snug text-zinc-900">
              {r.package_name} <span className="text-primary">× {r.quantity}</span>
            </h3>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-lg font-black tabular-nums leading-none text-primary">{formatPln(r.total_price)}</p>
            {r.fulfillment === 'delivery' && (
              <p className="mt-1 text-[11px] font-semibold text-zinc-500">
                {Number(r.delivery_fee ?? 0) > 0 ? `w tym dostawa ${formatPln(Number(r.delivery_fee ?? 0))}` : 'dostawa do ustalenia'}
              </p>
            )}
          </div>
        </div>

        <div className="mt-3 divide-y divide-zinc-200/70 rounded-xl border border-zinc-200/70 bg-zinc-50/70 text-xs">
          <div className="flex items-center gap-2 px-3 py-2">
            <User className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
            <span className="font-bold text-zinc-900">{r.customer_name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2">
            <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
              <Phone className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">{r.phone}</span>
            </a>
            {r.email && (
              <a href={`mailto:${r.email}`} className="inline-flex min-w-0 items-center gap-1.5 text-zinc-600 hover:text-zinc-900 hover:underline">
                <Mail className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                <span className="truncate">{r.email}</span>
              </a>
            )}
          </div>
          {r.fulfillment === 'delivery' && r.address && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="inline-flex min-w-0 flex-1 items-start gap-1.5 text-zinc-700">
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="font-medium leading-snug">{r.address}</span>
              </span>
              {r.distance_km != null && (
                <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-zinc-800 ring-1 ring-zinc-200">
                  {r.distance_km.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km
                </span>
              )}
            </div>
          )}
        </div>

        {flavorList.length > 0 && (
          <div className="mt-3">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Mini burgery</p>
            <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-100 bg-white px-3 py-1">
              {flavorList.map(([id, count]) => (
                <li key={id} className="flex items-baseline gap-2 py-1.5 text-[13px] font-semibold text-zinc-900">
                  <span className="tabular-nums text-primary">{count}×</span>
                  <span className="min-w-0 flex-1">{flavorName(id)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {addonList.length > 0 && (
          <div className="mt-2.5">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Dodatki</p>
            <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-100 bg-white px-3 py-1">
              {addonList.map(([id, count]) => (
                <li key={id} className="flex items-baseline gap-2 py-1.5 text-[13px] font-semibold text-zinc-900">
                  <span className="tabular-nums text-primary">{count}×</span>
                  <span className="min-w-0 flex-1">{addonName(id, getPackage(r.package_slug, packages))}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {r.notes && (
          <p className="mt-1.5 rounded-lg bg-amber-50/70 px-2.5 py-1.5 text-xs text-zinc-700">
            „{r.notes}”
          </p>
        )}

        <div className="mt-auto flex flex-wrap gap-2 border-t border-zinc-100 pt-3">
          {r.status === 'confirmed' && !linkedActive && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void sendToBoard(r)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
            >
              <ChefHat className="size-3.5" aria-hidden="true" />
              Wrzuć na bar i kuchnię
            </button>
          )}
          {r.status !== 'confirmed' && r.status !== 'completed' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateStatus(r.id, 'confirmed')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              Potwierdź
            </button>
          )}
          {r.status !== 'completed' && r.status !== 'cancelled' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateStatus(r.id, 'completed')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Zrealizowano
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setEditingReservation({
                id: r.id,
                reference: r.reference,
                package_name: r.package_name,
                quantity: r.quantity,
                delivery_fee: String(r.delivery_fee ?? 0),
                distance_km: r.distance_km ?? null,
                suggested_delivery_fee: r.suggested_delivery_fee ?? null,
                event_date: r.event_date,
                time_slot: r.time_slot,
                fulfillment: r.fulfillment,
                address: r.address ?? '',
                customer_name: r.customer_name,
                phone: r.phone,
                notes: r.notes ?? '',
                status: r.status,
              })
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            Edytuj
          </button>
          {r.status !== 'cancelled' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateStatus(r.id, 'cancelled')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
            >
              <XCircle className="size-3.5" aria-hidden="true" />
              Anuluj
            </button>
          )}
        </div>
        </div>
      </article>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {barMode && (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Store className="size-[17px] text-primary" aria-hidden="true" />
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8b827a]">Stanowisko baru</p>
          </div>
          <h1 className="mt-1 text-[21px] font-extrabold tracking-tight sm:text-[24px]">Katering</h1>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors',
              tab === 'orders' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600 hover:text-zinc-900',
            )}
          >
            <PackageCheck className="size-3.5 text-primary" aria-hidden="true" />
            <span>Zamówienia i rezerwacje</span>
            {newCount > 0 && (
              <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{newCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('packages')}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors',
              tab === 'packages' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600 hover:text-zinc-900',
            )}
          >
            <SlidersHorizontal className="size-3.5 text-primary" aria-hidden="true" />
            <span>Oferta i dostępność ({packages.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'orders' && (
            <button
              type="button"
              onClick={() => openReservation()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-white hover:bg-primary/90"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Dodaj katering
            </button>
          )}
          {tab === 'packages' && canEditPackages && (
            <button
              type="button"
              onClick={() => {
                setPickerValue('')
                setEditingPackage(emptyPackageDraft())
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-white hover:bg-primary/90"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Dodaj zestaw
            </button>
          )}
        </div>
      </div>

      {tab === 'orders' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-zinc-500">
              {openCount === 0
                ? 'Brak aktywnych rezerwacji'
                : (
                  <>
                    <span className="font-bold text-zinc-900">{openCount}</span>
                    {openCount === 1 ? ' aktywna rezerwacja' : openCount % 10 >= 2 && openCount % 10 <= 4 && (openCount % 100 < 12 || openCount % 100 > 14) ? ' aktywne rezerwacje' : ' aktywnych rezerwacji'}
                    <span className="mx-1.5 text-zinc-300">·</span>
                    <span>razem </span>
                    <span className="font-extrabold tabular-nums text-zinc-900">{formatPln(activeSum)}</span>
                  </>
                )}
            </p>
            {(hasFulfillmentToggle || hasDistanceSort) && (
              <div className="flex flex-wrap items-center gap-2">
                {hasFulfillmentToggle && (
                  <div role="radiogroup" aria-label="Typ odbioru" className="inline-flex rounded-full border border-zinc-200 bg-white p-0.5">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={activeFulfillment === 'delivery'}
                      onClick={() => setFulfillmentFilter((prev) => (prev === 'delivery' ? 'all' : 'delivery'))}
                      className={cn(
                        'type-delivery inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition-colors',
                        activeFulfillment === 'delivery' ? 'type-badge' : 'text-[#475569] hover:bg-[#eef1f5]',
                      )}
                    >
                      <Truck className="size-3" aria-hidden="true" />
                      Dostawa ({deliveryCount})
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={activeFulfillment === 'pickup'}
                      onClick={() => setFulfillmentFilter((prev) => (prev === 'pickup' ? 'all' : 'pickup'))}
                      className={cn(
                        'type-pickup inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition-colors',
                        activeFulfillment === 'pickup' ? 'type-badge' : 'text-[#6d28d9] hover:bg-[#f3eefe]',
                      )}
                    >
                      <Store className="size-3" aria-hidden="true" />
                      Odbiór ({pickupCount})
                    </button>
                  </div>
                )}
                {hasDistanceSort && (
                  <div role="radiogroup" aria-label="Sortowanie rezerwacji" className="inline-flex rounded-full border border-zinc-200 bg-white p-0.5">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={sortBy === 'time'}
                      onClick={() => setSortBy('time')}
                      className={cn('h-7 rounded-full px-2.5 text-[11px] font-bold transition-colors', sortBy === 'time' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900')}
                    >
                      Czas
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={sortBy === 'distance'}
                      onClick={() => setSortBy('distance')}
                      className={cn('h-7 rounded-full px-2.5 text-[11px] font-bold transition-colors', sortBy === 'distance' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900')}
                    >
                      Odległość
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {isLoading && <p className="py-8 text-center text-sm text-zinc-500">Wczytywanie rezerwacji cateringu...</p>}
          {error && <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{(error as Error).message}</p>}

          {!isLoading && !error && activeRows.length === 0 && archivedRows.length === 0 && (
            <div className="rounded-2xl border border-dashed border-zinc-200 bg-white/70 p-8 text-center text-sm text-zinc-500">
              Brak rezerwacji cateringu. Nowe zgłoszenia ze strony /catering wpadną tutaj automatycznie.
            </div>
          )}

          {newRows.length > 0 && (
            <section aria-label="Nowe rezerwacje" className="space-y-2.5">
              <div className="flex items-center gap-2 px-0.5">
                <span className="size-2 rounded-full bg-red-600" aria-hidden="true" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-red-700">Nowe ({newRows.length})</h3>
                <span className="h-px flex-1 bg-red-200/80" aria-hidden="true" />
              </div>
              <div className="grid gap-3 xl:grid-cols-2">
                {newRows.map(renderReservationCard)}
              </div>
            </section>
          )}

          {confirmedRows.length > 0 && (
            <section aria-label="Potwierdzone rezerwacje" className="space-y-2.5">
              {newRows.length > 0 && (
                <div className="flex items-center gap-2 px-0.5 pt-1">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">Potwierdzone ({confirmedRows.length})</h3>
                  <span className="h-px flex-1 bg-zinc-200" aria-hidden="true" />
                </div>
              )}
              <div className="grid gap-3 xl:grid-cols-2">
                {confirmedRows.map(renderReservationCard)}
              </div>
            </section>
          )}

          {archivedRows.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-zinc-50/70">
              <button
                type="button"
                aria-expanded={archiveOpen}
                onClick={() => setArchiveOpen((prev) => !prev)}
                className="flex w-full items-center justify-between px-3.5 py-3 text-xs font-bold text-zinc-600 transition-colors hover:bg-zinc-100/70"
              >
                <span>Zrealizowane i anulowane ({archivedRows.length})</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400">
                  {archiveOpen ? 'Ukryj' : 'Pokaż'}
                  <ChevronDown className={cn('size-4 transition-transform duration-200 ease-out motion-reduce:transition-none', archiveOpen && 'rotate-180')} aria-hidden="true" />
                </span>
              </button>
              <div
                aria-hidden={!archiveOpen}
                className={cn(
                  'grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none',
                  archiveOpen ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0',
                )}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="grid gap-3 border-t border-zinc-200/70 p-3 xl:grid-cols-2">
                    {archivedRows.map(renderReservationCard)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white px-4 py-3 text-xs text-zinc-600">
            Zmieniaj status poszczególnych boxów: <strong className="text-emerald-700">Dostępny</strong> (klient może zamówić),{' '}
            <strong className="text-amber-700">Wkrótce</strong> (widoczny na stronie z napisem „Wkrótce dostępne”, zablokowany do zakupu) lub{' '}
            <strong className="text-zinc-800">Wyłączony</strong> (ukryty na stronie).
          </div>

          {(['party', 'business'] as const).map((group) => {
            const list = packages.filter((p) => p.group === group)
            if (list.length === 0) return null
            return (
              <section key={group} className="space-y-2">
                <h3 className="px-1 text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                  {group === 'party' ? 'Party Box' : 'Business Box'}
                </h3>
                <div className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
                  {list.map((pkg) => {
                    const currentStatus: CateringPackageStatus = pkg.status ?? 'active'
                    const busy = busyKey === `pkg-${pkg.slug}`
                    const boxAddons = addonsForPackage(pkg)
                    return (
                      <div key={pkg.slug} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                        <div className="flex min-w-0 flex-1 items-center gap-3.5">
                          <img
                            src={pkg.image}
                            alt={pkg.name}
                            className={cn(
                              'size-14 shrink-0 rounded-xl object-cover ring-1 ring-zinc-200',
                              currentStatus !== 'active' && 'opacity-70 grayscale-[30%]',
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-extrabold text-zinc-900">{pkg.name}</p>
                              <span className="text-xs font-black text-primary">{formatPln(pkg.price)}</span>
                              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600">
                                Dodatki: {boxAddons.length}
                              </span>
                              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600">
                                {pkg.vatMode === 'items'
                                  ? `VAT: wg pozycji (${pkg.itemBreakdown?.length ?? 0})`
                                  : `VAT ${vatLabel(pkg.vat ?? 'B')}`}
                              </span>
                              {pkg.featured && (
                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">Wyróżniony</span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-zinc-500">
                              {pkg.audience} · {pkg.burgers} mini burgerów
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-zinc-400">{pkg.items.join(' · ')}</p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap md:justify-end">
                          <div role="group" aria-label={`Status ${pkg.name}`} className="inline-flex shrink-0 rounded-xl bg-zinc-100 p-0.5">
                            {PKG_STATUS_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (currentStatus !== opt.id) void setPackageStatus(pkg, opt.id)
                                }}
                                className={cn(
                                  'h-7 whitespace-nowrap rounded-[10px] px-2.5 text-[11px] font-bold transition-colors disabled:opacity-50',
                                  currentStatus === opt.id ? opt.activeClass : 'text-zinc-600 hover:text-zinc-900',
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          {canEditPackages && (
                            <button
                              type="button"
                              onClick={() => {
                                setPickerValue('')
                                setEditingPackage(draftFromPackage(pkg))
                              }}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                              Edytuj
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <Dialog open={!!editingReservation} onOpenChange={(open) => { if (!open) setEditingReservation(null) }}>
        <DialogContent
          initialFocus={false}
          showCloseButton={false}
          className="workshop-dashboard inset-0 top-0 left-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-[#faf8f5] p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ring-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:bg-popover sm:pt-0 sm:pb-0 sm:ring-1 sm:ring-foreground/10"
        >
          <DialogHeader className="shrink-0 flex-row items-start justify-between gap-3 border-b border-zinc-200/80 bg-white px-4 py-3.5 sm:px-5">
            <div className="min-w-0">
              <DialogTitle className="text-base font-extrabold">Edytuj rezerwację {editingReservation?.reference}</DialogTitle>
              <DialogDescription>{editingReservation?.package_name}</DialogDescription>
            </div>
            <DialogClose className="grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900">
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Zamknij</span>
            </DialogClose>
          </DialogHeader>
          {editingReservation && (
            <form onSubmit={saveReservationEdit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Status
                  <select
                    value={editingReservation.status}
                    onChange={(e) => setEditingReservation({ ...editingReservation, status: e.target.value as CateringReservationStatus })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  >
                    {(['new', 'confirmed', 'completed', 'cancelled'] as const).map((s) => (
                      <option key={s} value={s}>{STATUS_META[s].label}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Liczba zestawów
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={editingReservation.quantity}
                    onChange={(e) => setEditingReservation({ ...editingReservation, quantity: Number(e.target.value) || 1 })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Data
                  <input
                    type="date"
                    required
                    value={editingReservation.event_date}
                    onChange={(e) => setEditingReservation({ ...editingReservation, event_date: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Godzina
                  <input
                    type="time"
                    required
                    value={normalizeClockInput(editingReservation.time_slot) ?? (editingReservation.time_slot.match(/\b(\d{2}:\d{2})\b/)?.[1] || '14:00')}
                    onChange={(e) => setEditingReservation({ ...editingReservation, time_slot: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Klient
                  <input
                    required
                    value={editingReservation.customer_name}
                    onChange={(e) => setEditingReservation({ ...editingReservation, customer_name: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Telefon
                  <input
                    required
                    value={editingReservation.phone}
                    onChange={(e) => setEditingReservation({ ...editingReservation, phone: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Odbiór / dostawa
                  <select
                    value={editingReservation.fulfillment}
                    onChange={(e) => setEditingReservation({ ...editingReservation, fulfillment: e.target.value as 'pickup' | 'delivery' })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  >
                    <option value="pickup">Odbiór osobisty</option>
                    <option value="delivery">Dostawa</option>
                  </select>
                </label>
                {editingReservation.fulfillment === 'delivery' && (
                  <label className="grid gap-1 text-xs font-semibold">
                    Adres dostawy
                    <input
                      value={editingReservation.address}
                      onChange={(e) => setEditingReservation({ ...editingReservation, address: e.target.value })}
                      className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                    />
                  </label>
                )}
              </div>
              {editingReservation.fulfillment === 'delivery' && (
                <div className="grid gap-1 text-xs font-semibold">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Cena dostawy (zł)
                      {editingReservation.distance_km != null && (
                        <span className="ml-1.5 font-normal text-zinc-500">
                          · Dystans: {editingReservation.distance_km.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km
                        </span>
                      )}
                    </span>
                    {editingReservation.suggested_delivery_fee != null && (
                      <button
                        type="button"
                        onClick={() => setEditingReservation({ ...editingReservation, delivery_fee: String(editingReservation.suggested_delivery_fee) })}
                        className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-bold text-zinc-700 hover:bg-zinc-200"
                      >
                        Ustaw wg strefy ({formatPln(editingReservation.suggested_delivery_fee)})
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    aria-label="Cena dostawy (zł)"
                    value={editingReservation.delivery_fee}
                    onChange={(e) => setEditingReservation({ ...editingReservation, delivery_fee: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </div>
              )}
              <label className="grid gap-1 text-xs font-semibold">
                Uwagi
                <textarea
                  rows={2}
                  value={editingReservation.notes}
                  onChange={(e) => setEditingReservation({ ...editingReservation, notes: e.target.value })}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-base font-normal sm:text-sm"
                />
              </label>
              </div>
              <DialogFooter className="mx-0 mb-0 shrink-0 flex-row justify-end gap-2 rounded-none border-t border-zinc-200/80 bg-white px-4 py-3 sm:rounded-b-xl sm:bg-zinc-50/60 sm:px-5 sm:py-3.5">
                <Button type="button" variant="outline" onClick={() => setEditingReservation(null)}>Anuluj</Button>
                <Button type="submit" disabled={saving}>{saving ? 'Zapisywanie...' : 'Zapisz zmiany'}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingPackage} onOpenChange={(open) => { if (!open) closePackageModal() }}>
        <DialogContent
          initialFocus={false}
          showCloseButton={false}
          className="workshop-dashboard inset-0 top-0 left-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-[#faf8f5] p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ring-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-full sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:bg-popover sm:pt-0 sm:pb-0 sm:ring-1 sm:ring-foreground/10"
        >
          <DialogHeader className="shrink-0 flex-row items-start justify-between gap-3 border-b border-zinc-200/80 bg-white px-4 py-3.5 sm:px-5">
            <div className="min-w-0">
              <DialogTitle className="truncate text-base font-extrabold">{editingPackage?.mode === 'create' ? 'Nowy zestaw cateringowy' : `Edytuj: ${editingPackage?.name}`}</DialogTitle>
              <DialogDescription>Zmiany pojawią się na stronie /catering od razu po zapisaniu.</DialogDescription>
            </div>
            <DialogClose className="grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900">
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Zamknij</span>
            </DialogClose>
          </DialogHeader>
          {editingPackage && (
            <form onSubmit={savePackageEdit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
              <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                <p className="text-xs font-bold text-zinc-900">Zdjęcie boxa (automatyczna konwersja do .webp)</p>
                <p className="mt-0.5 text-[11px] text-zinc-500">Wybierz dowolny obraz z urządzenia - zostanie przycięty do 16:9 i skonwertowany do .webp.</p>
                <input
                  ref={boxImageInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={pickBoxImage}
                />
                {cropBoxImageSrc ? (
                  <div className="mt-2.5">
                    <MenuImageCropper
                      src={cropBoxImageSrc}
                      aspect={16 / 9}
                      maxWidth={1280}
                      hint="Dopasuj kadr 16:9 taki jak na stronie /catering. Po potwierdzeniu plik automatycznie zapisze się jako .webp."
                      onCancel={closeBoxCrop}
                      onConfirm={uploadBoxImage}
                    />
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap items-center gap-3">
                    <div className="relative aspect-[16/9] w-36 shrink-0 overflow-hidden rounded-xl bg-zinc-200 ring-1 ring-zinc-200 sm:w-44">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={editingPackage.image} alt={editingPackage.name || 'Podgląd boxa'} className="size-full object-cover" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => boxImageInputRef.current?.click()}>
                        <ImagePlus className="size-3.5" aria-hidden="true" />
                        Zmień zdjęcie
                      </Button>
                      {editingPackage.image !== defaultPackageImage(editingPackage.group) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-zinc-600"
                          onClick={() => setEditingPackage({ ...editingPackage, image: defaultPackageImage(editingPackage.group) })}
                        >
                          Przywróć domyślne
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Nazwa zestawu
                  <input
                    required
                    value={editingPackage.name}
                    onChange={(e) => setEditingPackage({ ...editingPackage, name: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Grupa
                  <select
                    value={editingPackage.group}
                    onChange={(e) => {
                      const nextGroup = e.target.value as 'party' | 'business'
                      const usesDefault =
                        editingPackage.image === defaultPackageImage('party') ||
                        editingPackage.image === defaultPackageImage('business')
                      setEditingPackage({
                        ...editingPackage,
                        group: nextGroup,
                        ...(editingPackage.mode === 'create' && usesDefault ? { image: defaultPackageImage(nextGroup) } : {}),
                      })
                    }}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  >
                    <option value="party">Party Box</option>
                    <option value="business">Business Box</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-xs font-semibold">
                  Dla kogo
                  <input
                    required
                    value={editingPackage.audience}
                    onChange={(e) => setEditingPackage({ ...editingPackage, audience: e.target.value })}
                    placeholder="np. Dla 3-4 osób"
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Cena (zł)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editingPackage.price}
                    onChange={(e) => setEditingPackage({ ...editingPackage, price: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Mini burgery (szt.)
                  <input
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={editingPackage.burgers}
                    onChange={(e) => setEditingPackage({ ...editingPackage, burgers: e.target.value })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Dostępność
                  <select
                    value={editingPackage.status}
                    onChange={(e) => setEditingPackage({ ...editingPackage, status: e.target.value as CateringPackageStatus })}
                    className="h-10 rounded-lg border border-zinc-200 bg-white px-2.5 text-base font-normal sm:h-9 sm:text-sm"
                  >
                    {PKG_STATUS_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end pb-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={editingPackage.featured}
                    onChange={(e) => setEditingPackage({ ...editingPackage, featured: e.target.checked })}
                    className="size-4 accent-primary"
                  />
                  Oznacz „Najczęściej wybierany”
                </label>
              </div>

              <label className="grid gap-1 text-xs font-semibold">
                Zawartość boxa (każda pozycja w nowej linii)
                <textarea
                  rows={4}
                  required
                  value={editingPackage.itemsText}
                  onChange={(e) => setEditingPackage({ ...editingPackage, itemsText: e.target.value })}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-base font-normal sm:text-sm"
                />
              </label>

              <div className="space-y-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-zinc-900">Podatek VAT (do paragonu i kosztów)</p>
                    <p className="text-[11px] text-zinc-500">Wybierz wspólną stawkę dla całego boxa albo rozbij skład na pozycje z osobnym VAT.</p>
                  </div>
                  <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
                    {(
                      [
                        ['single', 'Ogólny VAT boxa'],
                        ['items', 'Poszczególne pozycje'],
                      ] as const
                    ).map(([modeId, modeLabel]) => (
                      <button
                        key={modeId}
                        type="button"
                        onClick={() => setEditingPackage({ ...editingPackage, vatMode: modeId })}
                        className={cn(
                          'h-7 rounded-md px-2.5 text-[11px] font-bold transition-colors',
                          editingPackage.vatMode === modeId ? 'bg-primary text-white shadow-sm' : 'text-zinc-600 hover:text-zinc-900',
                        )}
                      >
                        {modeLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {editingPackage.vatMode === 'single' ? (
                  <label className="grid gap-1 text-xs font-semibold sm:max-w-xs">
                    Stawka VAT całego boxa
                    <select
                      value={editingPackage.vat}
                      onChange={(e) => setEditingPackage({ ...editingPackage, vat: e.target.value as VatLetter })}
                      className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm font-normal"
                    >
                      {VAT_LETTERS.map((letter) => (
                        <option key={letter} value={letter}>
                          VAT {letter} ({VAT_RATES[letter]}%){letter === 'B' ? ' - gastronomia' : letter === 'A' ? ' - napoje/usługi' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="space-y-2">
                    {editingPackage.itemBreakdown.map((entry, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-zinc-200/80 bg-white p-2.5 sm:grid-cols-[1fr_92px_92px_auto] sm:items-center">
                        <input
                          required
                          aria-label="Nazwa pozycji na paragon"
                          placeholder="Pozycja (np. Mini burgery)"
                          value={entry.name}
                          onChange={(e) => {
                            const next = [...editingPackage.itemBreakdown]
                            next[idx] = { ...entry, name: e.target.value }
                            setEditingPackage({ ...editingPackage, itemBreakdown: next })
                          }}
                          className="h-8 rounded-md border border-zinc-200 px-2 text-xs"
                        />
                        <input
                          required
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label="Kwota pozycji (zł)"
                          value={entry.price}
                          onChange={(e) => {
                            const next = [...editingPackage.itemBreakdown]
                            next[idx] = { ...entry, price: e.target.value }
                            setEditingPackage({ ...editingPackage, itemBreakdown: next })
                          }}
                          className="h-8 rounded-md border border-zinc-200 px-2 text-xs tabular-nums"
                        />
                        <select
                          aria-label="VAT pozycji"
                          value={entry.vat}
                          onChange={(e) => {
                            const next = [...editingPackage.itemBreakdown]
                            next[idx] = { ...entry, vat: e.target.value as VatLetter }
                            setEditingPackage({ ...editingPackage, itemBreakdown: next })
                          }}
                          className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs"
                        >
                          {VAT_LETTERS.map((l) => (
                            <option key={l} value={l}>{l} ({VAT_RATES[l]}%)</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={editingPackage.itemBreakdown.length <= 1}
                          aria-label={`Usuń pozycję ${entry.name || idx + 1}`}
                          onClick={() => {
                            const next = editingPackage.itemBreakdown.filter((_, i) => i !== idx)
                            setEditingPackage({ ...editingPackage, itemBreakdown: next })
                          }}
                          className="inline-flex h-8 items-center justify-center rounded-md border border-zinc-200 px-2 text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Dodaj pozycję boxa z menu"
                          value={breakdownPickerValue}
                          onChange={(e) => {
                            setBreakdownPickerValue(e.target.value)
                            if (e.target.value) addBreakdownFromMenu(e.target.value)
                          }}
                          className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs"
                        >
                          <option value="">+ Pozycja z menu (koszty + VAT)...</option>
                          {menuProducts.map((mp) => (
                            <option key={`bd-${mp.id}`} value={mp.id}>
                              {mp.name} ({formatPln(mp.price)} · VAT {mp.vat})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingPackage({
                              ...editingPackage,
                              itemBreakdown: [...editingPackage.itemBreakdown, { name: '', price: '0', vat: 'B' }],
                            })
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          Własna pozycja
                        </button>
                      </div>
                      <span className="font-semibold text-zinc-600">
                        Suma pozycji:{' '}
                        <strong className="text-zinc-900">
                          {formatPln(
                            editingPackage.itemBreakdown.reduce(
                              (sum, b) => sum + (Number(b.price.replace(',', '.')) || 0),
                              0,
                            ),
                          )}
                        </strong>{' '}
                        / {formatPln(Number(editingPackage.price.replace(',', '.')) || 0)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-zinc-900">Dodatki do zamówienia ({editingPackage.addons.length})</p>
                    <p className="text-[11px] text-zinc-500">Pozycje z menu liczą koszty składników automatycznie. Ustaw też VAT każdej pozycji na paragon.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingPackage({ ...editingPackage, addons: toAddonDrafts(cateringAddons) })}
                    className="text-[11px] font-bold text-primary hover:underline"
                  >
                    Przywróć domyślne (8)
                  </button>
                </div>

                {editingPackage.addons.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-200 bg-white px-3 py-3 text-center text-xs text-zinc-500">
                    Brak dodatków przypisanych do tego boxa.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {editingPackage.addons.map((addon, idx) => (
                      <div key={addon.id + '-' + idx} className="space-y-1.5 rounded-lg border border-zinc-200/80 bg-white p-2.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_84px_92px_auto] sm:items-center">
                          <input
                            required
                            aria-label="Nazwa dodatku"
                            placeholder="Nazwa (np. Pepsi)"
                            value={addon.name}
                            onChange={(e) => {
                              const next = [...editingPackage.addons]
                              next[idx] = { ...addon, name: e.target.value }
                              setEditingPackage({ ...editingPackage, addons: next })
                            }}
                            className="h-8 rounded-md border border-zinc-200 px-2 text-xs"
                          />
                          <input
                            aria-label="Opis dodatku"
                            placeholder="Opis (np. 0,33 l)"
                            value={addon.description}
                            onChange={(e) => {
                              const next = [...editingPackage.addons]
                              next[idx] = { ...addon, description: e.target.value }
                              setEditingPackage({ ...editingPackage, addons: next })
                            }}
                            className="h-8 rounded-md border border-zinc-200 px-2 text-xs"
                          />
                          <input
                            required
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label="Cena dodatku (zł)"
                            value={addon.price}
                            onChange={(e) => {
                              const next = [...editingPackage.addons]
                              next[idx] = { ...addon, price: e.target.value }
                              setEditingPackage({ ...editingPackage, addons: next })
                            }}
                            className="h-8 rounded-md border border-zinc-200 px-2 text-xs tabular-nums"
                          />
                          <select
                            aria-label="Stawka VAT dodatku"
                            value={addon.vat}
                            onChange={(e) => {
                              const next = [...editingPackage.addons]
                              next[idx] = { ...addon, vat: e.target.value as VatLetter }
                              setEditingPackage({ ...editingPackage, addons: next })
                            }}
                            className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs"
                          >
                            {VAT_LETTERS.map((l) => (
                              <option key={l} value={l}>{l} ({VAT_RATES[l]}%)</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            aria-label={`Usuń dodatek ${addon.name || idx + 1}`}
                            onClick={() => {
                              const next = editingPackage.addons.filter((_, i) => i !== idx)
                              setEditingPackage({ ...editingPackage, addons: next })
                            }}
                            className="inline-flex h-8 items-center justify-center rounded-md border border-zinc-200 px-2 text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500">
                          {addon.menuProductId ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                              Powiązano z menu (liczy koszty składników z receptury)
                            </span>
                          ) : (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">
                              Pozycja własna (koszt szacowany wg % food-cost)
                            </span>
                          )}
                          {menuProducts.length > 0 && (
                            <select
                              aria-label="Powiąż z produktem z menu"
                              value={addon.menuProductId ?? ''}
                              onChange={(e) => {
                                const mp = menuProducts.find((p) => p.id === e.target.value)
                                const next = [...editingPackage.addons]
                                next[idx] = {
                                  ...addon,
                                  menuProductId: mp?.id,
                                  ...(mp ? { image: mp.image, vat: mp.vat } : {}),
                                }
                                setEditingPackage({ ...editingPackage, addons: next })
                              }}
                              className="h-6 max-w-[220px] rounded border border-zinc-200 bg-white px-1.5 text-[10px]"
                            >
                              <option value="">Brak powiązania z recepturą menu</option>
                              {menuProducts.map((mp) => (
                                <option key={`link-${mp.id}`} value={mp.id}>
                                  Receptura: {mp.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    aria-label="Dodaj z menu lub gotowej listy"
                    value={pickerValue}
                    onChange={(e) => {
                      const val = e.target.value
                      setPickerValue(val)
                      if (val) addAddonFromPicker(val)
                    }}
                    className="h-8 min-w-[200px] flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">+ Wybierz dodatek z menu lub domyślnych...</option>
                    {cateringAddons.some((p) => !editingPackage.addons.some((a) => a.id === p.id)) && (
                      <optgroup label="Domyślne dodatki cateringowe">
                        {cateringAddons
                          .filter((p) => !editingPackage.addons.some((a) => a.id === p.id))
                          .map((p) => (
                            <option key={`preset-${p.id}`} value={`preset:${p.id}`}>
                              {p.name} ({formatPln(p.price)} · VAT {p.vat ?? 'B'})
                            </option>
                          ))}
                      </optgroup>
                    )}
                    {menuProducts.length > 0 && (
                      <optgroup label="Pozycje z menu lokalu">
                        {menuProducts
                          .filter((mp) => !editingPackage.addons.some((a) => a.menuProductId === mp.id))
                          .map((mp) => (
                            <option key={`menu-${mp.id}`} value={`menu:${mp.id}`}>
                              {mp.name} ({formatPln(mp.price)} · VAT {mp.vat})
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={addCustomAddon}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Własny dodatek
                  </button>
                </div>
              </div>
              </div>

              <DialogFooter className="mx-0 mb-0 shrink-0 flex-row flex-wrap items-center justify-between gap-2 rounded-none border-t border-zinc-200/80 bg-white px-4 py-3 sm:rounded-b-xl sm:bg-zinc-50/60 sm:px-5 sm:py-3.5">
                <div>
                  {editingPackage.mode === 'edit' && (
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={saving}
                      onClick={() => void deleteCustomPackage(editingPackage)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Usuń
                    </Button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={closePackageModal}>Anuluj</Button>
                  <Button type="submit" disabled={saving}>{saving ? 'Zapisywanie...' : 'Zapisz zestaw'}</Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ReservationDialog staffMode onCreated={() => { void mutate(); void mutateCache(WORKSHOP_CATERING_SUMMARY_KEY) }} />
    </div>
  )
}
