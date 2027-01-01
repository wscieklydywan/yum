import type { Metadata } from 'next'
import { SiteHeader } from '@/components/yummy/site-header'
import { SiteFooter } from '@/components/yummy/site-footer'
import { ProductDialog } from '@/components/yummy/product-dialog'
import { CartSheet } from '@/components/cart/cart-sheet'
import { CateringSection } from '@/components/catering/catering-section'
import { getCachedCateringPackages } from '@/lib/public-cache'
import { packages as defaultPackages } from '@/lib/catering'

export const metadata: Metadata = {
  title: 'Catering & Boxy na imprezę',
  description: 'Zamów Party Box na dziś albo zarezerwuj Business Box i zestawy sylwestrowe na wybrany termin w Yummy Rybnik.',
  alternates: { canonical: '/catering' },
}

export default async function CateringPage() {
  const cateringPackages = await getCachedCateringPackages().catch(() =>
    defaultPackages.filter((p) => (p.status ?? 'active') !== 'hidden'),
  )
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main>
        <CateringSection packages={cateringPackages} />
      </main>
      <SiteFooter />
      <ProductDialog />
      <CartSheet />
    </div>
  )
}
