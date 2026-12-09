'use client'

import Image, { type ImageProps } from 'next/image'
import { useState, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'

const edgeColorCache = new Map<string, string>()

// Feathers every edge so the photo's own backdrop dissolves into the sampled tile colour instead of showing a hard rectangle.
const EDGE_FADE: CSSProperties = {
  maskImage: 'linear-gradient(to right, transparent, #000 7%, #000 93%, transparent), linear-gradient(to bottom, transparent, #000 7%, #000 93%, transparent)',
  maskComposite: 'intersect',
  WebkitMaskImage: 'linear-gradient(to right, transparent, #000 7%, #000 93%, transparent), linear-gradient(to bottom, transparent, #000 7%, #000 93%, transparent)',
  WebkitMaskComposite: 'source-in',
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

function sampleEdgeColor(img: HTMLImageElement) {
  const width = 40
  const height = 30
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)
  const r: number[] = []
  const g: number[] = []
  const b: number[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x > 1 && x < width - 2 && y > 1 && y < height - 2) continue
      const i = (y * width + x) * 4
      if (data[i + 3] < 200) continue
      r.push(data[i])
      g.push(data[i + 1])
      b.push(data[i + 2])
    }
  }
  if (!r.length) return null
  return `rgb(${median(r)} ${median(g)} ${median(b)})`
}

type ProductPhotoProps = Omit<ImageProps, 'src' | 'fill' | 'onLoad'> & {
  src?: string | null
  tileClassName?: string
  fallbackColor?: string
}

export function ProductPhoto({ src, alt, className, tileClassName, fallbackColor = 'var(--cream)', ...props }: ProductPhotoProps) {
  const imageSrc = src || '/placeholder.svg'
  const [color, setColor] = useState(() => edgeColorCache.get(imageSrc) ?? null)

  const applyEdgeColor = (img: HTMLImageElement) => {
    const cached = edgeColorCache.get(imageSrc)
    if (cached) {
      setColor(cached)
      return
    }
    try {
      const sampled = sampleEdgeColor(img)
      if (!sampled) return
      edgeColorCache.set(imageSrc, sampled)
      setColor(sampled)
    } catch {
      // A canvas tainted by a non-CORS image cannot be read; keep the fallback tile colour.
    }
  }

  return (
    <span
      data-product-photo=""
      className={cn('absolute inset-0 transition-colors duration-500', tileClassName)}
      style={{ backgroundColor: color ?? fallbackColor }}
    >
      <Image
        {...props}
        ref={(img) => {
          // The image can finish loading before hydration, in which case onLoad never fires.
          if (img?.complete && img.naturalWidth > 0 && !color) applyEdgeColor(img)
        }}
        src={imageSrc}
        alt={alt}
        crossOrigin="anonymous"
        fill
        className={cn('object-contain', className)}
        style={EDGE_FADE}
        onLoad={(event) => applyEdgeColor(event.currentTarget)}
      />
    </span>
  )
}
