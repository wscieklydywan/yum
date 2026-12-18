'use client'

import { useState, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { formatPrice, type ModifierGroup, type Product } from '@/lib/menu'
import { displayName, groupMax, isRequiredGroup, optionAvailable, priceHint, type StationCheck } from '@/lib/menu-config'
import { cn } from '@/lib/utils'

type Modifiers = Record<string, string[]>

const REQUIRED_TITLES: Record<string, string> = {
  sosy_box: 'Wybierz sos',
  napoj_zestaw_5: 'Wybierz napój',
}

const isSetGroup = (group: ModifierGroup) => group.id.startsWith('zestaw')

/** Friendly, sentence-case title used in section headers and in the sticky button. */
export function modifierGroupTitle(group: ModifierGroup) {
  if (isRequiredGroup(group)) return REQUIRED_TITLES[group.id] ?? `Wybierz ${group.name.toLocaleLowerCase('pl-PL')}`
  if (isSetGroup(group)) return `Zestaw ${group.name.toLocaleLowerCase('pl-PL')}`
  return group.name
}

function groupHint(group: ModifierGroup) {
  if (isSetGroup(group)) return `Napój do zestawu · ${priceHint(group)}`
  const hint = priceHint(group)
  const limit = group.mode === 'multiple' && group.max ? ` · maks. ${group.max}` : ''
  if (hint === 'w cenie') return `Bez dopłaty${limit}`
  return `${hint.charAt(0).toLocaleUpperCase('pl-PL')}${hint.slice(1)}${limit}`
}

function selectionPreview(group: ModifierGroup, selected: string[]) {
  return selected
    .map((id) => displayName(group.options.find((option) => option.id === id)?.name ?? ''))
    .filter(Boolean)
    .join(', ')
}

function Price({ value }: { value: number }) {
  return (
    <span className={cn('shrink-0 whitespace-nowrap text-[12px] font-bold tabular-nums', value > 0 ? 'text-foreground/75' : 'text-muted-foreground')}>
      {value === 0 ? 'w cenie' : `+ ${formatPrice(value)}`}
    </span>
  )
}

function Indicator({ checked, multiple }: { checked: boolean; multiple: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-[18px] shrink-0 place-items-center border-[1.5px] transition-colors',
        multiple ? 'rounded-[6px]' : 'rounded-full',
        checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input/80 bg-card',
      )}
    >
      {checked && <Check className="size-3" strokeWidth={3.5} />}
    </span>
  )
}

/** Long names read best as full-width rows; many short ones (sauces) as a 2-column picker. */
function useCompactOptions(group: ModifierGroup) {
  return group.options.length >= 8 && group.options.every((option) => displayName(option.name).length <= 18)
}

function OptionRow({
  group,
  option,
  checked,
  disabled,
  unavailable,
  hideZeroPrice,
  onToggle,
}: {
  group: ModifierGroup
  option: ModifierGroup['options'][number]
  checked: boolean
  disabled: boolean
  unavailable: boolean
  hideZeroPrice: boolean
  onToggle: () => void
}) {
  const multiple = group.mode === 'multiple'
  return (
    <label
      className={cn(
        'relative flex min-h-[46px] min-w-0 select-none items-center gap-2.5 rounded-xl border-[1.5px] px-2.5 py-2 transition-[background-color,border-color,transform] duration-150 ease-out',
        checked ? 'border-primary bg-primary/[0.06]' : 'border-border/80 bg-card',
        !disabled && !checked && 'hover:border-foreground/25 hover:bg-muted/60',
        !disabled && 'cursor-pointer active:scale-[0.985]',
        disabled && 'cursor-not-allowed opacity-45',
      )}
    >
      <input
        type={multiple ? 'checkbox' : 'radio'}
        name={`group-${group.id}`}
        checked={checked}
        disabled={disabled}
        onChange={onToggle}
        onClick={() => {
          if (!multiple && checked) onToggle()
        }}
        className="peer sr-only"
      />
      <Indicator checked={checked} multiple={multiple} />
      <span className={cn('min-w-0 flex-1 text-[13px] font-semibold leading-[1.25]', unavailable && 'line-through')}>
        {displayName(option.name)}
      </span>
      {unavailable ? (
        <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">niedostępne</span>
      ) : (
        !hideZeroPrice && <Price value={option.price} />
      )}
      <span className="pointer-events-none absolute inset-0 rounded-[10px] ring-primary ring-inset peer-focus-visible:ring-2" aria-hidden="true" />
    </label>
  )
}

