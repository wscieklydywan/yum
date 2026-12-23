import Image from 'next/image'
import { cn } from '@/lib/utils'

const filters = {
  red: undefined,
  black: 'brightness(0)',
  white: 'brightness(0) invert(1)',
} as const

export type LogoVariant = keyof typeof filters

const cityColor: Record<LogoVariant, string> = {
  red: 'text-current',
  black: 'text-[#141110]',
  white: 'text-white',
}

export function BrandLogo({ variant, className, cityClassName = 'text-[7px]' }: { variant: LogoVariant; className?: string; cityClassName?: string }) {
  return (
    <span className={cn('flex flex-col items-center', className)}>
      <Image
        src="/images/yummy-logo.webp"
        alt="Yummy"
        width={812}
        height={484}
        className="h-auto w-full"
        style={{ filter: filters[variant] }}
      />
      <span className={cn('mt-1 pl-[0.45em] font-bold uppercase tracking-[0.45em]', cityColor[variant], cityClassName)}>Rybnik</span>
    </span>
  )
}
