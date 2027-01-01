import { MenuListRowsSkeleton } from '@/components/yummy/product-card-skeleton'
import { cn } from '@/lib/utils'

function Pulse({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-2xl bg-foreground/[0.08]', className)} />
}

export function SiteHeaderSkeleton() {
  return (
    <div className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3 sm:h-16 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <Pulse className="size-9 rounded-full md:hidden" />
          <Pulse className="h-8 w-24 rounded-xl sm:h-10 sm:w-28" />
          <div className="ml-4 hidden items-center gap-2 md:flex">
            <Pulse className="h-8 w-16 rounded-full" />
            <Pulse className="h-8 w-20 rounded-full" />
            <Pulse className="h-8 w-20 rounded-full" />
            <Pulse className="h-8 w-24 rounded-full" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Pulse className="hidden h-9 w-24 rounded-full sm:block" />
          <Pulse className="size-8 rounded-full sm:size-10" />
          <Pulse className="size-8 rounded-full sm:h-10 sm:w-28" />
        </div>
      </div>
    </div>
  )
}

export function HomePageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Ładowanie strony głównej" className="min-h-dvh bg-background">
      <div className="h-8 w-full bg-[#141110]" />
      <SiteHeaderSkeleton />
      <main>
        <div className="mx-auto max-w-7xl px-3 pt-3 sm:px-6 sm:pt-4 lg:px-8">
          <Pulse className="h-[250px] w-full rounded-3xl bg-ink/15 sm:h-[620px] sm:rounded-[2rem] md:h-[680px]" />
        </div>

        <div className="mx-auto hidden max-w-7xl px-4 pb-3 pt-12 sm:px-6 sm:pb-4 sm:pt-20 md:block lg:px-8">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex gap-4">
                <Pulse className="size-11 shrink-0 rounded-full sm:size-14" />
                <div className="flex-1 space-y-2 pt-1">
                  <Pulse className="h-5 w-32 rounded-lg" />
                  <Pulse className="h-3.5 w-full rounded-lg" />
                  <Pulse className="h-3.5 w-4/5 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-3 pb-12 pt-2 sm:px-6 md:pt-12 lg:px-8">
          <div className="hidden space-y-2 md:mb-8 md:block">
            <Pulse className="h-3.5 w-20 rounded-full" />
            <Pulse className="h-10 w-56 rounded-xl" />
            <Pulse className="h-4 w-96 max-w-full rounded-lg" />
          </div>

          <div className="-mx-3 flex gap-2 overflow-hidden border-b border-border/60 px-3 py-2.5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-card pl-1.5 pr-3.5 ring-1 ring-border/70">
                <Pulse className="size-7 rounded-full" />
                <Pulse className="h-3.5 w-16 rounded-full" />
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:mt-6 md:flex-row md:items-start md:justify-between">
            <div className="flex items-baseline justify-between gap-3 md:pt-2">
              <Pulse className="h-7 w-36 rounded-xl" />
              <Pulse className="h-4 w-20 rounded-full" />
            </div>
            <div className="flex flex-col gap-2 md:w-80">
              <Pulse className="h-10 w-full rounded-full" />
              <Pulse className="h-8 w-36 self-start rounded-full md:self-end" />
            </div>
          </div>

          <MenuListRowsSkeleton count={8} className="mt-4 lg:mt-6 lg:rounded-3xl" />
        </div>
      </main>
    </div>
  )
}

export function CateringPageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Ładowanie oferty cateringu" className="min-h-dvh bg-background">
      <SiteHeaderSkeleton />
      <main className="mx-auto max-w-7xl px-3 pb-12 pt-5 sm:px-6 sm:pt-12 lg:px-8">
        <Pulse className="h-5 w-36 rounded-lg" />
        <Pulse className="mt-3 h-10 w-64 rounded-xl sm:h-14 sm:w-96" />
        <Pulse className="mt-3 h-4 w-full max-w-xl rounded-lg" />
        <Pulse className="mt-2 h-4 w-4/5 max-w-lg rounded-lg" />

        <Pulse className="mt-6 h-56 w-full rounded-3xl bg-ink/15 sm:mt-8 sm:h-80 sm:rounded-[2rem]" />

        <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl bg-card p-4 ring-1 ring-border/70 sm:grid-cols-3 sm:rounded-3xl">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Pulse className="size-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Pulse className="h-3.5 w-28 rounded" />
                <Pulse className="h-3 w-40 rounded" />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2 sm:mt-12 sm:gap-6">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-card p-2 ring-1 ring-border/70 sm:rounded-3xl">
              <Pulse className="aspect-[16/9] w-full rounded-xl sm:rounded-2xl" />
              <div className="space-y-2.5 p-3 sm:p-4">
                <Pulse className="h-3.5 w-5/6 rounded" />
                <Pulse className="h-3.5 w-4/6 rounded" />
                <Pulse className="h-3.5 w-3/4 rounded" />
                <div className="flex items-center justify-between pt-3">
                  <Pulse className="h-8 w-24 rounded-xl" />
                  <Pulse className="h-10 w-36 rounded-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}

