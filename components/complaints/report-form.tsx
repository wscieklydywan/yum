'use client'

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { toast } from 'sonner'
import { ImagePlus } from 'lucide-react'
import { PhotoAttachmentStrip } from '@/components/chat/chat-photo'
import { useAutoResizeTextarea } from '@/lib/use-auto-resize-textarea'
import { prepareChatPhotos, uploadChatImages, type CompressedChatImage } from '@/lib/compress-chat-image'
import { CHAT_MAX_IMAGES_PER_ORDER, CHAT_TEXT_MAX } from '@/lib/order-chat'
import { COMPLAINT_CATEGORIES, type ComplaintCategory, type CustomerComplaint } from '@/lib/order-complaints'
import { complaintKey, orderAuthHeaders, readError } from '@/lib/order-complaints-client'
import { cn } from '@/lib/utils'

const fieldClass = 'min-h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-base text-zinc-900 outline-none placeholder:text-zinc-400 focus-visible:border-zinc-400 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-primary/20 sm:text-sm'

/** Complaint submission form shared between the post-delivery Help dialog and inside OrderChatPanel. */
export function ReportForm({ orderId, guest = false, asCustomer = false, onDone }: {
  orderId: string
  guest?: boolean
  asCustomer?: boolean
  onDone: (complaint: CustomerComplaint) => void
}) {
  const [category, setCategory] = useState<ComplaintCategory | null>(null)
  const [body, setBody] = useState('')
  const [contact, setContact] = useState({ name: '', phone: '', email: '' })
  const [photos, setPhotos] = useState<CompressedChatImage[]>([])
  const [compressing, setCompressing] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const photosRef = useRef<CompressedChatImage[]>([])
  photosRef.current = photos
  useAutoResizeTextarea(bodyRef, body, 192)

  useEffect(() => {
    return () => {
      for (const item of photosRef.current) URL.revokeObjectURL(item.previewUrl)
    }
  }, [])

  const removePhoto = (id: string) => {
    setPhotos((current) => {
      const target = current.find((item) => item.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return current.filter((item) => item.id !== id)
    })
  }

  const openPhotoPicker = () => {
    if (photos.length >= CHAT_MAX_IMAGES_PER_ORDER) {
      toast.info(`Możesz załączyć maksymalnie ${CHAT_MAX_IMAGES_PER_ORDER} zdjęć.`)
      return
    }
    fileInputRef.current?.click()
  }

  const onSelectPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!picked.length) return
    setCompressing(true)
    setError(null)
    try {
      const { photos: next, limitExceeded } = await prepareChatPhotos(picked, photos.length)
      if (next.length) setPhotos((current) => [...current, ...next])
      if (limitExceeded) toast.info(`Możesz załączyć maksymalnie ${CHAT_MAX_IMAGES_PER_ORDER} zdjęć.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się przygotować zdjęcia.')
    } finally {
      setCompressing(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending || compressing) return
    if (!category) { setError('Wybierz, co było nie tak.'); return }
    setPending(true)
    setError(null)

    let imageFiles: string[] = []
    if (photos.length) {
      try {
        imageFiles = await uploadChatImages(orderId, photos, orderAuthHeaders(orderId), asCustomer)
      } catch (err) {
        setPending(false)
        setError(err instanceof Error ? err.message : 'Nie udało się wysłać zdjęć.')
        return
      }
    }

    const response = await fetch(complaintKey(orderId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...orderAuthHeaders(orderId) },
      body: JSON.stringify({ category, body, ...(imageFiles.length ? { images: imageFiles } : {}), ...(guest ? contact : {}) }),
    }).catch(() => null)
    setPending(false)
    if (!response?.ok) { setError(await readError(response)); return }
    const { complaint } = (await response.json()) as { complaint: CustomerComplaint }
    toast.success('Zgłoszenie wysłane. Odpowiemy w czacie zamówienia.')
    onDone(complaint)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-xs font-bold uppercase tracking-wide text-zinc-500">Co się stało?</legend>
        <div className="flex flex-wrap gap-1.5">
          {COMPLAINT_CATEGORIES.map((item) => (
            <label key={item.value} className={cn('inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 text-xs font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary', category === item.value ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100')}>
              <input type="radio" name="category" value={item.value} checked={category === item.value} onChange={() => setCategory(item.value)} className="sr-only" />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`complaint-body-${orderId}`} className="text-xs font-bold uppercase tracking-wide text-zinc-500">Krótki opis</label>
        <textarea
          ref={bodyRef}
          id={`complaint-body-${orderId}`}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={3}
          maxLength={CHAT_TEXT_MAX}
          required
          minLength={5}
          placeholder="Np. zabrakło frytek albo sosu w zestawie"
          className={cn(fieldClass, 'min-h-[84px] max-h-48 resize-none leading-relaxed')}
        />
      </div>

      <div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
          onChange={onSelectPhotos}
          className="sr-only"
          aria-hidden="true"
        />
        {photos.length > 0 ? (
          <PhotoAttachmentStrip
            photos={photos}
            disabled={pending || compressing}
            onRemove={removePhoto}
            onAddMore={openPhotoPicker}
          />
        ) : (
          <button
            type="button"
            disabled={compressing || pending}
            onClick={openPhotoPicker}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 px-3 text-xs font-semibold text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <ImagePlus className="size-4 text-zinc-500" aria-hidden="true" />
            <span>{compressing ? 'Dodawanie zdjęć…' : 'Dodaj zdjęcia'}</span>
          </button>
        )}
      </div>

      {guest && (
        <fieldset className="flex flex-col gap-2.5 border-t border-zinc-100 pt-2.5">
          <legend className="mb-1 text-pretty text-xs leading-relaxed text-zinc-500">Podaj kontakt, żebyśmy mogli odpisać w sprawie zgłoszenia.</legend>
          <div className="flex flex-col gap-1">
            <label htmlFor={`complaint-name-${orderId}`} className="text-xs font-semibold text-zinc-700">Imię</label>
            <input id={`complaint-name-${orderId}`} value={contact.name} onChange={(event) => setContact({ ...contact, name: event.target.value })} required autoComplete="given-name" maxLength={80} className={fieldClass} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`complaint-phone-${orderId}`} className="text-xs font-semibold text-zinc-700">Telefon</label>
            <input id={`complaint-phone-${orderId}`} type="tel" value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })} required autoComplete="tel" maxLength={20} className={fieldClass} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`complaint-email-${orderId}`} className="text-xs font-semibold text-zinc-700">E-mail</label>
            <input id={`complaint-email-${orderId}`} type="email" value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} required autoComplete="email" maxLength={120} className={fieldClass} />
          </div>
        </fieldset>
      )}

      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}
      <button type="submit" disabled={pending || compressing} className="min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50">
        {pending ? 'Wysyłanie…' : 'Wyślij zgłoszenie'}
      </button>
    </form>
  )
}