function OptionChip({
  group,
  option,
  checked,
  disabled,
  unavailable,
  hideZeroPrice,
  onToggle,
}: {
  group: ModifierGroup
  option: ModifierGroup['options'][number]
  checked: boolean
  disabled: boolean
  unavailable: boolean
  hideZeroPrice: boolean
  onToggle: () => void
}) {
  const multiple = group.mode === 'multiple'
  return (
    <label
      className={cn(
        'relative flex min-h-[48px] min-w-0 select-none items-center justify-between gap-2 rounded-xl border-[1.5px] px-2.5 py-2 transition-[background-color,border-color,transform] duration-150 ease-out',
        checked ? 'border-primary bg-primary/[0.06]' : 'border-border/80 bg-card',
        !disabled && !checked && 'hover:border-foreground/25 hover:bg-muted/60',
        !disabled && 'cursor-pointer active:scale-[0.985]',
        disabled && 'cursor-not-allowed opacity-45',
      )}
    >
      <input
        type={multiple ? 'checkbox' : 'radio'}
        name={`group-${group.id}`}
        checked={checked}
        disabled={disabled}
        onChange={onToggle}
        onClick={() => {
          if (!multiple && checked) onToggle()
        }}
        className="peer sr-only"
      />
      <span className="flex min-w-0 flex-col">
        <span className={cn('line-clamp-2 break-words text-[12.5px] font-semibold leading-[1.2]', unavailable && 'line-through')}>
          {displayName(option.name)}
        </span>
        {unavailable ? (
          <span className="mt-0.5 text-[10.5px] font-semibold text-muted-foreground">niedostępne</span>
        ) : (
          !hideZeroPrice && (
            <span className={cn('mt-0.5 text-[11px] tabular-nums', option.price > 0 ? 'font-semibold text-muted-foreground' : 'text-muted-foreground')}>
              {option.price > 0 ? `+ ${formatPrice(option.price)}` : 'w cenie'}
            </span>
          )
        )}
      </span>
      <Indicator checked={checked} multiple={multiple} />
      <span className="pointer-events-none absolute inset-0 rounded-[10px] ring-primary ring-inset peer-focus-visible:ring-2" aria-hidden="true" />
    </label>
  )
}

function Options({
  group,
  selected,
  onToggle,
  isStationOpen,
}: {
  group: ModifierGroup
  selected: string[]
  onToggle: (id: string) => void
  isStationOpen?: StationCheck
}) {
  const multiple = group.mode === 'multiple'
  const limitReached = multiple && selected.length >= groupMax(group)
  const compact = useCompactOptions(group)
  const hideZeroPrice = isSetGroup(group) || group.options.every((entry) => entry.price === 0)

  return (
    <div role={multiple ? 'group' : 'radiogroup'} aria-label={group.name} className={cn('mt-2 gap-1.5', compact ? 'grid grid-cols-2' : 'flex flex-col')}>
      {group.options.map((option) => {
        const unavailable = !optionAvailable(group, option, isStationOpen)
        const checked = !unavailable && selected.includes(option.id)
        const disabled = unavailable || (!checked && limitReached)
        const common = {
          group,
          option,
          checked,
          disabled,
          unavailable,
          hideZeroPrice,
          onToggle: () => onToggle(option.id),
        }
        return compact ? <OptionChip key={option.id} {...common} /> : <OptionRow key={option.id} {...common} />
      })}
    </div>
  )
}

function StatusPill({ tone, children }: { tone: 'required' | 'done' | 'muted'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[10px] font-bold uppercase leading-none tracking-wide',
        tone === 'required' && 'bg-primary/10 text-primary',
        tone === 'done' && 'bg-emerald-50 text-emerald-700',
        tone === 'muted' && 'bg-muted text-muted-foreground',
      )}
    >
      {tone === 'done' && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
      {children}
    </span>
  )
}

