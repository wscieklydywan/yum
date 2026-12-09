import type { Product } from './menu'
import type { PublicReward } from './loyalty-public'

export type RewardContentLine = {
  name: string
  quantity: number
  image?: string
  /** Real menu items the customer can pick instead (same category, not more expensive). */
  alternatives: string[]
}

const isJunior = (name: string) => /junior/i.test(name)

export const doubleVariantOf = (product: Product) => product.variants?.find((variant) => variant.name.trim().toUpperCase() === 'DOUBLE')
export const singleVariantOf = (product: Product) => product.variants?.find((variant) => variant.name.trim().toUpperCase() === 'SINGLE')

/** Burgers that can be upgraded with the DOUBLE coupon. */
export function doubleEligibleBurgers(products: Product[]) {
  return products.filter((product) => product.category === 'burgery' && doubleVariantOf(product) && singleVariantOf(product))
}

function alternativesFor(base: Product, products: Product[]) {
  return products
    .filter((product) =>
      product.id !== base.id &&
      product.category === base.category &&
      product.price <= base.price + 0.001 &&
      isJunior(product.name) === isJunior(base.name),
    )
    .map((product) => product.name)
}

/** What the reward contains, resolved to real menu product names. */
export function rewardContents(reward: PublicReward, products: Product[]): RewardContentLine[] {
  const byId = new Map(products.map((product) => [product.id, product]))
  return (reward.items ?? []).map((item) => {
    const product = item.product_id ? byId.get(item.product_id) : undefined
    if (!product) {
      if (reward.key === 'double') {
        return { name: item.name, quantity: item.quantity, alternatives: doubleEligibleBurgers(products).map((burger) => burger.name) }
      }
      return { name: item.name, quantity: item.quantity, alternatives: [] }
    }
    return {
      name: product.name,
      quantity: item.quantity,
      image: product.image || undefined,
      alternatives: item.choice ? alternativesFor(product, products) : [],
    }
  })
}

export function formatStars(value: number) {
  return value.toLocaleString('pl-PL')
}
