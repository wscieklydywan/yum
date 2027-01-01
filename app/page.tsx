import { SiteHeader } from '@/components/yummy/site-header'
import { CateringAnnouncementBar } from '@/components/catering/catering-announcement-bar'
import { Hero } from '@/components/yummy/hero'
import { Features } from '@/components/yummy/features'
import { MenuSection } from '@/components/yummy/menu-section'
import { Promotions } from '@/components/yummy/promotions'
import { Ingredients } from '@/components/yummy/ingredients'
import { YummyClub } from '@/components/yummy/yummy-club'
import { Ordering } from '@/components/yummy/ordering'
import { Faq } from '@/components/yummy/faq'
import { SiteFooter } from '@/components/yummy/site-footer'
import { ProductDialog } from '@/components/yummy/product-dialog'
import { CartSheet } from '@/components/cart/cart-sheet'
import { GuestOrderTracking } from '@/components/complaints/guest-order-tracking'
import { AdventCalendarBubble } from '@/components/yummy/advent-calendar'
import { HomeFarewell } from '@/components/yummy/home-farewell'
import { BackNavigationScrollReset } from '@/components/yummy/back-navigation-scroll-reset'
import { getOrderableMenu } from '@/lib/orderable-menu'
import { getCachedMenuCategories } from '@/lib/menu-categories-server'
import { jsonLd, restaurantSchema } from '@/lib/seo'
import { getPublicInfo, siteFacts } from '@/lib/public-info'

// Startup animation (components/yummy/home-farewell.tsx). Set to true to bring it back;
// to remove it for good, delete this flag, its usage below and the component file.
const SHOW_HOME_FAREWELL = false

async function loadMenu() {
  try {
    const menu = await getOrderableMenu()
    if (!menu) return { all: [], orderable: undefined }
    return { all: menu.catalog, orderable: menu.catalog.filter(menu.isOrderable) }
  } catch {
    return { all: [], orderable: undefined }
  }
}

async function loadCategories() {
  try {
    return await getCachedMenuCategories()
  } catch {
    return undefined
  }
}

export default async function Page() {
  const [{ all: menu, orderable }, info, categories] = await Promise.all([loadMenu(), getPublicInfo(), loadCategories()])

  return (
    <div id="top" className="min-h-dvh scroll-mt-0">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(restaurantSchema(menu, siteFacts(info))) }} />
      <BackNavigationScrollReset />
      <CateringAnnouncementBar />
      <SiteHeader />
      <main>
        <GuestOrderTracking />
        <Hero />
        <Features />
        <MenuSection initialCategories={categories} initialProducts={orderable} />
        <Promotions />
        <Ingredients />
        <YummyClub />
        <Ordering />
        <Faq />
      </main>
      <SiteFooter />
      <ProductDialog />
      <CartSheet />
      <AdventCalendarBubble />
      {SHOW_HOME_FAREWELL && <HomeFarewell />}
    </div>
  )
}
