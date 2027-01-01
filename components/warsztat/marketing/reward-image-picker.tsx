'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import { toast } from 'sonner'
import { ImagePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MenuImageCropper } from '../menu-editor/menu-image-cropper'

export function RewardImagePicker({ id, image, label, onChange }: { id: string; image: string; label: string; onChange: (url: string) => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [cropSrc, setCropSrc] = useState<string | null>(null)

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return void toast.error('Wybierz plik graficzny.')
    if (file.size > 25 * 1024 * 1024) return void toast.error('Zdjęcie jest za duże (maks. 25 MB).')
    setCropSrc(URL.createObjectURL(file))
  }

  async function uploadCropped(blob: Blob) {
    const form = new FormData()
    form.append('file', blob, 'reward.webp')
    form.append('folder', 'rewards')
    const response = await fetch('/api/workshop/menu/image', { method: 'POST', body: form })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error ?? 'Nie udało się wgrać zdjęcia.')
    onChange(result.url)
    setCropSrc(null)
    toast.success(`Zdjęcie wgrane (${Math.round(blob.size / 1024)} KB, WebP) – pamiętaj o zapisie`)
  }

  if (cropSrc) return <MenuImageCropper src={cropSrc} onCancel={() => setCropSrc(null)} onConfirm={uploadCropped} />

  return (
    <div className="flex items-center gap-3">
      <div className="h-16 w-[5.33rem] shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt={`Zdjęcie kuponu ${label}`} className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-zinc-400"><ImagePlus className="size-5" aria-hidden="true" /></div>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()} aria-controls={id}>
          <ImagePlus className="size-3.5" aria-hidden="true" />
          {image ? 'Zmień zdjęcie' : 'Wybierz zdjęcie'}
        </Button>
        {image && <Button type="button" size="sm" variant="ghost" className="text-zinc-500" onClick={() => onChange('')}>Usuń zdjęcie</Button>}
      </div>
      <input id={id} ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={pickFile} aria-label={`Plik zdjęcia kuponu ${label}`} />
    </div>
  )
}
