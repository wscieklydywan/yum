import type { Metadata } from 'next'
import { ClubPageHeader } from '@/components/club/club-page-header'
import { CateringSection } from '@/components/catering/catering-section'
import { ProductDialog } from '@/components/yummy/product-dialog'
import { CartSheet } from '@/components/cart/cart-sheet'
import { getCachedCateringPackages } from '@/lib/public-cache'
import { packages as defaultPackages } from '@/lib/catering'

export const metadata: Metadata = {
  title: 'Catering w Yummy Club',
  description: 'Zamów Party Box na dziś albo zarezerwuj Business Box bezpośrednio w aplikacji Yummy Club.',
  alternates: { canonical: '/catering' },
}

export default async function YummyClubCateringPage() {
  const cateringPackages = await getCachedCateringPackages().catch(() =>
    defaultPackages.filter((p) => (p.status ?? 'active') !== 'hidden'),
  )

  return (
    <div id="club-scroll" className="min-h-svh bg-background">
      <ClubPageHeader backHref="/yummy-club" showCart showCateringBar={false} />
      <main>
        <CateringSection packages={cateringPackages} />
      </main>
      <ProductDialog />
      <CartSheet />
    </div>
  )
}
