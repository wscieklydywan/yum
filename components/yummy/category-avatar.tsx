import { Coffee, CookingPot, CupSoda, Drumstick, Hamburger, IceCreamCone, Leaf, Package, Popcorn, Salad, UtensilsCrossed } from 'lucide-react'
import { CategoryIcon } from '@/components/warsztat/category-icon'
import type { Category, MenuCategory } from '@/lib/menu'
import { cn } from '@/lib/utils'

const CATEGORY_ICON_RULES: [RegExp, typeof Hamburger][] = [
  [/burger|junior|dublet|wrap|hot-dog/, Hamburger],
  [/zestaw|box/, Package],
  [/kurczak|chicken|nugget/, Drumstick],
  [/fryt|dodatk/, Popcorn],
  [/sos|dip/, CookingPot],
  [/sa-atk|salat/, Salad],
  [/vege/, Leaf],
  [/milkshake|deser|pychotk/, IceCreamCone],
  [/cafe|kaw/, Coffee],
  [/napoj/, CupSoda],
]

function fallbackCategoryIcon(id: Category) {
  return CATEGORY_ICON_RULES.find(([pattern]) => pattern.test(id))?.[1] ?? UtensilsCrossed
}

export function CategoryAvatar({
  category,
  active,
  size = 'md',
  tone = 'soft',
}: {
  category: MenuCategory
  active: boolean
  size?: 'sm' | 'md'
  tone?: 'soft' | 'solid'
}) {
  const sizeClass = size === 'sm' ? 'size-7 sm:size-8' : 'size-10'
  const iconClass = size === 'sm' ? 'size-4' : 'size-6'
  const ringClass =
    tone === 'solid'
      ? active
        ? 'ring-2 ring-white/45 transition-shadow duration-200'
        : 'ring-1 ring-border/70 transition-shadow duration-200'
      : active
        ? 'ring-2 ring-primary ring-offset-2 ring-offset-background transition-shadow duration-200'
        : 'ring-2 ring-transparent transition-shadow duration-200'

  if (category.image) {
    return <CategoryIcon image={category.image} className={cn(sizeClass, ringClass)} />
  }

  const Icon = fallbackCategoryIcon(category.id)
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-full',
        sizeClass,
        ringClass,
        tone === 'solid'
          ? active
            ? 'bg-white/20 text-primary-foreground'
            : 'bg-muted text-foreground/80'
          : active
            ? 'bg-primary text-primary-foreground'
            : 'bg-card text-foreground shadow-sm',
      )}
    >
      <Icon className={iconClass} />
    </span>
  )
}
