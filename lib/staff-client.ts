'use client'
// BAGDROP — field staff browser helper. Adds the staff member's own Supabase
// session token to every call. The server re-checks it on every request; nothing
// here is a security boundary.
import { supabaseBrowser } from '@/lib/supabase-browser'

export class StaffApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

export async function staffApi<T>(path: string, init: Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit } = {}): Promise<T> {
  const { data } = await supabaseBrowser.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new StaffApiError('Your session has ended. Please sign in again.', 401)

  const { json, body, ...rest } = init
  const headers = new Headers(rest.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (json !== undefined) headers.set('Content-Type', 'application/json')

  let res: Response
  try {
    res = await fetch(path, { ...rest, headers, cache: 'no-store', body: json !== undefined ? JSON.stringify(json) : body })
  } catch {
    throw new StaffApiError('No connection. Please check your internet and try again.', 0)
  }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new StaffApiError((out as { error?: string }).error ?? 'Something went wrong. Please try again.', res.status)
  return out as T
}

/** Shrinks a phone photo to ~1600px JPEG so uploads work on weak mobile data. */
export async function compressPhoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob: Blob | null = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.8))
    return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file
  } catch { return file }
}
