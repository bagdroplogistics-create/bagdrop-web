import { Platform } from 'react-native'

// In-app preview of the website's admin PDFs (LR, bag labels).
//
// Phone browsers can't show a PDF inside a page reliably (Android Chrome
// downloads it, iPhone shows only the first page), so the app draws each PDF
// page to a picture with pdf.js and shows the pictures. pdf.js is served from
// this app's own /pdfjs folder (public/pdfjs, pdfjs-dist 3.11.174 legacy
// build) and is only loaded the first time someone opens a preview.
//
// Only the web build (the installed phone app) can preview. A native build
// falls back to sharing the PDF.

export interface PreviewPage {
  uri: string
  width: number
  height: number
}

type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string }
  getDocument: (src: Record<string, unknown>) => { promise: Promise<PdfDoc> }
}
type PdfDoc = {
  numPages: number
  getPage: (n: number) => Promise<PdfPage>
  destroy: () => Promise<void>
}
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number }
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> }
  cleanup: () => void
}

export const canPreviewPdf = Platform.OS === 'web'

let loading: Promise<PdfJs> | null = null

function loadPdfJs(): Promise<PdfJs> {
  const w = window as unknown as { pdfjsLib?: PdfJs }
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib)
  if (loading) return loading
  loading = new Promise<PdfJs>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = '/pdfjs/pdf.min.js'
    s.async = true
    s.onload = () => {
      const lib = (window as unknown as { pdfjsLib?: PdfJs }).pdfjsLib
      if (!lib) { loading = null; reject(new Error('Could not start the preview.')); return }
      lib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js'
      resolve(lib)
    }
    s.onerror = () => { loading = null; reject(new Error('Could not load the preview. Check the internet and try again.')) }
    document.head.appendChild(s)
  })
  return loading
}

async function errorFrom(res: Response) {
  try {
    const d = await res.json()
    if (d?.error) return String(d.error)
  } catch { /* not JSON */ }
  return `Could not get the PDF (${res.status})`
}

// Fetches the PDF with the admin key and turns every page into a picture.
// onPage is called as each page is ready, so long label sets show up page by
// page instead of all at the end.
export async function renderPdfPreview(
  adminKey: string,
  url: string,
  onPage: (page: PreviewPage, index: number, total: number) => void,
  isCancelled: () => boolean = () => false,
): Promise<number> {
  if (!canPreviewPdf) throw new Error('Preview works in the installed phone app. Use Share or Download here.')

  const [lib, res] = await Promise.all([
    loadPdfJs(),
    fetch(url, { headers: { 'x-admin-key': adminKey }, cache: 'no-store' }),
  ])
  if (!res.ok) throw new Error(await errorFrom(res))
  const data = new Uint8Array(await res.arrayBuffer())

  const doc = await lib.getDocument({
    data,
    isEvalSupported: false,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  }).promise

  try {
    const total = doc.numPages
    // Sharp enough to read the small print when zoomed, small enough that a
    // 40-bag label set doesn't run a phone out of memory.
    const targetWidth = total > 10 ? 1000 : 1400
    for (let n = 1; n <= total; n++) {
      if (isCancelled()) break
      const page = await doc.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: targetWidth / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('This phone could not draw the preview.')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      const uri = canvas.toDataURL('image/jpeg', 0.88)
      page.cleanup()
      canvas.width = 0; canvas.height = 0
      if (isCancelled()) break
      onPage({ uri, width: viewport.width, height: viewport.height }, n - 1, total)
    }
    return total
  } finally {
    doc.destroy().catch(() => {})
  }
}
