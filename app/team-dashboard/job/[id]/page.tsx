'use client'
// BAGDROP — One pickup or delivery: details, progress, and the next step.
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { staffApi, compressPhoto, StaffApiError } from '@/lib/staff-client'
import { useStaff } from '@/components/staff/StaffShell'
import { ArrowLeft, Check, Navigation, Phone } from 'lucide-react'
import { ErrorBox, Eyebrow, Spinner, StatusBadge, DueBadge, card, fmtDate, fmtDateTime } from '@/components/staff/ui'
import { JOB, LABEL, mapsUrl, telUrl, type StaffJob } from '@/lib/staff-jobs'
import type { JobEvent } from '@/lib/field-ops'

interface Detail { job: StaffJob; history: JobEvent[]; options: { forward: string[]; exceptions: string[] } }
const PROGRESS = [
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
] as const
const ORDER = ['confirmed', 'indemnity_bond_sent', 'indemnity_bond_signed', 'invoice_generated', 'invoice_sent', 'pickup_scheduled', 'picked_up', 'in_transit', 'out_for_delivery', 'driver_details_shared', 'delivered', 'trip_created', 'completed']
const REASONS = ['Customer not answering', 'Address wrong / incomplete', 'Customer asked to reschedule', 'Bags not ready', 'Vehicle / traffic issue']