export function ClubPageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Ładowanie Yummy Club" className="min-h-svh bg-background">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between border-b border-border/70 px-4 sm:h-20 sm:px-6 lg:px-8">
        <Pulse className="size-10 rounded-full sm:size-11 lg:hidden" />
        <Pulse className="h-9 w-28 rounded-xl sm:h-11" />
        <Pulse className="size-10 rounded-full sm:size-11" />
      </div>
      <main className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 pb-20 pt-5 sm:px-6 sm:pt-7 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8 lg:px-8 lg:pb-16 lg:pt-10 xl:gap-10">
        <div className="hidden rounded-3xl border border-border/70 bg-card p-3 lg:flex lg:flex-col lg:gap-3">
          <Pulse className="mx-3 mt-2 h-3 w-28 rounded-full" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Pulse key={i} className="h-12 w-full rounded-xl" />
          ))}
          <div className="mt-2 border-t border-border/70 pt-4">
            <Pulse className="h-16 w-full rounded-2xl" />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-7 sm:gap-8">
          <div className="space-y-2.5">
            <Pulse className="h-3.5 w-36 rounded-full" />
            <Pulse className="h-9 w-56 rounded-2xl sm:h-11 sm:w-72" />
            <Pulse className="h-4 w-64 max-w-full rounded-lg" />
          </div>

          <div className="flex max-w-md flex-col gap-3">
            <Pulse className="h-3.5 w-28 rounded-full" />
            <Pulse className="h-12 w-48 rounded-2xl sm:h-14 sm:w-60" />
            <Pulse className="h-2 w-full rounded-full" />
            <Pulse className="h-9 w-36 rounded-full" />
          </div>

          <div className="space-y-3">
            <Pulse className="h-5 w-44 rounded-lg" />
            <div className="grid max-w-2xl grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center gap-2.5 py-1.5">
                  <Pulse className="size-14 rounded-full sm:size-16" />
                  <Pulse className="h-3.5 w-16 rounded-full" />
                  <Pulse className="h-3 w-12 rounded-full" />
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-3 overflow-hidden lg:grid lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Pulse key={i} className="h-36 w-[82%] shrink-0 rounded-3xl sm:h-44 sm:w-[calc(50%-0.375rem)] lg:w-full" />
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}

export function AboutPageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Ładowanie strony O nas" className="min-h-dvh bg-cream">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:h-20 sm:px-6">
        <Pulse className="size-9 rounded-full sm:size-11" />
        <Pulse className="h-9 w-28 rounded-xl sm:h-11" />
        <div className="size-9 sm:size-11" />
      </div>
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-4 sm:px-6 sm:pt-8">
        <Pulse className="h-4 w-28 rounded" />
        <Pulse className="mt-3 h-10 w-3/4 max-w-2xl rounded-2xl sm:h-14" />
        <Pulse className="mt-4 h-4 w-full max-w-xl rounded" />
        <Pulse className="mt-8 aspect-[4/3] w-full rounded-3xl sm:mt-12 sm:aspect-[21/9] sm:rounded-[2.5rem]" />
      </main>
    </div>
  )
}

export function LegalPageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Ładowanie regulaminów" className="min-h-dvh bg-cream">
      <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:h-20 sm:px-6">
        <Pulse className="size-9 rounded-full sm:size-11" />
        <Pulse className="h-9 w-28 rounded-xl sm:h-11" />
        <div className="size-9 sm:size-11" />
      </div>
      <main className="mx-auto max-w-3xl px-4 pb-12 sm:px-6">
        <Pulse className="mb-4 h-4 w-40 rounded" />
        <div className="space-y-3 rounded-3xl bg-background p-5 ring-1 ring-border sm:p-8">
          <div className="flex gap-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Pulse key={i} className="h-9 w-24 rounded-full" />
            ))}
          </div>
          <Pulse className="mt-4 h-6 w-56 rounded" />
          <Pulse className="h-4 w-full rounded" />
          <Pulse className="h-4 w-11/12 rounded" />
          <Pulse className="h-4 w-4/5 rounded" />
        </div>
      </main>
    </div>
  )
}

export function StaffPageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Ładowanie panelu" className="min-h-dvh bg-[#f4f1ed] p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <Pulse className="h-12 w-full rounded-2xl bg-black/[0.06]" />
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Pulse key={i} className="h-72 rounded-2xl bg-black/[0.06]" />
          ))}
        </div>
      </div>
    </div>
  )
}
