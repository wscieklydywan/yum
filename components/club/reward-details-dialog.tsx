'use client'

import type { ReactNode } from 'react'
import Image from 'next/image'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { ArrowRight, Clock, LoaderCircle, Lock, Star, X } from 'lucide-react'
import type { PublicReward } from '@/lib/loyalty-public'
import { useMenu } from '@/lib/use-menu'
import { COUPON_VALIDITY_HOURS } from '@/lib/coupons'
import { formatStars, rewardContents } from '@/lib/reward-contents'
import { useBackButtonClose } from '@/lib/use-back-button-close'

const formatPrice = (value: number) => value.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function RewardDetailsDialog({
  reward,
  balance,
  pending,
  onClose,
  onBuy,
  context,
  validityNote,
}: {
  reward: PublicReward | null
  balance: number
  pending: boolean
  onClose: () => void
  onBuy: () => void
  /** Extra line explaining how the coupon fits the current order (cart only). */
  context?: ReactNode
  validityNote?: ReactNode
}) {
  const { products } = useMenu()
  const open = reward !== null
  useBackButtonClose(open, (next) => !next && !pending && onClose())

  const contents = reward ? rewardContents(reward, products) : []
  const missing = reward ? reward.cost - balance : 0
  const canBuy = reward !== null && missing <= 0
  const after = reward ? balance - reward.cost : balance

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/40 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <DialogPrimitive.Popup className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl outline-none transition-[opacity,translate] data-[ending-style]:translate-y-8 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-8 data-[starting-style]:opacity-0 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl">
          {reward && (
            <>
              <div className="relative aspect-[16/9] shrink-0 bg-muted">
                <Image src={reward.image} alt="" fill sizes="(min-width: 640px) 448px, 100vw" className="object-cover" />
                <DialogPrimitive.Close
                  aria-label="Zamknij"
                  disabled={pending}
                  className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-card/90 text-foreground shadow-sm transition-colors hover:bg-card"
                >
                  <X className="size-4" aria-hidden="true" />
                </DialogPrimitive.Close>
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
                <div>
                  <DialogPrimitive.Title className="text-xl font-extrabold leading-tight text-balance">{reward.name}</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {reward.description || reward.note}
                  </DialogPrimitive.Description>
                  {context && <div className="mt-3 rounded-2xl bg-accent/60 p-3 text-sm leading-relaxed">{context}</div>}
                </div>

                {contents.length > 0 && (
                  <section aria-labelledby="reward-contents-title">
                    <h3 id="reward-contents-title" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Co dostajesz</h3>
                    <ul className="mt-2 flex flex-col divide-y divide-border rounded-2xl border border-border">
                      {contents.map((line, index) => (
                        <li key={`${line.name}-${index}`} className="flex items-start gap-3 p-3">
                          <span className="relative size-11 shrink-0 overflow-hidden rounded-xl bg-muted">
                            {line.image && <Image src={line.image} alt="" fill sizes="44px" className="object-cover" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold leading-snug">
                              {line.quantity > 1 && <span className="tabular-nums text-primary">{line.quantity}× </span>}
                              {line.name}
                            </p>
                            {line.alternatives.length > 0 && (
                              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                                {reward.key === 'double' ? 'Pasuje do: ' : 'Albo do wyboru: '}
                                {line.alternatives.join(', ')}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Wartość w menu: <span className="font-semibold text-foreground tabular-nums">{formatPrice(reward.value)} zł</span>
                    </p>
                  </section>
                )}

                <section aria-label="Koszt kuponu" className="rounded-2xl bg-ink p-4 text-ink-foreground">
                  <p className="text-xs font-medium text-ink-foreground/70">Kupujesz ten kupon za</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-2xl font-black tabular-nums">
                    <Star className="size-5 fill-club-gold text-club-gold" aria-hidden="true" />
                    {formatStars(reward.cost)} Stars
                  </p>
                  <div className="mt-3 flex items-center gap-2 text-sm">
                    <span className="text-ink-foreground/70">Saldo:</span>
                    <span className="font-bold tabular-nums">{formatStars(balance)}</span>
                    <ArrowRight className="size-3.5 text-ink-foreground/70" aria-hidden="true" />
                    <span className={canBuy ? 'font-bold tabular-nums text-club-gold' : 'font-bold tabular-nums text-ink-foreground/50'}>
                      {canBuy ? formatStars(after) : '—'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-foreground/70">
                    Stars znikną z konta od razu po zakupie i nie wracają.
                  </p>
                </section>

                <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                  <Clock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{validityNote ?? `Kupon jest ważny ${COUPON_VALIDITY_HOURS} godziny i działa jeden raz.`}</span>
                </p>
              </div>

              <div className="flex shrink-0 flex-col gap-2 border-t border-border p-4">
                <button
                  type="button"
                  onClick={onBuy}
                  disabled={!canBuy || pending}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:bg-muted disabled:text-muted-foreground"
                >
                  {pending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : canBuy ? (
                    <Star className="size-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Lock className="size-4" aria-hidden="true" />
                  )}
                  {canBuy ? <span>Kup za <span className="tabular-nums">{formatStars(reward.cost)}</span> Stars</span> : <span>Brakuje <span className="tabular-nums">{formatStars(missing)}</span> Stars</span>}
                </button>
                <DialogPrimitive.Close disabled={pending} className="h-10 w-full rounded-full text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted">
                  Nie teraz
                </DialogPrimitive.Close>
              </div>
            </>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
