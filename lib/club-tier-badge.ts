import type { ClubTier } from '@/lib/loyalty'

export const tierBadge: Record<ClubTier['name'], string> = {
  Fan: 'bg-[#f6e4d6] text-[#7a3f1d]',
  'Srebrny Fan': 'bg-zinc-100 text-[#3f4852]',
  'Złoty Fan': 'bg-[#fcefc8] text-[#7a5205]',
}

/** Card surface for an attached member: frame, background, hover, icon disc and icon in the tier colour. */
export const tierCard: Record<ClubTier['name'], { card: string; hover: string; disc: string; icon: string; accent: string }> = {
  Fan: { card: 'border-[#c98a5e]/40 bg-[#fbf1ea]', hover: 'hover:bg-[#f6e4d6]', disc: 'bg-[#e9c3a6]/50', icon: 'fill-[#d9976a] text-[#9a5329]', accent: 'text-[#9a5329]' },
  'Srebrny Fan': { card: 'border-zinc-300 bg-zinc-50', hover: 'hover:bg-zinc-100', disc: 'bg-zinc-200', icon: 'fill-zinc-300 text-zinc-500', accent: 'text-zinc-600' },
  'Złoty Fan': { card: 'border-[#e0a21f]/40 bg-[#fdf6e7]', hover: 'hover:bg-[#f9ebc9]', disc: 'bg-[#f5c242]/30', icon: 'fill-[#f5c242] text-[#d99a0b]', accent: 'text-[#b7811a]' },
}
