'use client'
// Admin: what the field team did on this booking (status per leg, history, photos).
import { useEffect, useState } from 'react'
import { LABEL } from '@/lib/staff-jobs'
interface Ev { id: string; job_type: string; staff_name: string | null; actor: string; to_status: string; remarks: string | null; bags_count: number | null; bags_mismatch: boolean; photos: string[]; created_at: string }
interface Leg { staff_name: string | null; status: string | null }
export default function FieldJobPanel({ adminKey, bookingId }: { adminKey: string; bookingId: string }) {
  const [d, setD] = useState<{ events: Ev[]; legs?: { booked_bags: number | null; pickup: Leg; delivery: Leg } } | null>(null)
  useEffect(() => { fetch(`/api/admin/field-ops/events?booking_id=${bookingId}`, { headers: { 'x-admin-key': adminKey } }).then(r => r.ok ? r.json() : null).then(setD).catch(() => setD(null)) }, [adminKey, bookingId])
  if (!d?.legs) return null
  const leg = (n: string, l: Leg) => <div style={{ fontSize: 13 }}><b>{n}:</b> {l.staff_name ?? 'not assigned'} · {l.staff_name ? LABEL[l.status ?? 'assigned'] : '—'}</div>
  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 12, padding: 12, margin: '12px 0' }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Field team (pickup &amp; delivery)</div>
      {leg('Pickup', d.legs.pickup)}{leg('Delivery', d.legs.delivery)}
      {d.events.map(e => <div key={e.id} style={{ fontSize: 12, marginTop: 8, borderLeft: '3px solid #FF6300', paddingLeft: 8 }}>
        <b>{e.job_type} → {LABEL[e.to_status] ?? e.to_status}</b> · {new Date(e.created_at).toLocaleString('en-IN')} · {e.staff_name ?? e.actor}
        {e.bags_count !== null && <> · bags {e.bags_count}{e.bags_mismatch && <b style={{ color: '#b91c1c' }}> (differs from {d.legs!.booked_bags})</b>}</>}
        {e.remarks && <div>{e.remarks}</div>}{e.photos.map(u => <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 6 }}>photo</a>)}
      </div>)}
    </div>)
}
