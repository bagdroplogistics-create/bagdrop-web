import { Platform } from 'react-native'

// Gets a PDF from one of the website's admin PDF endpoints (LR, receipt,
// invoice…) with the admin key header, then shares or saves it.
//
// - In the phone's browser (the installed web app): uses the phone's own
//   share sheet (WhatsApp, Gmail, Files…) when the browser supports sharing
//   files, otherwise downloads the file.
// - In a native build: saves to the app's cache and opens the share sheet.
//
// Returns what happened, so the screen can say so in plain words.
export type PdfResult = 'shared' | 'downloaded' | 'cancelled'

async function errorFrom(res: Response) {
  try {
    const d = await res.json()
    if (d?.error) return String(d.error)
  } catch { /* not JSON */ }
  return `Could not get the PDF (${res.status})`
}

export async function getAdminPdf(adminKey: string, url: string, filename: string, mode: 'share' | 'download' = 'share'): Promise<PdfResult> {
  if (Platform.OS === 'web') {
    const res = await fetch(url, { headers: { 'x-admin-key': adminKey } })
    if (!res.ok) throw new Error(await errorFrom(res))
    const blob = await res.blob()

    if (mode === 'share') {
      const file = new File([blob], filename, { type: 'application/pdf' })
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: filename.replace(/\.pdf$/i, '') })
          return 'shared'
        } catch (e) {
          if ((e as { name?: string })?.name === 'AbortError') return 'cancelled'
          // e.g. the browser decided too much time passed since the tap —
          // fall through and download it instead, so nothing is lost.
        }
      }
    }

    const objectUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000)
    return 'downloaded'
  }

  const FileSystem = await import('expo-file-system')
  const Sharing = await import('expo-sharing')
  const target = `${FileSystem.cacheDirectory}${filename.replace(/[\\/:*?"<>|]/g, '')}`
  const res = await FileSystem.downloadAsync(url, target, { headers: { 'x-admin-key': adminKey } })
  if (res.status !== 200) {
    let msg = `Could not get the PDF (${res.status})`
    try {
      const d = JSON.parse(await FileSystem.readAsStringAsync(res.uri))
      if (d?.error) msg = String(d.error)
    } catch { /* not JSON */ }
    throw new Error(msg)
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(res.uri, { mimeType: 'application/pdf', dialogTitle: filename, UTI: 'com.adobe.pdf' })
    return 'shared'
  }
  return 'downloaded'
}

export function pdfResultMessage(r: PdfResult, what: string) {
  if (r === 'shared') return `${what} ready to send.`
  if (r === 'downloaded') return `${what} saved to your phone's downloads.`
  return ''
}

// Shares or saves a file made in the app itself (e.g. the Payments CSV
// export). Web only: phone share sheet where the browser can share files,
// otherwise a normal download.
export async function shareOrDownloadBlob(blob: Blob, filename: string, mode: 'share' | 'download' = 'share'): Promise<PdfResult> {
  if (Platform.OS !== 'web') throw new Error('Export works in the installed phone app.')
  if (mode === 'share') {
    const file = new File([blob], filename, { type: blob.type })
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
    if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: filename })
        return 'shared'
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return 'cancelled'
      }
    }
  }
  const objectUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objectUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 4000)
  return 'downloaded'
}
