'use client'

import Image, { type ImageProps } from 'next/image'
import { useState, type CSSProperties } from 'react'
import { UtensilsCrossed } from 'lucide-react'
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

export function ProductPhoto({ src, alt, className, tileClassName, fallbackColor = 'var(--cream)', onError, ...props }: ProductPhotoProps) {
  const imageSrc = src || '/placeholder.svg'
  const [corsDisabledSrc, setCorsDisabledSrc] = useState<string | null>(null)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [sampled, setSampled] = useState<{ src: string; value: string } | null>(() => {
    const cached = edgeColorCache.get(imageSrc)
    return cached ? { src: imageSrc, value: cached } : null
  })

  const corsDisabled = corsDisabledSrc === imageSrc
  const failed = failedSrc === imageSrc
  const color = sampled?.src === imageSrc ? sampled.value : (edgeColorCache.get(imageSrc) ?? null)

  const applyEdgeColor = (img: HTMLImageElement) => {
    if (corsDisabled) return
    const cached = edgeColorCache.get(imageSrc)
    if (cached) {
      if (color !== cached) setSampled({ src: imageSrc, value: cached })
      return
    }
    try {
      const value = sampleEdgeColor(img)
      if (!value) return
      edgeColorCache.set(imageSrc, value)
      setSampled({ src: imageSrc, value })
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
      {failed ? (
        <span aria-hidden="true" className="grid size-full place-items-center text-muted-foreground/45">
          <UtensilsCrossed className="size-8" strokeWidth={1.6} />
        </span>
      ) : (
        <Image
          {...props}
          key={corsDisabled ? `${imageSrc}:nocors` : `${imageSrc}:cors`}
          ref={(img) => {
            // The image can finish loading before hydration, in which case onLoad never fires.
            if (img?.complete && img.naturalWidth > 0 && !color) applyEdgeColor(img)
          }}
          src={imageSrc}
          alt={alt}
          crossOrigin={corsDisabled ? undefined : 'anonymous'}
          fill
          className={cn('object-contain', className)}
          style={EDGE_FADE}
          onLoad={(event) => applyEdgeColor(event.currentTarget)}
          onError={(event) => {
            // If a cached non-CORS/opaque response caused crossOrigin="anonymous" to fail, retry without CORS so the photo still renders.
            if (!corsDisabled && imageSrc !== '/placeholder.svg') {
              setCorsDisabledSrc(imageSrc)
              return
            }
            setFailedSrc(imageSrc)
            onError?.(event)
          }}
        />
      )}
    </span>
  )
}
