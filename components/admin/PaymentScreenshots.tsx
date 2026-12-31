'use client'

import { useEffect, useState } from 'react'
import { FileText, Paperclip, Upload, X } from 'lucide-react'
import { addScreenshots, MAX_SCREENSHOTS, SCREENSHOT_ACCEPT } from '@/lib/payment-screenshot-files'

function fmtBytes(n: number) { return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB` }

function PickedThumb({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file.type.startsWith('image/')) return
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt="" className="h-9 w-9 shrink-0 rounded border border-gray-200 bg-white object-cover" />
    : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-gray-200 bg-white text-gray-400"><FileText className="h-4 w-4" /></span>
}

/** One "Choose files" field that takes several files and keeps earlier picks when used again. */
export function ScreenshotPicker({ files, onChange, max = MAX_SCREENSHOTS, disabled }: {
  files: File[]; onChange: (files: File[]) => void; max?: number; disabled?: boolean
}) {
  const [err, setErr] = useState('')
  return (
    <div>
      <label className={`relative flex flex-wrap items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-300 bg-white px-3 py-3 text-xs font-semibold text-gray-700 ${disabled ? 'opacity-50' : 'cursor-pointer hover:border-orange-400 hover:bg-orange-50/50'}`}>
        <Upload className="h-4 w-4 shrink-0" />
        {files.length > 0 ? 'Choose more files' : 'Choose files'}
        <span className="font-normal text-gray-500">one or several · JPG, PNG, PDF</span>
        <input type="file" multiple className="sr-only" accept={SCREENSHOT_ACCEPT} disabled={disabled}
          onChange={e => {
            const r = addScreenshots(files, Array.from(e.target.files ?? []), max)
            setErr(r.error); onChange(r.files)
            e.target.value = '' // so the same file can be picked again after removing it
          }} />
      </label>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}-${f.lastModified}`} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-700">
              <PickedThumb file={f} />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-gray-500">{fmtBytes(f.size)}</span>
              <button type="button" disabled={disabled} aria-label={`Remove ${f.name}`}
                onClick={() => { setErr(''); onChange(files.filter((_, j) => j !== i)) }}
                className="shrink-0 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-red-600 disabled:opacity-40">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  )
}

/** Screenshots already saved. Each one opens in a new tab. */
export function SavedScreenshots({ files }: { files: { url: string; filename: string; type: string }[] }) {
  if (files.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map(f => (
        <li key={f.url}>
          <a href={f.url} target="_blank" rel="noopener noreferrer" title={f.filename}
            className="flex max-w-[220px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-700 hover:border-orange-300 hover:text-orange-700">
            <Paperclip className="h-3.5 w-3.5 shrink-0 text-gray-400" />
            <span className="truncate">{f.filename}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