function DetailInner() {
  const { id } = useParams<{ id: string }>()
  const type = useSearchParams().get('type') === 'delivery' ? 'delivery' : 'pickup'
  const cfg = JOB[type]
  const { handleError } = useStaff()
  const [d, setD] = useState<Detail | null>(null)
  const [error, setError] = useState('')
  const [sheet, setSheet] = useState<string | null>(null)       // status being submitted
  const [bags, setBags] = useState('')
  const [remarks, setRemarks] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [bstatus, setBstatus] = useState<string | null>(null)
  const [pbusy, setPbusy] = useState<string | null>(null)
  const [perr, setPerr] = useState('')
  const requestId = useRef('')

  const load = useCallback(async () => {
    try { const r = await staffApi<Detail>(`/api/staff/jobs/${id}?type=${type}`); setD(r); setBstatus(r.job.booking_status); setError('') }
    catch (e) { setError(handleError(e)) }
  }, [id, type, handleError])
  useEffect(() => { load() }, [load])

  const open = (status: string) => {
    requestId.current = crypto.randomUUID()           // reused on retry so a double tap / bad network never double-saves
    setSheet(status); setMsg(''); setRemarks(''); setPhotos([]); setBags(String(d?.job.bags ?? ''))
  }
  const needsReason = sheet === cfg.failed || sheet === 'rescheduled_issue'
  const needsDetails = sheet === cfg.done

  async function submit() {
    if (!sheet) return
    setBusy(true); setMsg('')
    try {
      const paths: string[] = []
      for (const f of photos) {
        const fd = new FormData(); fd.append('file', await compressPhoto(f))
        paths.push((await staffApi<{ path: string }>(`/api/staff/jobs/${id}/evidence?type=${type}`, { method: 'POST', body: fd })).path)
      }
      await staffApi(`/api/staff/jobs/${id}/status`, {
        method: 'POST',
        json: { type, status: sheet, remarks, client_request_id: requestId.current, evidence_paths: paths,
          ...(needsDetails ? { bags_count: Number(bags) } : {}) },
      })
      setSheet(null); await load()
    } catch (e) {
      const m = handleError(e)
      setMsg(e instanceof StaffApiError && e.status === 0 ? `${m} Nothing was saved. Tap again to retry.` : m)
    } finally { setBusy(false) }
  }

  async function setProgress(key: string, label: string) {
    if (!window.confirm(`Mark this booking as "${label}"?`)) return
    setPbusy(key); setPerr('')
    try { await staffApi(`/api/staff/jobs/${id}/progress`, { method: 'POST', json: { status: key } }); setBstatus(key); await load() }
    catch (e) { setPerr(handleError(e)) }
    finally { setPbusy(null) }
  }

  if (error && !d) return <ErrorBox message={error} onRetry={load} />
  if (!d) return <Spinner />
  const { job, history, options } = d
  const maps = mapsUrl(job.address, job.city); const tel = telUrl(job.customer_phone)
  const nextStep = options.forward[0]
  const quick = options.forward.filter(s => s !== cfg.done)[0]

  const current = job.job_status ?? 'assigned'
  const stepIdx = cfg.steps.indexOf(current)
  const shortLabel: Record<string, string> = {
    assigned: 'Assigned', accepted: 'Accepted', on_the_way: 'On the way',
    reached_pickup: 'Reached', reached_delivery: 'Reached',
    pickup_in_progress: 'Loading', delivery_in_progress: 'Handing over',
    pickup_completed: 'Picked up', delivery_completed: 'Delivered',
  }
  const reached = ORDER.indexOf(bstatus ?? '')
  const canAct = job.assignee !== 'other' && (nextStep || options.exceptions.length > 0)

  return (
    <div className="-mx-4 -mt-4 space-y-3">
      <div className="bg-[#0B1426] px-4 pb-4 pt-2 text-white">
        <Link href={`/team-dashboard/jobs?type=${type}&scope=today`} className="inline-flex h-9 items-center gap-1 text-sm font-semibold"><ArrowLeft size={18} aria-hidden="true" />Back</Link>
        <div className="mt-1 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="font-[family-name:var(--font-geist-mono)] text-[13px] text-slate-300">{job.tracking_id} · {cfg.noun.toUpperCase()}</p>
            <h1 className="truncate text-[22px] font-extrabold tracking-tight">{job.customer_name}</h1>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[22px] font-extrabold tracking-tight text-[#FF9A3C]">{job.time ?? 'No time'}</p>
            <p className="text-xs text-slate-300">{fmtDate(job.date)}</p>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2"><StatusBadge status={job.job_status} /><DueBadge due={job.due} /></div>
      </div>

      <div className="space-y-3 px-4">
        {job.due !== 'issue' && (
          <section className={`${card} p-3.5`} aria-label="Progress">
            <ol className="flex gap-0.5">
              {cfg.steps.map((st, i) => {
                const done = stepIdx >= 0 && i <= stepIdx
                const now = !done && i === stepIdx + 1
                return (
                  <li key={st} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                    {done ? <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-green-700 text-white"><Check size={14} strokeWidth={3} aria-hidden="true" /></span>
                      : <span className={`h-[22px] w-[22px] rounded-full border-2 bg-white ${now ? 'border-[3px] border-[#FF6300]' : 'border-slate-300'}`} />}
                    <span className={`text-center text-[11px] leading-tight ${now ? 'font-bold text-[#FF6300]' : done ? 'font-semibold' : 'text-slate-500'}`}>{shortLabel[st] ?? LABEL[st]}</span>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        <section className={`${card} space-y-2.5 p-3.5`}>
          <div>
            <p className="text-xs font-semibold text-slate-500">{type === 'pickup' ? 'Pick up from' : 'Deliver to'}</p>
            <p className="text-[15px] font-semibold leading-snug">{job.address ?? <b className="text-red-600">Address missing</b>}{job.city && <> · {job.city}</>}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
            {tel ? <a href={tel} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300"><Phone size={18} aria-hidden="true" />Call customer</a>
              : <span className="flex h-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">No phone</span>}
            {maps ? <a href={maps} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300"><Navigation size={18} aria-hidden="true" />Navigate</a>
              : <span className="flex h-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">No address</span>}
          </div>
          {job.other_city && (
            <div className="border-t border-[#EAEAEA] pt-2.5">
              <p className="text-xs font-semibold text-slate-500">{type === 'pickup' ? `Goes to${job.delivery.date ? ` · ${fmtDate(job.delivery.date)}` : ''}` : 'Collected from'}</p>
              <p className="text-sm font-semibold">{job.other_city}</p>
            </div>
          )}
          {job.instructions && <p className="rounded-xl bg-amber-50 p-2.5 text-[13px] text-amber-900">Note: {job.instructions}</p>}
          {job.flags.length > 0 && <p className="text-xs font-bold text-red-700">{job.flags.join(' · ')}</p>}
        </section>

        <section className="grid grid-cols-2 gap-2">
          <div className={`${card} p-3`}><p className="text-xs font-semibold text-slate-500">Bags booked</p><p className="mt-1 text-xl font-extrabold">{job.bags ?? '?'}</p></div>
          <div className={`${card} p-3`}><p className="text-xs font-semibold text-slate-500">Customer phone</p><p className="mt-1 truncate text-sm font-semibold">{job.customer_phone ?? 'Missing'}</p></div>
        </section>

        {job.due === 'issue' && <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">Problem reported. The office will reopen or reassign this {cfg.noun.toLowerCase()}.</div>}
        {job.due === 'done' && <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-semibold text-green-800">{cfg.noun} completed. Thank you.</div>}
        {job.assignee === 'other' && <div className="rounded-2xl bg-slate-100 p-4 text-sm font-semibold text-slate-700">This {cfg.noun.toLowerCase()} is assigned to someone else. You can view it but not update it.</div>}
        {job.assignee === 'unassigned' && canAct && <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm font-semibold text-sky-900">Nobody is assigned yet. Updating it will assign it to you.</div>}

        {canAct && (
          <section className={`${card} space-y-2 p-3.5`}>
            <Eyebrow>Next step</Eyebrow>
            {nextStep && nextStep !== cfg.done && <button onClick={() => open(nextStep)} className="h-[52px] w-full rounded-xl bg-[#FF6300] text-base font-bold text-white shadow-[0_6px_16px_rgba(255,99,0,0.3)] active:translate-y-px">{LABEL[nextStep]}</button>}
            {options.forward.includes(cfg.done) && <button onClick={() => open(cfg.done)} className={`h-[52px] w-full rounded-xl text-base font-bold ${nextStep === cfg.done ? 'bg-[#FF6300] text-white shadow-[0_6px_16px_rgba(255,99,0,0.3)]' : 'border-2 border-green-700 bg-white text-green-800'}`}>{cfg.noun} completed</button>}
            {quick === undefined && null}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button onClick={() => open(cfg.failed)} className="h-11 rounded-xl border border-red-200 bg-white text-[13px] font-semibold text-red-700">Customer not available</button>
              <button onClick={() => open('rescheduled_issue')} className="h-11 rounded-xl border border-red-200 bg-white text-[13px] font-semibold text-red-700">Reschedule or problem</button>
            </div>
          </section>
        )}

        {job.assignee !== 'other' && (
          <section className={`${card} space-y-2 p-3.5`}>
            <Eyebrow>Booking status</Eyebrow>
            <div className="grid grid-cols-2 gap-2 text-[13px] font-semibold">
              {PROGRESS.map(p => {
                const idx = ORDER.indexOf(p.key)
                const done = reached >= idx
                return (
                  <button key={p.key} type="button" disabled={done || pbusy !== null} onClick={() => setProgress(p.key, p.label)}
                    className={`flex h-11 items-center justify-center gap-1 rounded-xl ${done ? 'bg-green-100 text-green-800' : 'border border-slate-300 bg-white text-[#0B1426] disabled:opacity-50'}`}>
                    {done && <Check size={15} aria-hidden="true" />}{pbusy === p.key ? 'Saving…' : p.label}
                  </button>
                )
              })}
            </div>
            {perr && <p role="alert" className="text-xs font-medium text-red-600">{perr}</p>}
            {job.quote_total !== null && <p className="text-xs text-slate-500">Quotation: ₹{Math.round(job.quote_total).toLocaleString('en-IN')}</p>}
          </section>
        )}

        <section className={`${card} p-3.5`}>
          <Eyebrow>History</Eyebrow>
          {history.length === 0 ? <p className="mt-1.5 text-sm text-slate-500">No updates yet.</p> : (
            <ul className="mt-2 space-y-2.5">{history.map(h => (
              <li key={h.id} className="text-sm">
                <p className="font-semibold">{LABEL[h.to_status] ?? h.to_status}</p>
                <p className="text-xs text-slate-500">{fmtDateTime(h.created_at)} · {h.actor.replace('staff:', '')}</p>
                {h.bags_count !== null && <p className="text-xs">Bags: {h.bags_count}{h.bags_mismatch ? ' (differs from booking)' : ''}</p>}
                {h.remarks && <p className="text-xs">{h.remarks}</p>}{h.photos > 0 && <p className="text-xs">{h.photos} photo(s)</p>}
              </li>))}</ul>)}
        </section>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/50" onClick={() => !busy && setSheet(null)}>
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5" onClick={e => e.stopPropagation()}>
            <h3 className="text-xl font-extrabold text-[#0B1426]">{LABEL[sheet]}</h3>
            {needsDetails && (<>
              <label className="mt-4 block text-sm font-semibold">Bags {type === 'pickup' ? 'collected' : 'delivered'} (booked: {job.bags ?? '?'})
                <input type="number" inputMode="numeric" min={0} value={bags} onChange={e => setBags(e.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3 text-lg" /></label>
              <label className="mt-4 block text-sm font-semibold">Photo (optional, up to 3)
                <input type="file" accept="image/*" capture="environment" multiple onChange={e => setPhotos(Array.from(e.target.files ?? []).slice(0, 3))} className="mt-1 block w-full text-sm" /></label>
              {photos.length > 0 && <p className="mt-1 text-xs text-gray-500">{photos.length} photo(s) selected</p>}
            </>)}
            {needsReason && <div className="mt-3 flex flex-wrap gap-2">{REASONS.map(r => <button key={r} type="button" onClick={() => setRemarks(r)} className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-semibold">{r}</button>)}</div>}
            <label className="mt-4 block text-sm font-semibold">{needsReason ? 'Reason (required)' : 'Remarks (optional)'}
              <textarea value={remarks} onChange={e => setRemarks(e.target.value)} rows={3} maxLength={500} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3 text-base" /></label>
            {msg && <p role="alert" className="mt-3 text-sm font-semibold text-red-600">{msg}</p>}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button disabled={busy} onClick={() => setSheet(null)} className="h-[52px] rounded-xl border border-slate-300 bg-white font-bold">Cancel</button>
              <button disabled={busy || (needsReason && remarks.trim().length < 3) || (needsDetails && bags === '')} onClick={submit} className="h-[52px] rounded-xl bg-[#FF6300] font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : msg ? 'Retry' : 'Confirm'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
export default function JobDetailPage() { return <Suspense fallback={<Spinner />}><DetailInner /></Suspense> }
