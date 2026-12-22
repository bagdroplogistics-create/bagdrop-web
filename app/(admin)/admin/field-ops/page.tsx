'use client'
// BAGDROP — Admin: Field Ops console (staff accounts, job assignment, field updates). Admin key only.
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LABEL, istDate } from '@/lib/staff-jobs'

interface Staff { id: string; full_name: string; email: string; username?: string; phone: string | null; active: boolean; is_test: boolean; sees_all: boolean; last_login_at: string | null
  workload: { pickups_open: number; pickups_today: number; pickups_done: number; deliveries_open: number; deliveries_today: number; deliveries_done: number } }
interface Job { id: string; tracking_id: string | null; customer_name: string; date: string | null; time: string | null; city: string | null; address: string | null; bags: number | null; job_status: string | null; staff_id: string | null; staff_name: string | null; flags: string[] }
interface Ev { id: string; booking_id: string; tracking_id: string | null; job_type: string; staff_name: string | null; actor: string; to_status: string; remarks: string | null; bags_count: number | null; bags_mismatch: boolean; photo_count: number; created_at: string }

export default function FieldOpsPage() {
  const router = useRouter()
  const [key, setKey] = useState('')
  const [staff, setStaff] = useState<Staff[]>([]); const [jobs, setJobs] = useState<Job[]>([]); const [events, setEvents] = useState<Ev[]>([])
  const [type, setType] = useState<'pickup' | 'delivery'>('pickup'); const [from, setFrom] = useState(istDate(0)); const [to, setTo] = useState(istDate(2))
  const [only, setOnly] = useState(''); const [test, setTest] = useState(false); const [sel, setSel] = useState<Set<string>>(new Set()); const [target, setTarget] = useState('')
  const [form, setForm] = useState({ full_name: '', username: '', phone: '', password: '', is_test: false, sees_all: true }); const [note, setNote] = useState('')
  const H = useCallback(() => ({ 'Content-Type': 'application/json', 'x-admin-key': key }), [key])

  useEffect(() => { const k = sessionStorage.getItem('bagdrop_admin_key') ?? ''; if (!k) router.replace('/admin/login'); else setKey(k) }, [router])
  const loadStaff = useCallback(async () => { if (!key) return; const r = await fetch('/api/admin/field-ops/staff', { headers: H() }); if (r.ok) setStaff((await r.json()).staff) }, [key, H])
  const loadJobs = useCallback(async () => { if (!key) return; const p = new URLSearchParams({ type, from, to, ...(only ? { staff: only } : {}), ...(test ? { test: '1' } : {}) })
    const r = await fetch(`/api/admin/field-ops/jobs?${p}`, { headers: H() }); if (r.ok) setJobs((await r.json()).jobs) }, [key, H, type, from, to, only, test])
  const loadEvents = useCallback(async () => { if (!key) return; const r = await fetch('/api/admin/field-ops/events?limit=40', { headers: H() }); if (r.ok) setEvents((await r.json()).events) }, [key, H])
  useEffect(() => { loadStaff(); loadEvents() }, [loadStaff, loadEvents]); useEffect(() => { loadJobs() }, [loadJobs])

  async function addStaff() {
    const r = await fetch('/api/admin/field-ops/staff', { method: 'POST', headers: H(), body: JSON.stringify(form) }); const d = await r.json()
    if (!r.ok) { setNote(d.error); return }
    setNote(`Created. Username: ${d.username} / Password: ${d.temp_password} (shown once, share privately)`); setForm({ full_name: '', username: '', phone: '', password: '', is_test: false, sees_all: true }); loadStaff()
  }
  async function patch(id: string, body: object) {
    const r = await fetch(`/api/admin/field-ops/staff/${id}`, { method: 'PATCH', headers: H(), body: JSON.stringify(body) }); const d = await r.json()
    setNote(d.temp_password ? `New temporary password (shown once): ${d.temp_password}` : r.ok ? 'Saved.' : d.error); loadStaff()
  }
  async function assign() {
    const r = await fetch('/api/admin/field-ops/assign', { method: 'POST', headers: H(), body: JSON.stringify({ type, staff_id: target || null, booking_ids: [...sel] }) }); const d = await r.json()
    setNote(r.ok ? `Assigned ${d.assigned}. ${d.skipped.length ? 'Skipped: ' + d.skipped.map((s: { reason: string }) => s.reason).join('; ') : ''}` : d.error); setSel(new Set()); loadJobs(); loadStaff()
  }
  async function reopen(id: string, t: string) {
    const r = await fetch(`/api/admin/field-ops/jobs/${id}/reopen`, { method: 'POST', headers: H(), body: JSON.stringify({ type: t }) }); setNote(r.ok ? 'Reopened.' : (await r.json()).error); loadEvents(); loadJobs()
  }
  const cell = 'border-b px-2 py-2 text-left align-top text-sm'
  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4">
      <h1 className="text-2xl font-bold">Field Ops — pickup &amp; delivery team</h1>
      {note && <p className="rounded bg-amber-50 p-3 text-sm font-semibold break-all">{note}</p>}

      <section><h2 className="mb-2 text-lg font-bold">Staff accounts</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          <input placeholder="Full name" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} className="rounded border px-2 py-1" />
          <input placeholder="Username (login)" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} className="rounded border px-2 py-1" />
          <input placeholder="Password (min 8, blank = auto)" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className="rounded border px-2 py-1" />
          <input placeholder="Phone" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className="rounded border px-2 py-1" />
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={form.is_test} onChange={e => setForm({ ...form, is_test: e.target.checked })} />Test account</label>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={form.sees_all} onChange={e => setForm({ ...form, sees_all: e.target.checked })} />Sees ALL jobs</label>
          <button onClick={addStaff} className="rounded bg-orange-600 px-3 py-1 font-semibold text-white">Create</button></div>
        <table className="w-full"><thead><tr><th className={cell}>Name</th><th className={cell}>Pickups open / today / done</th><th className={cell}>Deliveries open / today / done</th><th className={cell}>Last login</th><th className={cell}></th></tr></thead>
          <tbody>{staff.map(s => <tr key={s.id} className={s.active ? '' : 'opacity-50'}>
            <td className={cell}>{s.full_name}{s.is_test && ' (test)'}{s.sees_all && ' · sees all'}<br /><span className="text-xs text-gray-500">{s.username ?? s.email}</span></td>
            <td className={cell}>{s.workload.pickups_open} / {s.workload.pickups_today} / {s.workload.pickups_done}</td>
            <td className={cell}>{s.workload.deliveries_open} / {s.workload.deliveries_today} / {s.workload.deliveries_done}</td>
            <td className={cell}>{s.last_login_at ? new Date(s.last_login_at).toLocaleString('en-IN') : 'Never'}</td>
            <td className={cell}><button className="mr-2 underline" onClick={() => patch(s.id, { active: !s.active })}>{s.active ? 'Deactivate' : 'Activate'}</button><button className="mr-2 underline" onClick={() => patch(s.id, { sees_all: !s.sees_all })}>{s.sees_all ? 'Own jobs only' : 'See all jobs'}</button><button className="underline" onClick={() => { const np = window.prompt('New password for ' + s.full_name + ' (min 8 characters; leave blank to auto-generate)', ''); if (np !== null) patch(s.id, { reset_password: true, new_password: np }) }}>Reset password</button></td></tr>)}</tbody></table></section>

      <section><h2 className="mb-2 text-lg font-bold">Assign jobs (confirmed bookings only)</h2>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <select value={type} onChange={e => setType(e.target.value as 'pickup' | 'delivery')} className="rounded border px-2 py-1"><option value="pickup">Pickups</option><option value="delivery">Deliveries</option></select>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="rounded border px-2 py-1" /> to <input type="date" value={to} onChange={e => setTo(e.target.value)} className="rounded border px-2 py-1" />
          <select value={only} onChange={e => setOnly(e.target.value)} className="rounded border px-2 py-1"><option value="">All</option><option value="unassigned">Unassigned</option>{staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
          <label><input type="checkbox" checked={test} onChange={e => setTest(e.target.checked)} /> Test bookings</label>
          <span className="ml-auto" /><select value={target} onChange={e => setTarget(e.target.value)} className="rounded border px-2 py-1"><option value="">Unassign</option>{staff.filter(s => s.active).map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
          <button disabled={!sel.size} onClick={assign} className="rounded bg-orange-600 px-3 py-1 font-semibold text-white disabled:opacity-40">Apply to {sel.size}</button></div>
        <table className="w-full"><tbody>{jobs.map(j => <tr key={j.id}>
          <td className={cell}><input type="checkbox" checked={sel.has(j.id)} onChange={() => setSel(p => { const n = new Set(p); if (n.has(j.id)) n.delete(j.id); else n.add(j.id); return n })} /></td>
          <td className={cell}><b>{j.tracking_id}</b><br />{j.customer_name}</td><td className={cell}>{j.date} {j.time}<br />{j.bags} bags</td>
          <td className={cell}>{j.city}<br /><span className="text-xs">{j.address}</span>{j.flags.length > 0 && <span className="block text-xs font-bold text-red-600">⚠ {j.flags.join(', ')}</span>}</td>
          <td className={cell}>{j.staff_name ?? <i>unassigned</i>}<br /><span className="text-xs">{LABEL[j.job_status ?? 'assigned']}</span></td></tr>)}</tbody></table></section>

      <section><h2 className="mb-2 text-lg font-bold">Latest field updates</h2>
        <table className="w-full"><tbody>{events.map(e => <tr key={e.id}>
          <td className={cell}>{new Date(e.created_at).toLocaleString('en-IN')}</td><td className={cell}><b>{e.tracking_id}</b> {e.job_type}</td>
          <td className={cell}>{LABEL[e.to_status] ?? e.to_status}{e.bags_mismatch && <b className="text-red-600"> · bag count differs ({e.bags_count})</b>}</td>
          <td className={cell}>{e.staff_name ?? e.actor}{e.remarks && <><br /><span className="text-xs">{e.remarks}</span></>}{e.photo_count > 0 && <span className="text-xs"> · {e.photo_count} photo(s)</span>}</td>
          <td className={cell}>{['pickup_failed', 'delivery_failed', 'rescheduled_issue'].includes(e.to_status) && <button className="underline" onClick={() => reopen(e.booking_id, e.job_type)}>Reopen</button>}</td></tr>)}</tbody></table></section>
    </div>
  )
}
