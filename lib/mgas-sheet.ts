// BAGDROP — lib/mgas-sheet.ts
//
// Writes MGAS code assignments into the shared Google Sheet through the Apps
// Script web app (docs/mgas-sheet/Code.gs). No Google keys involved: the script
// checks MGAS_SHEET_SECRET. Env (Production only): MGAS_SHEET_URL, MGAS_SHEET_SECRET.
// The script fills only rows still "Available" and never touches MGAS's own columns.

import type { SheetRow } from './mgas-confirm-core'

export interface SheetResult { ok: boolean; error?: string; results?: { code: string; result: string }[]; cancelled?: number; items?: { code: string; bookingId: string }[] }

async function call(payload: Record<string, unknown>): Promise<SheetResult> {
  const url = process.env.MGAS_SHEET_URL?.trim()
  const secret = process.env.MGAS_SHEET_SECRET?.trim() // a pasted space or line break must not break the match
  if (!url || !secret) return { ok: false, error: 'MGAS_SHEET_URL / MGAS_SHEET_SECRET not set' }
  try {
    const res = await fetch(url, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids a CORS-style preflight on Apps Script
      body: JSON.stringify({ ...payload, secret }),
      signal: AbortSignal.timeout(25000),
    })
    const text = await res.text()
    try { return JSON.parse(text) as SheetResult } catch { return { ok: false, error: `sheet replied non-JSON (${res.status})` } }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'sheet request failed' }
  }
}

/** "filled" and "already_done" both count as success (safe to repeat). */
export async function sheetAssign(rows: SheetRow[]): Promise<SheetResult> {
  const r = await call({ action: 'assign', rows })
  if (!r.ok) return r
  const bad = (r.results ?? []).filter(x => x.result !== 'filled' && x.result !== 'already_done')
  return bad.length ? { ...r, ok: false, error: bad.map(x => `${x.code}: ${x.result}`).join('; ') } : r
}

/** Read-only: codes already assigned in the sheet, by booking ID. Needs the updated Apps Script. */
export async function sheetList(): Promise<SheetResult> {
  return call({ action: 'list' })
}

export async function sheetCancel(bookingId: string): Promise<SheetResult> {
  return call({ action: 'cancel', bookingId })
}
