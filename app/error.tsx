'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { Home, RotateCw, TriangleAlert } from 'lucide-react'
import { Logo } from '@/components/yummy/logo'

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[app-error]', error)
  }, [error])

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#f4f1ec] px-5 py-12 text-[#201d1a]">
      <div className="w-full max-w-md rounded-3xl border border-[#e5ded6] bg-white p-7 text-center shadow-[0_12px_40px_rgba(32,29,26,0.06)] sm:p-9">
        <Link href="/" className="mx-auto inline-flex justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg">
          <Logo className="h-11 w-auto" priority />
        </Link>

        <div className="mx-auto mt-7 grid size-12 place-items-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">
          <TriangleAlert className="size-6" aria-hidden="true" />
        </div>

        <h1 className="mt-4 text-2xl font-black tracking-tight sm:text-[26px]">
          Coś poszło nie tak
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#6f6760]">
          Wystąpił nieoczekiwany błąd podczas wczytywania strony. Spróbuj odświeżyć ten widok albo wróć na stronę główną.
        </p>

        {error.digest && (
          <p className="mt-4 inline-flex rounded-lg bg-[#f5f2ee] px-2.5 py-1 font-mono text-[11px] font-medium text-[#756e67]">
            Kod błędu: {error.digest}
          </p>
        )}

        <div className="mt-7 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <RotateCw className="size-4" aria-hidden="true" />
            Spróbuj ponownie
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#e5ded6] bg-[#faf8f5] px-4 text-sm font-semibold text-[#201d1a] transition-colors hover:bg-[#f2ede7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Odśwież
            </button>
            <Link
              href="/"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#e5ded6] bg-[#faf8f5] px-4 text-sm font-semibold text-[#201d1a] transition-colors hover:bg-[#f2ede7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Home className="size-4" aria-hidden="true" />
              Główna
            </Link>
          </div>
        </div>
      </div>

      <p className="mt-6 text-xs text-[#8b827a]">Yummy Rybnik</p>
    </main>
  )
}
