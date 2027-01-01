import Link from 'next/link'
import { Gift, Home, UtensilsCrossed } from 'lucide-react'
import { Logo } from '@/components/yummy/logo'

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#f4f1ec] px-5 py-12 text-[#201d1a]">
      <div className="w-full max-w-md rounded-3xl border border-[#e5ded6] bg-white p-7 text-center shadow-[0_12px_40px_rgba(32,29,26,0.06)] sm:p-9">
        <Link href="/" className="mx-auto inline-flex justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg">
          <Logo className="h-11 w-auto" priority />
        </Link>

        <p className="mt-7 inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-extrabold tracking-widest text-primary">
          BŁĄD 404
        </p>

        <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-[28px]">
          Nie znaleźliśmy tej strony
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#6f6760]">
          Wygląda na to, że link jest nieaktualny albo w adresie wkradła się literówka. Burgery na szczęście są na swoim miejscu.
        </p>

        <div className="mt-7 flex flex-col gap-2.5">
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <Home className="size-4" aria-hidden="true" />
            Wróć na stronę główną
          </Link>
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/#menu"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#e5ded6] bg-[#faf8f5] px-4 text-sm font-semibold text-[#201d1a] transition-colors hover:bg-[#f2ede7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <UtensilsCrossed className="size-4" aria-hidden="true" />
              Menu
            </Link>
            <Link
              href="/yummy-club"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#e5ded6] bg-[#faf8f5] px-4 text-sm font-semibold text-[#201d1a] transition-colors hover:bg-[#f2ede7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Gift className="size-4" aria-hidden="true" />
              Yummy Club
            </Link>
          </div>
        </div>
      </div>

      <p className="mt-6 text-xs text-[#8b827a]">Yummy Rybnik</p>
    </main>
  )
}
