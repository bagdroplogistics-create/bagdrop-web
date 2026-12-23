'use client'
// BAGDROP — Admin: Tracking Inspector (read-only). Live timeline + flags for every confirmed booking.
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { TRACK_STAGES, type TrackRow } from '@/lib/tracking'

type Filter = 'all' | 'breached' | 'attention' | 'on_plan'
interface Summary { in_motion: number; breached: number; attention: number; on_plan: number; stall_hours: number }

const hrs = (h: number | null) => h == null ? '—' : h < 48 ? `${h}h` : `${Math.round(h / 24)}d`

export default function TrackingInspectorPage() {
  const router = useRouter()
  const [key, setKey] = useState('')
  const [rows, setRows] = useState<TrackRow[]>([]); const [sum, setSum] = useState<Summary | null>(null)
  const [filter, setFilter] = useState<Filter>('all'); const [q, setQ] = useState(''); const [stall, setStall] = useState(24)
  const [err, setErr] = useState(''); const [at, setAt] = useState('')

  useEffect(() => { const k = sessionStorage.getItem('bagdrop_admin_key') ?? ''; if (!k) router.replace('/admin/login'); else setKey(k) }, [router])
  const load = useCallback(async () => {
    if (!key) return
    try {
      const r = await fetch(`/api/admin/tracking?stall=${stall}`, { headers: { 'x-admin-key': key } })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setErr(d.error ?? 'Could not load'); return }
      setErr(''); setRows(d.shipments); setSum(d.summary); setAt(new Date(d.generated_at).toLocaleTimeString('en-IN'))
    } catch { setErr('Network error') }
  }, [key, stall])
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load() }, 60000); return () => clearInterval(t) }, [load])

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase()
    return rows.filter(r => (filter === 'all' || r.state === filter) &&
      (!n || (r.tracking_id ?? '').toLowerCase().includes(n) || r.customer_name.toLowerCase().includes(n) || `${r.from_city} ${r.to_city}`.toLowerCase().includes(n)))
  }, [rows, filter, q])
  const flagList = useMemo(() => shown.flatMap(r => r.flags.map(f => ({ r, f }))).sort((a, b) => (a.f.severity === b.f.severity ? b.f.hours - a.f.hours : a.f.severity === 'breach' ? -1 : 1)), [shown])

  const tile = (label: string, n: number | string, tone: string, f?: Filter) => (
    <button key={label} onClick={() => f && setFilter(f)} className={`rounded-xl border bg-white p-4 text-left shadow-sm ${filter === f ? 'ring-2 ring-orange-500' : ''}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p><p className={`mt-1 text-3xl font-bold ${tone}`}>{n}</p></button>)
  const dot = (state: TrackRow['state']) => state === 'breached' ? 'bg-red-500' : state === 'attention' ? 'bg-amber-500' : 'bg-emerald-500'
  const line = (state: TrackRow['state']) => state === 'breached' ? 'bg-red-400' : state === 'attention' ? 'bg-amber-400' : 'bg-emerald-400'

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Tracking Inspector</h1>
          <p className="text-sm text-gray-500">Every confirmed booking, Confirmed → Delivered. Read-only — nothing here messages a customer. {at && `Updated ${at}`}</p></div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search ID, customer, route" className="rounded border px-3 py-1.5" />
          <label className="flex items-center gap-1">Stalled after <select value={stall} onChange={e => setStall(Number(e.target.value))} className="rounded border px-2 py-1">{[12, 24, 48, 72].map(h => <option key={h} value={h}>{h}h</option>)}</select></label>
          <button onClick={load} className="rounded bg-orange-600 px-3 py-1.5 font-semibold text-white">Refresh</button>
        </div></div>
      {err && <p className="rounded bg-red-50 p-3 text-sm font-semibold text-red-700">{err}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tile('Shipments in motion', sum?.in_motion ?? '—', 'text-gray-900', 'all')}
        {tile('SLA breached', sum?.breached ?? '—', 'text-red-600', 'breached')}
        {tile('Needs attention', sum?.attention ?? '—', 'text-amber-600', 'attention')}
        {tile('On plan', sum?.on_plan ?? '—', 'text-emerald-600', 'on_plan')}
      </div>

      <section className="rounded-xl border bg-white shadow-sm">
        <div className="border-b px-4 py-3"><h2 className="font-bold">Live shipment tracker <span className="font-normal text-gray-500">· {shown.length} shown</span></h2></div>
        <ul className="divide-y">
          {shown.map(r => (
            <li key={r.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {r.lead_id ? <Link href={`/admin/quotes/view/${r.lead_id}`} className="font-mono font-semibold text-orange-700 underline">{r.tracking_id ?? r.id.slice(0, 8)}</Link> : <span className="font-mono font-semibold">{r.tracking_id ?? r.id.slice(0, 8)}</span>}
                  <span className="text-gray-700">{r.from_city} → {r.to_city}</span><span className="text-gray-500">· {r.customer_name}{r.bags ? ` · ${r.bags} bag${r.bags > 1 ? 's' : ''}` : ''}</span>
                  {r.long_route && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">long route</span>}
                  {r.state === 'breached' && <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-700">SLA breached</span>}
                  {r.state === 'attention' && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-700">attention</span>}
                  {r.state === 'on_plan' && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">on plan</span>}
                </div>
                <p className="text-xs text-gray-500">now <b className="text-gray-800">{r.stage_label}</b> · last movement {hrs(r.hours_since_movement)} ago · pickup {r.pickup_date ?? 'TBC'}{r.expected_delivery ? ` · due ${r.expected_delivery}` : ''}{r.pickup_staff ? ` · ${r.pickup_staff}` : ''}</p>
              </div>
              <div className="mt-3 flex items-center">
                {TRACK_STAGES.map((s, i) => (
                  <div key={s} className="flex flex-1 items-center last:flex-none">
                    <div className="flex flex-col items-center"><span className={`h-3 w-3 rounded-full ${i <= r.stage ? dot(r.state) : 'bg-gray-300'} ${i === r.stage ? 'ring-4 ring-orange-200' : ''}`} />
                      <span className="mt-1 hidden text-[10px] uppercase tracking-wide text-gray-400 md:block">{s}</span></div>
                    {i < TRACK_STAGES.length - 1 && <span className={`mx-1 h-0.5 flex-1 ${i < r.stage ? line(r.state) : 'bg-gray-200'}`} />}
                  </div>))}
              </div>
            </li>))}
          {!shown.length && <li className="p-6 text-center text-sm text-gray-500">{sum ? 'No shipments match.' : 'Loading…'}</li>}
        </ul>
      </section>

      <section className="rounded-xl border bg-white shadow-sm">
        <div className="border-b px-4 py-3"><h2 className="font-bold">Flags <span className="font-normal text-gray-500">· {flagList.length} · worst first</span></h2></div>
        <ul className="divide-y">
          {flagList.map(({ r, f }, i) => (
            <li key={r.id + f.code + i} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
              <div><p><span className={`mr-2 rounded px-1.5 py-0.5 text-xs font-semibold ${f.severity === 'breach' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{f.severity === 'breach' ? 'SLA breached' : 'Attention'}</span>
                <b>{f.title}</b> <span className="font-mono text-xs text-gray-500">{r.tracking_id}</span></p>
                <p className="mt-0.5 text-gray-600">{f.detail}</p><p className="text-xs text-gray-400">{r.from_city} → {r.to_city} · {r.customer_name}{r.customer_phone ? ` · ${r.customer_phone}` : ''}</p></div>
              {f.hours > 0 && <span className={`shrink-0 text-lg font-bold ${f.severity === 'breach' ? 'text-red-600' : 'text-amber-600'}`}>{f.hours}h</span>}
            </li>))}
          {!flagList.length && <li className="p-6 text-center text-sm text-gray-500">No flags — all shipments are on plan.</li>}
        </ul>
      </section>
    </div>
  )
}
