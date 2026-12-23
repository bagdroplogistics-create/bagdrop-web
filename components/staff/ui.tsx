'use client'
// BAGDROP — field portal shared UI pieces.
// Status colours mean one thing each: grey = to do, amber = under way,
// green = done, red = problem. Orange (#FF6300) is kept for the one main action.
import type { ReactNode } from 'react'
import { LABEL, type DueState } from '@/lib/staff-jobs'

const TODO = 'bg-slate-100 text-slate-700'
const MOVING = 'bg-amber-100 text-amber-900'
const DONE = 'bg-green-100 text-green-800'
const PROBLEM = 'bg-red-100 text-red-800'

const STATUS_STYLE: Record<string, string> = {
  assigned: TODO,
  accepted: MOVING,
  on_the_way: MOVING,
  reached_pickup: MOVING,
  reached_delivery: MOVING,
  pickup_in_progress: MOVING,
  delivery_in_progress: MOVING,
  pickup_completed: DONE,
  delivery_completed: DONE,
  pickup_failed: PROBLEM,
  delivery_failed: PROBLEM,
  rescheduled_issue: PROBLEM,
}

export function StatusBadge({ status }: { status: string | null }) {
  const s = status ?? 'assigned'
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[s] ?? TODO}`}>
      {s === 'assigned' ? 'To do' : LABEL[s] ?? s}
    </span>
  )
}

export function DueBadge({ due }: { due: DueState }) {
  if (due === 'overdue') return <span className="whitespace-nowrap rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">Late</span>
  if (due === 'due_soon') return <span className="whitespace-nowrap rounded-full bg-amber-500 px-2.5 py-1 text-xs font-bold text-white">Due soon</span>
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
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-[#FF6300]" />
      {label}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <p className="font-semibold">{message}</p>
      {onRetry && <button onClick={onRetry} className="mt-3 h-11 rounded-xl bg-red-600 px-4 font-semibold text-white">Try again</button>}
    </div>
  )
}

/** Section label: small, uppercase, wide-tracked. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return <h2 className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">{children}</h2>
}

export const card = 'rounded-2xl border border-[#EAEAEA] bg-white'
