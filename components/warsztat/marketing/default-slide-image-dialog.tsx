'use client'

import { useEffect, useRef, useState } from 'react'
import { ImagePlus, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SlideImageCropper, type SlideCropResult } from './slide-image-cropper'
import type { DefaultSlideImage } from '@/lib/home-slides'

async function uploadOne(blob: Blob, name: string) {
  const form = new FormData()
  form.append('file', blob, name)
  form.append('folder', 'slides')
  const response = await fetch('/api/workshop/menu/image', { method: 'POST', body: form })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error ?? 'Nie udało się wgrać zdjęcia.')
  return result.url as string
}

export function DefaultSlideImageDialog({ open, image, onClose, onChange }: {
  open: boolean
  image: DefaultSlideImage
  onClose: () => void
  onChange: (image: DefaultSlideImage) => void
}) {
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (cropSrc) URL.revokeObjectURL(cropSrc) }, [cropSrc])

  function pickFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return void toast.error('Wybierz plik graficzny.')
    if (file.size > 25 * 1024 * 1024) return void toast.error('Zdjęcie jest za duże (maks. 25 MB).')
    setCropSrc(URL.createObjectURL(file))
  }

  async function upload({ desktop, mobile }: SlideCropResult) {
    const [desktopUrl, mobileUrl] = await Promise.all([uploadOne(desktop, 'default-slide.webp'), uploadOne(mobile, 'default-slide-mobile.webp')])
    onChange({ desktop: desktopUrl, mobile: mobileUrl })
    setCropSrc(null)
    onClose()
  }

  const close = () => {
    setCropSrc(null)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Zdjęcie slajdu domyślnego</DialogTitle>
          <DialogDescription>Slajd „Burgery Yummy” nie może być usunięty, ale możesz podmienić jego zdjęcie. Zmiana trafi na stronę po kliknięciu „Zapisz”.</DialogDescription>
        </DialogHeader>

        {cropSrc ? (
          <SlideImageCropper
            key={cropSrc}
            src={cropSrc}
            mode="cover"
            theme="dark"
            title="Burgery, które robią dzień."
            badge=""
            onCancel={() => setCropSrc(null)}
            onConfirm={upload}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="aspect-[1280/680] w-full overflow-hidden rounded-xl bg-zinc-900">
              {/* eslint-disable-next-line @next/next/no-img-element -- workshop preview of an uploaded file */}
              <img src={image?.desktop ?? '/images/hero-burger.webp'} alt="Aktualne zdjęcie slajdu domyślnego" className="size-full object-cover" />
            </div>
            <p className="text-xs text-zinc-500">{image ? 'Własne zdjęcie.' : 'Zdjęcie wbudowane (burger z bekonem).'} Lewą stronę zostaw spokojniejszą – tam leży tytuł i przycisk. JPG, PNG lub WebP – zapisze się jako WebP.</p>
            <div className="flex flex-wrap gap-2">
              <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={pickFile} aria-label="Wybierz zdjęcie slajdu domyślnego" />
              <Button type="button" onClick={() => fileRef.current?.click()}>
                <ImagePlus className="size-4" aria-hidden="true" /> Wgraj nowe zdjęcie
              </Button>
              {image && (
                <Button type="button" variant="outline" onClick={() => { onChange(null); onClose() }}>
                  <RotateCcw className="size-4" aria-hidden="true" /> Przywróć zdjęcie wbudowane
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