function GroupCard({
  group,
  selected,
  onToggle,
  isStationOpen,
  closed = false,
  required = false,
  attention = false,
  collapsible = false,
  open = true,
  onOpenChange,
  index = 0,
}: {
  group: ModifierGroup
  selected: string[]
  onToggle: (id: string) => void
  isStationOpen?: StationCheck
  closed?: boolean
  required?: boolean
  attention?: boolean
  collapsible?: boolean
  open?: boolean
  onOpenChange?: () => void
  index?: number
}) {
  const done = selected.length >= group.min
  const header = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex min-h-5 flex-wrap items-center gap-1.5">
          <span className="text-[13.5px] font-bold leading-5">{modifierGroupTitle(group)}</span>
          {required && <StatusPill tone={done ? 'done' : 'required'}>{done ? 'gotowe' : 'wymagane'}</StatusPill>}
          {!required && selected.length > 0 && (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[10px] font-bold tabular-nums leading-none text-primary-foreground">
              {selected.length}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[11.5px] leading-snug text-muted-foreground">
          {closed ? 'Chwilowo niedostępne – bar wyłączony' : !open && selected.length > 0 ? selectionPreview(group, selected) : groupHint(group)}
        </span>
      </span>
      {collapsible && (
        <ChevronDown
          className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]', open && 'rotate-180')}
          aria-hidden="true"
        />
      )}
    </>
  )

  return (
    <section
      id={`option-group-${group.id}`}
      aria-label={modifierGroupTitle(group)}
      className={cn(
        'rounded-2xl bg-card p-2.5 ring-1 ring-border/90 transition-colors',
        required && !done && 'ring-primary/25',
        required && done && 'ring-emerald-200',
        closed && 'opacity-75',
        attention && 'attention-ring',
      )}
    >
      {collapsible ? (
        <button
          type="button"
          onClick={onOpenChange}
          aria-expanded={open}
          className="-m-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded-xl p-1 text-left"
        >
          {header}
        </button>
      ) : (
        <div className="flex items-center gap-2 px-1">{header}</div>
      )}

      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden" {...(!open ? { inert: true, 'aria-hidden': true } : {})}>
          <Options group={group} selected={selected} onToggle={onToggle} isStationOpen={isStationOpen} />
          {closed && (
            <p role="status" className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Ta pozycja jest teraz niedostępna – bar jest chwilowo wyłączony.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

export function VariantPicker({ product, value, onChange }: { product: Product; value: string | undefined; onChange: (id: string) => void }) {
  const variants = product.variants ?? []
  if (variants.length < 2) return null
  return (
    <fieldset className="rounded-2xl bg-card p-2.5 ring-1 ring-border/90">
      <legend className="sr-only">{product.variantGroupLabel ?? 'Wariant'}</legend>
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <span className="text-[13.5px] font-bold">{product.variantGroupLabel ?? 'Wariant'}</span>
        <StatusPill tone="muted">{variants.length} opcje</StatusPill>
      </div>
      <div className={cn('grid gap-1.5 sm:gap-2', variants.length >= 3 ? 'grid-cols-3' : 'grid-cols-2')}>
        {variants.map((variant) => {
          const selected = variant.id === value
          return (
            <label
              key={variant.id}
              className={cn(
                'relative flex min-w-0 cursor-pointer select-none flex-col justify-center gap-0.5 rounded-xl border-[1.5px] px-2.5 py-2 transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.985]',
                selected ? 'border-primary bg-primary/[0.06]' : 'border-border/80 bg-card hover:border-foreground/25 hover:bg-muted/60',
              )}
            >
              <input type="radio" name="variant" checked={selected} onChange={() => onChange(variant.id)} className="peer sr-only" />
              <span className="flex items-center gap-1.5">
                <Indicator checked={selected} multiple={false} />
                <span className="line-clamp-1 break-words text-[12.5px] font-bold leading-tight">{displayName(variant.name)}</span>
              </span>
              <span className={cn('pl-[26px] text-[11.5px] font-bold tabular-nums', selected ? 'text-primary' : 'text-muted-foreground')}>
                {formatPrice(variant.price)}
              </span>
              <span className="pointer-events-none absolute inset-0 rounded-[10px] ring-primary ring-inset peer-focus-visible:ring-2" aria-hidden="true" />
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

export function ModifierSections({
  groups,
  value,
  onChange,
  isStationOpen,
  attentionId,
}: {
  groups: ModifierGroup[]
  value: Modifiers
  onChange: (next: Modifiers) => void
  isStationOpen?: StationCheck
  attentionId?: string | null
}) {
  const required = groups.filter(isRequiredGroup)
  const optional = groups.filter((group) => !isRequiredGroup(group))
  const groupClosed = (group: ModifierGroup) => group.options.every((option) => !optionAvailable(group, option, isStationOpen))
  const defaultOpenId = (optional.find((group) => !groupClosed(group)) ?? optional[0])?.id
  const [closed, setClosed] = useState<string[]>(() => optional.filter((group) => group.id !== defaultOpenId).map((group) => group.id))

  const toggleOption = (group: ModifierGroup, optionId: string) => {
    const option = group.options.find((entry) => entry.id === optionId)
    if (!option || !optionAvailable(group, option, isStationOpen)) return
    const current = value[group.id] ?? []
    let next: string[]
    if (current.includes(optionId)) {
      next = isRequiredGroup(group) && group.mode === 'single' ? current : current.filter((id) => id !== optionId)
    } else if (group.mode === 'single') {
      next = [optionId]
    } else {
      if (current.length >= groupMax(group)) return
      next = [...current, optionId]
    }
    onChange({ ...value, [group.id]: next })
  }

  return (
    <div className="flex flex-col gap-2.5">
      {required.map((group, index) => (
        <GroupCard
          key={group.id}
          group={group}
          selected={value[group.id] ?? []}
          onToggle={(id) => toggleOption(group, id)}
          isStationOpen={isStationOpen}
          closed={groupClosed(group)}
          required
          attention={attentionId === group.id}
          index={index}
        />
      ))}

      {optional.length > 0 && (
        <section aria-labelledby="add-to-order-heading">
          <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
            <h3 id="add-to-order-heading" className="text-[11px] font-black uppercase tracking-[0.14em] text-muted-foreground">
              Dodaj do zamówienia
            </h3>
            <span className="text-[11px] font-medium text-muted-foreground">opcjonalne</span>
          </div>
          <div className="flex flex-col gap-2">
            {optional.map((group, index) => (
              <GroupCard
                key={group.id}
                group={group}
                index={required.length + index}
                selected={value[group.id] ?? []}
                onToggle={(id) => toggleOption(group, id)}
                isStationOpen={isStationOpen}
                closed={groupClosed(group)}
                collapsible
                open={!closed.includes(group.id)}
                onOpenChange={() => setClosed((prev) => (prev.includes(group.id) ? prev.filter((id) => id !== group.id) : [...prev, group.id]))}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
