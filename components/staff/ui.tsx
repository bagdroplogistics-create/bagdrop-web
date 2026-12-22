'use client'
// BAGDROP — field portal shared UI pieces.
import { LABEL, type DueState } from '@/lib/staff-jobs'

const STATUS_STYLE: Record<string, string> = {
  assigned: 'bg-gray-100 text-gray-700',
  accepted: 'bg-blue-100 text-blue-800',
  on_the_way: 'bg-indigo-100 text-indigo-800',
  reached_pickup: 'bg-amber-100 text-amber-800',
  reached_delivery: 'bg-amber-100 text-amber-800',
  pickup_in_progress: 'bg-orange-100 text-orange-800',
  delivery_in_progress: 'bg-orange-100 text-orange-800',
  pickup_completed: 'bg-green-100 text-green-800',
  delivery_completed: 'bg-green-100 text-green-800',
  pickup_failed: 'bg-red-100 text-red-800',
  delivery_failed: 'bg-red-100 text-red-800',
  rescheduled_issue: 'bg-purple-100 text-purple-800',
}

export function StatusBadge({ status }: { status: string | null }) {
  const s = status ?? 'assigned'
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[s] ?? 'bg-gray-100 text-gray-700'}`}>
      {LABEL[s] ?? s}
    </span>
  )
}

export function DueBadge({ due }: { due: DueState }) {
  if (due === 'overdue') return <span className="rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">OVERDUE</span>
  if (due === 'due_soon') return <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-bold text-white">DUE SOON</span>
  return null
}

/** "Tue, 23 Dec" from a YYYY-MM-DD business date. */
export function fmtDate(d: string | null): string {
  if (!d) return 'No date'
  return new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-gray-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-[#FF6300]" />
      {label}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <p className="font-semibold">{message}</p>
      {onRetry && <button onClick={onRetry} className="mt-3 rounded-lg bg-red-600 px-4 py-2 font-semibold text-white">Try again</button>}
    </div>
  )
}
