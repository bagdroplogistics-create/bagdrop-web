'use client'
// BAGDROP — Admin Leads: who does the pickup / delivery for this booking, and where the
// field team has got to. Opens on demand (one small fetch per opened row) and assigns through
// the same Field Ops API as /admin/field-ops, so the staff phone app sees it straight away.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { LABEL } from '@/lib/staff-jobs'

interface StaffLite { id: string; full_name: string; active: boolean; is_test: boolean }
interface Leg { staff_id: string | null; staff_name: string | null; status: string | null }
interface Legs { pickup: Leg; delivery: Leg }

// One staff list per admin key for the whole page, not one per row.
let staffCache: { key: string; p: Promise<StaffLite[]> } | null = null
function loadStaff(key: string): Promise<StaffLite[]> {
  if (!staffCache || staffCache.key !== key) {
    staffCache = {
      key,
      p: fetch('/api/admin/field-ops/staff', { headers: { 'x-admin-key': key } })
        .then(r => (r.ok ? r.json() : { staff: [] }))
        .then(d => (d.staff ?? []) as StaffLite[])
        .catch(() => []),
    }
  }
  return staffCache.p
}

const TONE: Record<string, string> = {
  done: 'bg-green-50 text-green-800 border-green-200',
  issue: 'bg-red-50 text-red-700 border-red-200',
  open: 'bg-amber-50 text-amber-800 border-amber-200',
  none: 'bg-gray-50 text-gray-600 border-gray-200',
}
function tone(l: Leg): string {
  if (!l.staff_id && !l.status) return TONE.none
  if (l.status === 'pickup_completed' || l.status === 'delivery_completed') return TONE.done
  if (l.status === 'pickup_failed' || l.status === 'delivery_failed' || l.status === 'rescheduled_issue') return TONE.issue
  return TONE.open
}

export default function FieldTeamCell({ adminKey, bookingId, isTest }: { adminKey: string; bookingId: string; isTest?: boolean }) {
  const [open, setOpen] = useState(false)
  const [legs, setLegs] = useState<Legs | null>(null)
  const [staff, setStaff] = useState<StaffLite[]>([])
  const [busy, setBusy] = useState<'pickup' | 'delivery' | null>(null)
  const [msg, setMsg] = useState('')

  async function refresh() {
    const r = await fetch(`/api/admin/field-ops/events?booking_id=${bookingId}&limit=1`, { headers: { 'x-admin-key': adminKey } })
    const d = r.ok ? await r.json() : null
    setLegs(d?.legs ?? null)
  }
  useEffect(() => {
    if (!open || !adminKey) return
    refresh()
    loadStaff(adminKey).then(s => setStaff(s.filter(x => x.active && !!x.is_test === !!isTest)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, adminKey, bookingId, isTest])

  async function assign(type: 'pickup' | 'delivery', staffId: string) {
    setBusy(type); setMsg('')
    try {
      const r = await fetch('/api/admin/field-ops/assign', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ type, staff_id: staffId || null, booking_ids: [bookingId] }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) setMsg(d.error ?? 'Could not save.')
      else if (d.skipped?.length) setMsg(d.skipped[0].reason)
      else setMsg('Saved. The staff app shows it now.')
      await refresh()
    } finally { setBusy(null) }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-slate-400">
        Field team
      </button>
    )
  }

  const row = (type: 'pickup' | 'delivery', label: string) => {
    const l = legs?.[type]
    const done = l?.status === 'pickup_completed' || l?.status === 'delivery_completed'
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
          {l && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone(l)}`}>
            {l.status ? (LABEL[l.status] ?? l.status) : 'Not assigned'}
          </span>}
        </div>
        <select disabled={!legs || busy !== null || done} value={l?.staff_id ?? ''}
          onChange={e => assign(type, e.target.value)}
          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs disabled:opacity-60">
          <option value="">{busy === type ? 'Saving…' : 'Not assigned'}</option>
          {staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
          {l?.staff_id && !staff.some(s => s.id === l.staff_id) && <option value={l.staff_id}>{l.staff_name ?? 'Inactive staff'}</option>}
        </select>
      </div>
    )
  }

  return (
    <div className="w-52 space-y-2 rounded-lg border border-slate-200 bg-white p-2 text-left shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-800">Field team</span>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-500 hover:text-slate-800">Close</button>
      </div>
      {!legs && <p className="text-xs text-slate-500">Loading…</p>}
      {row('pickup', 'Pickup by')}
      {row('delivery', 'Delivery by')}
      {msg && <p className="text-[11px] font-medium text-slate-700">{msg}</p>}
      {staff.length === 0 && legs && <p className="text-[11px] text-slate-500">No staff accounts yet. Add them in Field Team.</p>}
      <Link href="/admin/field-ops" className="block text-[11px] font-semibold text-orange-700 underline">Open Field Team</Link>
    </div>
  )
}
