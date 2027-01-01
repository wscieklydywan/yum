'use client'

export type BrandExportFormat = 'png' | 'pdf'

export const BRAND_POSTER_PATH = '/identyfikacja-wizualna'
export const BRAND_POSTER_WIDTH = 1600
const MESSAGE_TYPE = 'yummy-brand-export'
const FILE_NAME = 'yummy-identyfikacja-wizualna'

type CaptureResult = { dataUrl: string; width: number; height: number }
type ExportMessage = { type: typeof MESSAGE_TYPE; id: string } & ({ ok: true; result: CaptureResult } | { ok: false; error: string })

async function waitForAssets(doc: Document) {
  const images = Array.from(doc.images)
  for (const img of images) img.loading = 'eager'
  await Promise.all(
    images.map((img) =>
      img.complete && img.naturalWidth > 0
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
            setTimeout(resolve, 8000)
          }),
    ),
  )
  await Promise.all(images.map((img) => img.decode?.().catch(() => undefined)))
  await doc.fonts?.ready
}

/** Renders the poster node to an image. Run it in a document that is exactly BRAND_POSTER_WIDTH wide. */
export async function captureBrandPoster(node: HTMLElement, format: BrandExportFormat): Promise<CaptureResult> {
  await waitForAssets(node.ownerDocument)
  const { toJpeg, toPng } = await import('html-to-image')
  const options = { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: false }
  // The first pass warms html-to-image's font and image caches; without it Safari/Chrome sometimes drop images.
  await toPng(node, { ...options, pixelRatio: 0.2 })
  const dataUrl = format === 'pdf' ? await toJpeg(node, { ...options, quality: 0.92 }) : await toPng(node, options)
  return { dataUrl, width: node.offsetWidth, height: node.offsetHeight }
}

export async function saveBrandPoster({ dataUrl, width, height }: CaptureResult, format: BrandExportFormat) {
  if (format === 'png') {
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = `${FILE_NAME}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
    return
  }
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: width > height ? 'landscape' : 'portrait', unit: 'px', format: [width, height], hotfixes: ['px_scaling'] })
  pdf.addImage(dataUrl, 'JPEG', 0, 0, width, height, undefined, 'FAST')
  pdf.setProperties({ title: 'Identyfikacja wizualna – Yummy Rybnik', author: 'Yummy Rybnik' })
  pdf.save(`${FILE_NAME}.pdf`)
}

/** Opens the poster page in an off-screen, desktop-wide iframe so the export always has the same layout. */
export function exportBrandPosterViaFrame(format: BrandExportFormat): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2)
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.style.cssText = `position:fixed;left:-${BRAND_POSTER_WIDTH * 3}px;top:0;width:${BRAND_POSTER_WIDTH}px;height:2400px;border:0;opacity:0;pointer-events:none;`
    iframe.src = `${BRAND_POSTER_PATH}?export=${format}&id=${id}`

    const cleanup = () => {
      window.removeEventListener('message', onMessage)
      clearTimeout(timer)
      iframe.remove()
    }
    const onMessage = async (event: MessageEvent<ExportMessage>) => {
      if (event.origin !== window.location.origin || event.data?.type !== MESSAGE_TYPE || event.data.id !== id) return
      cleanup()
      if (!event.data.ok) return reject(new Error(event.data.error))
      try {
        await saveBrandPoster(event.data.result, format)
        resolve()
      } catch (error) {
        reject(error)
      }
    }
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error('Przekroczono czas generowania pliku.'))
    }, 60000)

    window.addEventListener('message', onMessage)
    document.body.appendChild(iframe)
  })
}

export function postBrandExportResult(id: string, payload: { ok: true; result: CaptureResult } | { ok: false; error: string }) {
  window.parent.postMessage({ type: MESSAGE_TYPE, id, ...payload } satisfies ExportMessage, window.location.origin)
}
