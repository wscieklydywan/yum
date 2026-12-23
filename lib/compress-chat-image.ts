'use client'

import { CHAT_IMAGE_MAX_BYTES, CHAT_MAX_IMAGES_PER_ORDER } from '@/lib/order-chat'

const MAX_DIMENSION = 1080
const COMPACT_DIMENSION = 800
const MAX_SOURCE_BYTES = 20 * 1024 * 1024

export type CompressedChatImage = { id: string; blob: Blob; previewUrl: string }

async function decodeImage(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      }
    } catch {}
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Nie udało się odczytać zdjęcia.'))
      el.src = url
    })
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(url),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

async function encodeWebp(source: Awaited<ReturnType<typeof decodeImage>>, maxDim: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxDim / Math.max(source.width, source.height, 1))
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Przeglądarka nie obsługuje przetwarzania zdjęć.')
  ctx.imageSmoothingQuality = 'high'
  source.draw(ctx, width, height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
  if (!blob || blob.type !== 'image/webp') {
    throw new Error('Twoja przeglądarka nie obsługuje formatu WebP.')
  }
  return blob
}

const ALLOWED_IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i

/** Compresses any chosen image client-side into a lightweight WebP (<= 512 KB, stripped of EXIF). */
export async function compressChatImage(file: File): Promise<CompressedChatImage> {
  const looksLikeImage = file.type.startsWith('image/') || (!file.type && ALLOWED_IMAGE_EXT.test(file.name))
  if (!looksLikeImage) throw new Error('Wybierz plik graficzny (JPG, PNG lub WebP).')
  if (file.size === 0 || file.size > MAX_SOURCE_BYTES) throw new Error('Zdjęcie jest puste albo za duże (maks. 20 MB).')

  const decoded = await decodeImage(file)
  try {
    let blob = await encodeWebp(decoded, MAX_DIMENSION, 0.78)
    if (blob.size > 350 * 1024) blob = await encodeWebp(decoded, MAX_DIMENSION, 0.6)
    if (blob.size > CHAT_IMAGE_MAX_BYTES) blob = await encodeWebp(decoded, COMPACT_DIMENSION, 0.55)
    if (blob.size > CHAT_IMAGE_MAX_BYTES) throw new Error('Zdjęcie po kompresji jest nadal za duże.')
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      blob,
      previewUrl: URL.createObjectURL(blob),
    }
  } finally {
    decoded.cleanup()
  }
}

/** Compresses selected files up to remaining capacity and flags whether the 6-photo limit was exceeded. */
export async function prepareChatPhotos(
  files: FileList | File[],
  currentCount: number,
): Promise<{ photos: CompressedChatImage[]; limitExceeded: boolean }> {
  const picked = Array.from(files)
  const remaining = Math.max(0, CHAT_MAX_IMAGES_PER_ORDER - currentCount)
  const limitExceeded = picked.length > remaining
  const photos: CompressedChatImage[] = []
  for (const file of picked.slice(0, remaining)) {
    photos.push(await compressChatImage(file))
  }
  return { photos, limitExceeded }
}

/** Uploads compressed chat photos one by one and returns their stored filenames. */
export async function uploadChatImages(
  orderId: string,
  photos: CompressedChatImage[],
  authHeaders: Record<string, string>,
  asCustomer = false,
): Promise<string[]> {
  const uploaded: string[] = []
  for (const photo of photos) {
    const form = new FormData()
    form.append('file', photo.blob, 'photo.webp')
    const response = await fetch(`/api/chat/${orderId}/image${asCustomer ? '?as=customer' : ''}`, {
      method: 'POST',
      headers: authHeaders,
      body: form,
    }).catch(() => null)
    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as { error?: string } | null
      throw new Error(data?.error ?? 'Nie udało się wysłać zdjęcia.')
    }
    const { file } = (await response.json()) as { file: string }
    uploaded.push(file)
  }
  return uploaded
}
