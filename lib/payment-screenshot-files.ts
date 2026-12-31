// Browser-side helpers for picking payment screenshots (Booking Workflow proof
// card and the Payments page's Edit payment window). No server imports here.

export const SCREENSHOT_ACCEPT = 'image/jpeg,image/jpg,image/png,image/webp,image/heic,image/heif,application/pdf'
const ALLOWED_TYPES = new Set(SCREENSHOT_ACCEPT.split(','))
export const MAX_SCREENSHOTS = 10
const MAX_FILE_BYTES = 10 * 1024 * 1024

// Vercel refuses a request body over 4.5 MB before our route ever runs, so
// everything sent in one request has to stay below that, with room for the
// form fields around the files.
export const MAX_REQUEST_BYTES = 4 * 1024 * 1024

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified

/** Adds newly picked files to the ones already picked. Never drops the earlier ones. */
export function addScreenshots(current: File[], picked: File[], max = MAX_SCREENSHOTS): { files: File[]; error: string } {
  const files = [...current]
  let error = ''
  for (const f of picked) {
    if (files.some(x => sameFile(x, f))) continue
    if (files.length >= max) { error = max > 0 ? `You can add up to ${max} more file${max === 1 ? '' : 's'} here.` : `This payment already has ${MAX_SCREENSHOTS} files.`; break }
    if (!ALLOWED_TYPES.has(f.type)) { error = `${f.name}: use a JPG, PNG, WEBP or HEIC picture, or a PDF.`; continue }
    if (f.size > MAX_FILE_BYTES) { error = `${f.name}: file too large (max 10MB).`; continue }
    files.push(f)
  }
  return { files, error }
}

async function shrinkImage(file: File): Promise<File> {
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.fillStyle = '#fff' // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.85))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file // unreadable picture: send it as it is
  }
}

const totalBytes = (files: File[]) => files.reduce((s, f) => s + f.size, 0)

/**
 * Makes a set of files small enough to send in one request. Leaves them alone when they
 * already fit; otherwise shrinks the pictures. Throws a plain message if they still don't fit.
 */
export async function fitForUpload(files: File[]): Promise<File[]> {
  if (totalBytes(files) <= MAX_REQUEST_BYTES) return files
  const out: File[] = []
  for (const f of files) out.push(await shrinkImage(f))
  if (totalBytes(out) > MAX_REQUEST_BYTES) {
    throw new Error(files.length > 1
      ? 'These files are too large to send together (4MB in total). Upload one now, then add the others.'
      : `${files[0].name} is too large to upload (max 4MB for a PDF or HEIC file). Send a smaller copy.`)
  }
  return out
}
