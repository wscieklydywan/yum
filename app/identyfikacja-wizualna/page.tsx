import type { Metadata } from 'next'
import { BrandIdentityContent } from '@/components/warsztat/marketing/brand/brand-identity'
import { BrandExportButtons, BrandPosterExportRunner } from '@/components/warsztat/marketing/brand/brand-export'

export const metadata: Metadata = {
  title: 'Identyfikacja wizualna – Yummy Rybnik',
  robots: { index: false, follow: false },
}

export default function BrandPosterPage() {
  return (
    <main className="min-h-screen overflow-x-auto bg-white">
      <div className="mx-auto flex w-[1600px] justify-end px-10 pt-6">
        <BrandExportButtons />
      </div>
      <div id="brand-poster" className="mx-auto w-[1600px] bg-white p-10">
        <BrandIdentityContent />
      </div>
      <BrandPosterExportRunner targetId="brand-poster" />
    </main>
  )
}
