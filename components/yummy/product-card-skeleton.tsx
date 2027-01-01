import { cn } from '@/lib/utils'

function Bone({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-full bg-muted', className)} />
}

export function ProductCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col overflow-hidden rounded-3xl bg-card p-2 shadow-sm ring-1 ring-border/70">
      <div className="aspect-[4/3] animate-pulse rounded-2xl bg-muted" />
      <div className="flex flex-1 flex-col px-3 pb-2 pt-4">
        <div className="flex items-start justify-between gap-3">
          <Bone className="h-5 w-3/5" />
          <Bone className="h-4 w-10" />
        </div>
        <Bone className="mt-2.5 h-5 w-24 rounded-full" />
        <Bone className="mt-2.5 h-3.5 w-full" />
        <Bone className="mt-1.5 h-3.5 w-4/5" />
        <div className="mt-auto flex items-center justify-between border-t border-dashed border-border pt-3">
          <Bone className="h-6 w-20" />
          <div className="h-10 w-24 animate-pulse rounded-full bg-muted" />
        </div>
      </div>
    </div>
  )
}

export function MenuListRowsSkeleton({ count = 6, className }: { count?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('grid grid-cols-1 overflow-hidden rounded-2xl bg-card ring-1 ring-border/70 sm:grid-cols-2', className)}
    >
      {Array.from({ length: count }, (_, index) => {
        const isLastMobile = index === count - 1
        const isLastTwoColRow = index >= count - (count % 2 === 0 ? 2 : 1)
        return (
          <div
            key={index}
            className={cn(
              'flex items-start gap-3.5 px-3.5 py-3 sm:gap-4 sm:px-5 sm:py-3.5',
              !isLastMobile && 'border-b border-border/60',
              isLastTwoColRow && 'sm:border-b-0',
              index % 2 === 0 && 'sm:border-r sm:border-border/60',
            )}
          >
            <div className="size-[4.5rem] shrink-0 animate-pulse rounded-xl bg-muted sm:size-[4.75rem] sm:rounded-2xl" />
            <div className="flex min-h-[4.5rem] min-w-0 flex-1 flex-col justify-between sm:min-h-[4.75rem]">
              <div>
                <Bone className="h-4 w-3/5" />
                <Bone className="mt-2 h-3 w-full" />
                <Bone className="mt-1 h-3 w-2/3" />
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <Bone className="h-4 w-16" />
                <div className="size-8 animate-pulse rounded-full bg-muted sm:size-9" />
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function ProductGridSkeleton({
  count,
  className,
  mobileClassName,
  desktopClassName,
}: {
  count: number
  className?: string
  mobileClassName?: string
  desktopClassName?: string
}) {
  if (mobileClassName || desktopClassName) {
    return (
      <div role="status" aria-label="Wczytujemy menu">
        <MenuListRowsSkeleton count={Math.min(count, 6)} className={mobileClassName} />
        <div className={desktopClassName}>
          {Array.from({ length: count }, (_, index) => (
            <ProductCardSkeleton key={index} />
          ))}
        </div>
        <span className="sr-only">Wczytujemy menu...</span>
      </div>
    )
  }

  return (
    <div role="status" aria-label="Wczytujemy menu" className={className}>
      {Array.from({ length: count }, (_, index) => (
        <ProductCardSkeleton key={index} />
      ))}
      <span className="sr-only">Wczytujemy menu...</span>
    </div>
  )
}
