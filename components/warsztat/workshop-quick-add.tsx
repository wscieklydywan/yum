'use client'

import { useState } from 'react'
import { Check, ChevronLeft, X } from 'lucide-react'
import type { ModifierGroup, Product } from '@/lib/menu'
import { displayName, groupMax, isRequiredGroup, resolveSelection } from '@/lib/menu-config'
import { cn } from '@/lib/utils'
import type { LineSelection } from './workshop-line-configurator'

type Step = { kind: 'variant' } | { kind: 'group'; group: ModifierGroup }

const isSetGroup = (group: ModifierGroup) => group.id.startsWith('zestaw')
const money = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`
const plusMoney = (value: number) => `+${Number.isInteger(value) ? value : value.toFixed(2).replace('.', ',')} zł`

/** Questions asked right after tapping a product: size (single/double), set, then anything required. Optional extras stay on the receipt line. */
export function quickAddSteps(product: Product): Step[] {
  const steps: Step[] = []
  if ((product.variants?.length ?? 0) > 1) steps.push({ kind: 'variant' })
  for (const group of product.modifierGroups ?? []) {
    if (group.options.length > 0 && (isSetGroup(group) || isRequiredGroup(group))) steps.push({ kind: 'group', group })
  }
  return steps
}

function stepTitle(step: Step, product: Product) {
  if (step.kind === 'variant') {
    const names = (product.variants ?? []).map((variant) => displayName(variant.name))
    return names.length <= 3 ? `${names.join(' czy ')}?` : product.variantGroupLabel ?? 'Wybierz wariant'
  }
  return isSetGroup(step.group) ? 'W zestawie?' : step.group.name
}

type Props = {
  product: Product
  onCancel: () => void
  onDone: (selection: LineSelection) => void
}

export function WorkshopQuickAdd({ product, onCancel, onDone }: Props) {
  const steps = quickAddSteps(product)
  const [index, setIndex] = useState(0)
  const [selection, setSelection] = useState<LineSelection>({ variantId: product.variants?.[0]?.id, modifiers: {} })
  const step = steps[index]
  const resolved = resolveSelection(product, selection)
  const price = resolved.ok ? resolved.unitPrice : product.price

  function advance(next: LineSelection) {
    setSelection(next)
    if (index >= steps.length - 1) onDone(next)
    else setIndex(index + 1)
  }

  function pickSingle(group: ModifierGroup, optionId: string | null) {
    advance({ ...selection, modifiers: { ...selection.modifiers, [group.id]: optionId ? [optionId] : [] } })
  }

  function toggleMultiple(group: ModifierGroup, optionId: string) {
    const current = selection.modifiers[group.id] ?? []
    const next = current.includes(optionId) ? current.filter((id) => id !== optionId) : current.length >= groupMax(group) ? current : [...current, optionId]
    setSelection({ ...selection, modifiers: { ...selection.modifiers, [group.id]: next } })
  }

  if (!step) return null

  const tileClass = (selected: boolean) => cn(
    'flex min-h-20 flex-col items-start justify-center gap-1 rounded-2xl border-2 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-24 md:px-5',
    selected ? 'border-foreground bg-foreground text-background' : 'border-border bg-card hover:border-foreground/40',
  )

  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center bg-foreground/40 animate-in fade-in-0 duration-150 sm:items-center sm:p-6" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${product.name}: ${stepTitle(step, product)}`}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90%] w-full max-w-2xl flex-col gap-5 overflow-y-auto rounded-t-3xl bg-background p-5 shadow-2xl animate-in slide-in-from-bottom-4 duration-200 sm:rounded-3xl md:p-7"
      >
        <div className="flex items-start gap-3">
          {index > 0 && <button type="button" onClick={() => setIndex(index - 1)} className="grid size-10 shrink-0 place-items-center rounded-xl border border-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronLeft className="size-5" aria-hidden="true" /><span className="sr-only">Wstecz</span>
          </button>}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-muted-foreground">{product.name} · <span className="tabular-nums">{money(price)}</span></p>
            <h4 className="text-2xl font-black tracking-tight md:text-3xl">{stepTitle(step, product)}</h4>
          </div>
          <button type="button" onClick={onCancel} className="grid size-10 shrink-0 place-items-center rounded-xl hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="size-5" aria-hidden="true" /><span className="sr-only">Anuluj</span>
          </button>
        </div>

        {steps.length > 1 && <div className="flex gap-1.5" aria-hidden="true">
          {steps.map((_, position) => <span key={position} className={cn('h-1.5 flex-1 rounded-full', position <= index ? 'bg-primary' : 'bg-muted')} />)}
        </div>}

        {step.kind === 'variant' && <div className="grid grid-cols-2 gap-3">
          {(product.variants ?? []).map((variant) => (
            <button key={variant.id} type="button" onClick={() => advance({ ...selection, variantId: variant.id })} className={tileClass(false)}>
              <span className="text-xl font-black md:text-2xl">{displayName(variant.name)}</span>
              <span className="text-sm font-semibold tabular-nums opacity-70">{money(variant.price)}</span>
            </button>
          ))}
        </div>}

        {step.kind === 'group' && step.group.mode === 'single' && <div className="grid grid-cols-2 gap-3">
          {!isRequiredGroup(step.group) && <button type="button" onClick={() => pickSingle(step.group, null)} className={cn(tileClass(false), 'border-dashed')}>
            <span className="text-lg font-black md:text-xl">{isSetGroup(step.group) ? 'Bez zestawu' : 'Pomiń'}</span>
            <span className="text-sm text-muted-foreground">sama pozycja</span>
          </button>}
          {step.group.options.map((option) => (
            <button key={option.id} type="button" onClick={() => pickSingle(step.group, option.id)} className={tileClass(false)}>
              <span className="text-lg font-black leading-tight md:text-xl">{displayName(option.name)}</span>
              {option.price > 0 && <span className="text-sm font-semibold tabular-nums opacity-70">{plusMoney(option.price)}</span>}
            </button>
          ))}
        </div>}

        {step.kind === 'group' && step.group.mode === 'multiple' && <>
          <div className="grid grid-cols-2 gap-3">
            {step.group.options.map((option) => {
              const selected = (selection.modifiers[step.group.id] ?? []).includes(option.id)
              return <button key={option.id} type="button" aria-pressed={selected} onClick={() => toggleMultiple(step.group, option.id)} className={tileClass(selected)}>
                <span className="flex items-center gap-1.5 text-lg font-black leading-tight md:text-xl">{selected && <Check className="size-5" aria-hidden="true" />}{displayName(option.name)}</span>
                {option.price > 0 && <span className="text-sm font-semibold tabular-nums opacity-70">{plusMoney(option.price)}</span>}
              </button>
            })}
          </div>
          <button
            type="button"
            disabled={(selection.modifiers[step.group.id] ?? []).length < step.group.min}
            onClick={() => advance(selection)}
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-primary text-base font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          >
            <Check className="size-5" aria-hidden="true" />{index >= steps.length - 1 ? 'Dodaj do zamówienia' : 'Dalej'}
          </button>
        </>}
      </div>
    </div>
  )
}
