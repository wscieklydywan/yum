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
      <div className="mx-auto max-w-7xl px-3 pt-3 sm:px-6 sm:pt-4 lg:px-8">
        <Pulse className="h-[250px] w-full rounded-3xl bg-ink/15 sm:h-[620px] sm:rounded-[2rem]" />
        <div className="mt-8 flex gap-2 overflow-hidden sm:mt-12">
          {Array.from({ length: 5 }).map((_, i) => (
            <Pulse key={i} className="h-10 w-28 shrink-0 rounded-full" />
          ))}
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-3xl bg-card p-3 ring-1 ring-border/70">
              <Pulse className="aspect-[4/3] w-full rounded-2xl" />
              <Pulse className="mt-3 h-5 w-2/3 rounded-lg" />
              <Pulse className="mt-2 h-3.5 w-full rounded-lg" />
              <div className="mt-4 flex items-center justify-between">
                <Pulse className="h-6 w-20 rounded-lg" />
                <Pulse className="size-9 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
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
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:h-20 sm:px-6 lg:px-8">
        <Pulse className="size-10 rounded-full sm:size-11" />
        <Pulse className="h-9 w-28 rounded-xl sm:h-11" />
        <Pulse className="size-10 rounded-full sm:size-11" />
      </div>
      <main className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 pb-10 pt-2 sm:px-6 lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-16 lg:px-8 lg:pt-10">
        <div className="space-y-4">
          <Pulse className="h-5 w-32 rounded-full" />
          <Pulse className="h-11 w-3/4 rounded-2xl sm:h-14" />
          <Pulse className="h-4 w-full max-w-lg rounded-lg" />
          <Pulse className="h-4 w-4/5 max-w-md rounded-lg" />
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl bg-card p-4 ring-1 ring-border/70">
                <Pulse className="size-9 rounded-xl" />
                <Pulse className="mt-3 h-4 w-32 rounded" />
                <Pulse className="mt-2 h-3 w-full rounded" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-3xl bg-card p-5 ring-1 ring-border/70 sm:p-8">
          <Pulse className="h-6 w-44 rounded-lg" />
          <Pulse className="mt-2 h-3.5 w-60 rounded" />
          <Pulse className="mt-6 h-11 w-full rounded-xl" />
          <Pulse className="mt-3 h-11 w-full rounded-xl" />
          <Pulse className="mt-4 h-11 w-full rounded-full" />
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
