'use client'

import { useState, type ReactNode } from 'react'
import { ChevronDown, Minus, Package, Plus, Trash2, type LucideIcon } from 'lucide-react'
import { MAX_PACKAGING, PACKAGING, PACKAGING_KINDS, packagingPrice, type PackagingCounts, type PackagingKind } from '@/lib/packaging'
import { cn } from '@/lib/utils'

const money = (value: number) => `${value.toFixed(2).replace('.', ',')}`

type RowProps = {
  quantity: number
  name: string
  details?: string
  detailsTone?: 'muted' | 'error' | 'accent'
  price?: number
  open?: boolean
  struck?: boolean
  onToggle?: () => void
  children?: ReactNode
}

/** One receipt line: quantity, name, price. Tapping it slides out the controls (amount, options, notes, delete). */
export function ReceiptRow({ quantity, name, details, detailsTone = 'muted', price, open = false, struck = false, onToggle, children }: RowProps) {
  const content = <>
    <span className="w-8 shrink-0 font-mono text-sm tabular-nums text-muted-foreground">{quantity}×</span>
    <span className="min-w-0 flex-1">
      <span className={cn('block text-[15px] font-semibold leading-snug md:text-base', struck && 'line-through opacity-60')}>{name}</span>
      {details && <span className={cn('mt-0.5 block text-xs leading-snug', detailsTone === 'error' ? 'font-semibold text-destructive' : detailsTone === 'accent' ? 'font-semibold text-primary' : 'text-muted-foreground')}>{details}</span>}
    </span>
    {typeof price === 'number' && <span className={cn('shrink-0 whitespace-nowrap font-mono text-sm font-semibold tabular-nums lg:text-[15px]', struck && 'line-through opacity-60')}>{money(price)}</span>}
  </>
  return (
    <li className={cn('-mx-2 rounded-xl px-2 transition-colors', open && 'bg-muted/60')}>
      {onToggle
        ? <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-baseline gap-2 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">{content}</button>
        : <div className="flex w-full items-baseline gap-2 py-3">{content}</div>}
      {open && children && <div className="flex flex-col gap-3 pb-3 pl-10 animate-in fade-in-0 slide-in-from-top-1 duration-150">{children}</div>}
    </li>
  )
}

type StepperProps = {
  quantity: number
  label: string
  onChange: (delta: number) => void
  min?: number
  max?: number
  onRemove?: () => void
  removeDisabled?: boolean
  removeTitle?: string
}

export function ReceiptStepper({ quantity, label, onChange, min = 1, max = 20, onRemove, removeDisabled, removeTitle }: StepperProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center rounded-xl border border-input bg-background">
        <button type="button" aria-label={`Zmniejsz ilość: ${label}`} disabled={quantity <= min} onClick={() => onChange(-1)} className="grid size-11 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-30"><Minus className="size-4" aria-hidden="true" /></button>
        <span className="w-8 text-center text-base font-bold tabular-nums">{quantity}</span>
        <button type="button" aria-label={`Zwiększ ilość: ${label}`} disabled={quantity >= max} onClick={() => onChange(1)} className="grid size-11 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-30"><Plus className="size-4" aria-hidden="true" /></button>
      </div>
      {onRemove && <button type="button" onClick={onRemove} disabled={removeDisabled} title={removeTitle} className="ml-auto flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-30">
        <Trash2 className="size-4" aria-hidden="true" />Usuń
      </button>}
    </div>
  )
}

export function ReceiptNoteInput({ value, onChange, label, placeholder = 'Uwagi, np. bez cebuli', disabled }: { value: string; onChange: (value: string) => void; label: string; placeholder?: string; disabled?: boolean }) {
  return <input aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} maxLength={200} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60" />
}

type PackagingProps = {
  counts: PackagingCounts
  auto: PackagingCounts
  onChange: (kind: PackagingKind, delta: number) => void
}

/** Packaging as ordinary receipt lines. Takeaway/delivery fills them in automatically; each can be changed or removed. */
export function ReceiptPackaging({ counts, auto, onChange }: PackagingProps) {
  const [openKind, setOpenKind] = useState<PackagingKind | null>(null)
  const [adding, setAdding] = useState(false)
  const present = PACKAGING_KINDS.filter((kind) => (counts[kind] ?? 0) > 0)
  return (
    <div className="flex flex-col">
      {present.length > 0 && <ul className="divide-y divide-dashed divide-border" aria-label="Opakowania">
        {present.map((kind) => {
          const count = counts[kind] ?? 0
          const isAuto = count === (auto[kind] ?? 0)
          return <ReceiptRow key={kind} quantity={count} name={PACKAGING[kind].name} details={isAuto ? 'dodane automatycznie' : undefined} price={packagingPrice(kind) * count} open={openKind === kind} onToggle={() => setOpenKind(openKind === kind ? null : kind)}>
            <ReceiptStepper quantity={count} label={PACKAGING[kind].name} min={1} max={MAX_PACKAGING} onChange={(delta) => onChange(kind, delta)} onRemove={() => { onChange(kind, -count); setOpenKind(null) }} />
          </ReceiptRow>
        })}
      </ul>}
      {adding ? <div className="flex flex-wrap gap-1.5 py-2">
        {PACKAGING_KINDS.map((kind) => <button key={kind} type="button" disabled={(counts[kind] ?? 0) >= MAX_PACKAGING} onClick={() => onChange(kind, 1)} className="flex h-10 items-center gap-1 rounded-full border border-border bg-background px-3 text-sm font-semibold hover:border-foreground/40 disabled:opacity-40">
          <Plus className="size-3.5" aria-hidden="true" />{PACKAGING[kind].short}
        </button>)}
        <button type="button" onClick={() => setAdding(false)} className="h-10 rounded-full px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">Gotowe</button>
      </div> : <button type="button" onClick={() => setAdding(true)} className="flex h-10 items-center gap-1.5 self-start rounded-full px-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <Package className="size-4" aria-hidden="true" />Dodaj opakowanie
      </button>}
    </div>
  )
}

type ExtraProps = {
  icon: LucideIcon
  label: string
  summary?: string
  defaultOpen?: boolean
  iconClassName?: string
  /** Background + text classes that colour the whole bar, e.g. the Yummy Club tier of the attached customer. */
  tone?: string
  children: ReactNode
}

/** Collapsed extra (code, Yummy Club, notes): one quiet line until it is needed. */
export function ReceiptExtra({ icon: Icon, label, summary, defaultOpen = false, iconClassName, tone, children }: ExtraProps) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="flex flex-col">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn('flex h-11 items-center gap-2 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', tone ? cn('-mx-1 my-1 rounded-lg px-2.5 transition-opacity hover:opacity-90', tone) : 'text-muted-foreground hover:text-foreground')}>
        <Icon className={cn('size-4 shrink-0', iconClassName)} aria-hidden="true" />
        <span className="shrink-0">{label}</span>
        {summary && <span className={cn('min-w-0 truncate font-bold', tone ? 'text-current' : 'text-primary')}>{summary}</span>}
        <ChevronDown className={cn('ml-auto size-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && <div className="pb-3 animate-in fade-in-0 slide-in-from-top-1 duration-150">{children}</div>}
    </div>
  )
}
