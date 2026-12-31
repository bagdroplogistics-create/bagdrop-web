// BAGDROP — lib/mgas-confirm-core.ts
//
// PURE rules for the "24 hours after booking confirmation" MGAS workflow
// (no database, no network). Founder decision 2026-12-31:
//   - Confirmation = the booking FIRST reaching 'payment_received' (status_history).
//   - Generate exactly 24 hours after that actual timestamp (UTC math, shown in IST).
//   - The indemnity bond NEVER blocks or delays this.
// Replaces the old arrival-date rule in lib/mgas-core.ts (kept only for history).

import { STATUS_ORDER } from './booking-status'

export const MGAS_GENERATE_DELAY_MS = 24 * 60 * 60 * 1000

const CONFIRM_IDX = STATUS_ORDER.indexOf('payment_received')
const COMPLETED_IDX = STATUS_ORDER.indexOf('completed')

export interface HistoryEntry { to?: string; timestamp?: string }

/** Earliest real timestamp at which the booking reached payment_received or beyond. null = unknown (never guessed). */
export function confirmationTimestamp(history: unknown): string | null {
  if (!Array.isArray(history)) return null
  const times = (history as HistoryEntry[])
    .filter(h => {
      const i = STATUS_ORDER.indexOf(String(h?.to ?? ''))
      return i >= CONFIRM_IDX && i <= COMPLETED_IDX
    })
    .map(h => h.timestamp)
    .filter((t): t is string => typeof t === 'string' && !Number.isNaN(Date.parse(t)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))
  return times.length ? new Date(times[0]).toISOString() : null
}

export function generateAt(confirmedAtIso: string): string {
  return new Date(Date.parse(confirmedAtIso) + MGAS_GENERATE_DELAY_MS).toISOString()
}

export type GenAction = 'wait' | 'generate' | 'review' | 'cancel' | 'skip'
export interface GenPlan { action: GenAction; reason: string; confirmedAt: string | null; generateAt: string | null }

export interface GenInput {
  status: string
  isTest?: boolean | null
  statusHistory: unknown
  alreadyGenerated: boolean
}

/** Decides what to do with one booking at time `now`. Idempotent: a generated booking is always 'skip'. */
export function planGeneration(b: GenInput, now: Date = new Date()): GenPlan {
  const mk = (action: GenAction, reason: string, c: string | null = null): GenPlan =>
    ({ action, reason, confirmedAt: c, generateAt: c ? generateAt(c) : null })
  if (b.alreadyGenerated) return mk('skip', 'Code already generated')
  if (b.isTest) return mk('skip', 'Test booking')
  if (b.status === 'cancelled' || b.status === 'lost') return mk('cancel', 'Booking cancelled')
  const idx = STATUS_ORDER.indexOf(b.status)
  if (idx < CONFIRM_IDX) return mk('skip', 'Not confirmed yet')
  const c = confirmationTimestamp(b.statusHistory)
  if (!c) return mk('review', 'No confirmation timestamp in history — admin must confirm')
  return Date.parse(generateAt(c)) <= now.getTime() ? mk('generate', 'Due', c) : mk('wait', 'Waiting 24 hours', c)
}

/** Indian vs international — same rule used for quote WhatsApp. */
export function isInternationalNumber(raw: string | null | undefined): boolean {
  const ph = (raw ?? '').trim()
  const dg = ph.replace(/\D/g, '')
  if (!dg) return false
  return ph.startsWith('+') ? !dg.startsWith('91') : (dg.length > 10 && !dg.startsWith('91'))
}
