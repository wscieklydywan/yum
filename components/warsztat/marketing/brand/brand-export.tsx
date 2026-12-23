'use client'

import { useEffect, useState } from 'react'
import { FileDown, ImageDown, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { captureBrandPoster, exportBrandPosterViaFrame, postBrandExportResult, type BrandExportFormat } from '@/lib/brand-export'

export function BrandExportButtons({ className }: { className?: string }) {
  const [busy, setBusy] = useState<BrandExportFormat | null>(null)

  const run = async (format: BrandExportFormat) => {
    if (busy) return
    setBusy(format)
    const toastId = toast.loading(format === 'pdf' ? 'Przygotowuję PDF…' : 'Przygotowuję obrazek…')
    try {
      await exportBrandPosterViaFrame(format)
      toast.success(format === 'pdf' ? 'PDF pobrany' : 'Obrazek PNG pobrany', { id: toastId })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Nie udało się wygenerować pliku.', { id: toastId })
    } finally {
      setBusy(null)
    }
  }

  const base = 'inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition-colors disabled:cursor-wait disabled:opacity-60'
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <button type="button" onClick={() => run('png')} disabled={busy !== null} className={cn(base, 'border border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50')}>
        {busy === 'png' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ImageDown className="size-4" aria-hidden="true" />}
        Pobierz PNG
      </button>
      <button type="button" onClick={() => run('pdf')} disabled={busy !== null} className={cn(base, 'bg-[#d71f16] text-white hover:bg-[#b81912]')}>
        {busy === 'pdf' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />}
        Pobierz PDF
      </button>
    </div>
  )
}

/** Active only when the poster page is loaded inside the export iframe (`?export=png|pdf&id=…`). */
export function BrandPosterExportRunner({ targetId }: { targetId: string }) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const format = params.get('export')
    const id = params.get('id')
    if ((format !== 'png' && format !== 'pdf') || !id || window.parent === window) return
    const node = document.getElementById(targetId)
    if (!node) return postBrandExportResult(id, { ok: false, error: 'Nie znaleziono plakatu.' })
    captureBrandPoster(node, format)
      .then((result) => postBrandExportResult(id, { ok: true, result }))
      .catch((error) => postBrandExportResult(id, { ok: false, error: error instanceof Error ? error.message : 'Błąd eksportu.' }))
  }, [targetId])
  return null
}
