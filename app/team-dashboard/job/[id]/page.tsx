'use client'
// BAGDROP — Field job detail + status update (pickup or delivery leg).
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { staffApi, compressPhoto, StaffApiError } from '@/lib/staff-client'
import { useStaff } from '@/components/staff/StaffShell'
import { ErrorBox, Spinner, StatusBadge, DueBadge, fmtDate, fmtDateTime } from '@/components/staff/ui'
import { JOB, LABEL, mapsUrl, telUrl, type StaffJob } from '@/lib/staff-jobs'
import type { JobEvent } from '@/lib/field-ops'

interface Detail { job: StaffJob; history: JobEvent[]; options: { forward: string[]; exceptions: string[] } }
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
  const requestId = useRef('')

  const load = useCallback(async () => {
    try { setD(await staffApi<Detail>(`/api/staff/jobs/${id}?type=${type}`)); setError('') }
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

  if (error && !d) return <ErrorBox message={error} onRetry={load} />
  if (!d) return <Spinner />
  const { job, history, options } = d
  const maps = mapsUrl(job.address, job.city); const tel = telUrl(job.customer_phone)
  const nextStep = options.forward[0]
  const quick = options.forward.filter(s => s !== cfg.done)[0]

  return (
    <div className="space-y-4">
      <Link href={`/team-dashboard/jobs?type=${type}&scope=today`} className="text-sm font-semibold text-[#FF6300]">← Back</Link>
      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <p className="font-mono text-2xl font-extrabold text-[#0F2040]">{job.tracking_id}</p>
        <p className="mt-1 text-lg font-semibold">{job.customer_name}</p>
        <div className="mt-3 flex flex-wrap gap-2"><StatusBadge status={job.job_status} /><DueBadge due={job.due} />
          <span className="rounded-full bg-[#0F2040] px-2.5 py-1 text-xs font-bold text-white">{job.bags ?? '?'} bags</span></div>
        <dl className="mt-4 space-y-3 text-sm">
          <div><dt className="text-xs font-bold uppercase text-gray-500">{cfg.noun} when</dt>
            <dd className="text-xl font-extrabold text-[#FF6300]">{fmtDate(job.date)} · {job.time ?? 'time not set'}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-gray-500">{cfg.noun} address</dt>
            <dd>{job.address ?? <b className="text-red-600">Address missing</b>}{job.city && <b> · {job.city}</b>}</dd></div>
          {job.other_city && <div><dt className="text-xs font-bold uppercase text-gray-500">{type === 'pickup' ? 'Delivery destination' : 'Picked up from'}</dt><dd>{job.other_city}</dd></div>}
          {job.instructions && <div><dt className="text-xs font-bold uppercase text-gray-500">Instructions</dt><dd>{job.instructions}</dd></div>}
          <div><dt className="text-xs font-bold uppercase text-gray-500">Customer phone</dt><dd>{job.customer_phone ?? 'Missing'}</dd></div>
        </dl>
        {job.flags.length > 0 && <p className="mt-3 text-xs font-bold text-red-700">⚠ {job.flags.join(' · ')}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 text-center text-sm font-bold">
          {tel ? <a href={tel} className="rounded-xl bg-green-600 py-3 text-white">Call customer</a> : <span className="rounded-xl bg-gray-100 py-3 text-gray-400">No phone</span>}
          {maps ? <a href={maps} target="_blank" rel="noreferrer" className="rounded-xl bg-blue-600 py-3 text-white">Open in Maps</a> : <span className="rounded-xl bg-gray-100 py-3 text-gray-400">No address</span>}
        </div>
      </div>

      {job.due === 'issue' && <div className="rounded-xl bg-purple-50 p-4 text-sm font-semibold text-purple-900">Issue reported. The office has been notified and will reopen or reassign this job.</div>}
      {job.due === 'done' && <div className="rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-900">{cfg.noun} completed. Thank you.</div>}

      {job.assignee === 'other' && <div className="rounded-xl bg-gray-100 p-4 text-sm font-semibold text-gray-700">This job is assigned to another team member. You can view it but not update it.</div>}
      {job.assignee === 'unassigned' && (nextStep || options.exceptions.length > 0) && <div className="rounded-xl bg-sky-50 p-4 text-sm font-semibold text-sky-900">Nobody is assigned yet. Updating it will assign it to you.</div>}
      {job.assignee !== 'other' && (nextStep || options.exceptions.length > 0) && (
        <div className="space-y-2 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Update status</h2>
          {nextStep && nextStep !== cfg.done && <button onClick={() => open(nextStep)} className="w-full rounded-xl bg-[#FF6300] py-4 text-lg font-extrabold text-white">{LABEL[nextStep]}</button>}
          {options.forward.includes(cfg.done) && <button onClick={() => open(cfg.done)} className={`w-full rounded-xl py-4 text-lg font-extrabold text-white ${nextStep === cfg.done ? 'bg-[#FF6300]' : 'bg-green-700'}`}>{cfg.noun.toUpperCase()} COMPLETED</button>}
          {quick === undefined && null}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button onClick={() => open(cfg.failed)} className="rounded-xl bg-red-50 py-3 text-sm font-bold text-red-700">Customer unavailable / failed</button>
            <button onClick={() => open('rescheduled_issue')} className="rounded-xl bg-purple-50 py-3 text-sm font-bold text-purple-700">Reschedule / report issue</button>
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-500">History</h2>
        {history.length === 0 ? <p className="text-sm text-gray-500">No updates yet.</p> : (
          <ul className="space-y-3">{history.map(h => (
            <li key={h.id} className="border-l-4 border-[#FF6300] pl-3 text-sm">
              <p className="font-bold">{LABEL[h.to_status] ?? h.to_status}</p>
              <p className="text-xs text-gray-500">{fmtDateTime(h.created_at)} · {h.actor.replace('staff:', '')}</p>
              {h.bags_count !== null && <p className="text-xs">Bags: {h.bags_count}{h.bags_mismatch ? ' (differs from booking)' : ''}</p>}
              {h.remarks && <p className="text-xs">{h.remarks}</p>}{h.photos > 0 && <p className="text-xs">{h.photos} photo(s)</p>}
            </li>))}</ul>)}
      </div>

      {sheet && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/50" onClick={() => !busy && setSheet(null)}>
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5" onClick={e => e.stopPropagation()}>
            <h3 className="text-xl font-extrabold text-[#0F2040]">{LABEL[sheet]}</h3>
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
              <button disabled={busy} onClick={() => setSheet(null)} className="rounded-xl bg-gray-100 py-4 font-bold">Cancel</button>
              <button disabled={busy || (needsReason && remarks.trim().length < 3) || (needsDetails && bags === '')} onClick={submit} className="rounded-xl bg-[#FF6300] py-4 font-extrabold text-white disabled:opacity-50">{busy ? 'Saving…' : msg ? 'Retry' : 'Confirm'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
export default function JobDetailPage() { return <Suspense fallback={<Spinner />}><DetailInner /></Suspense> }
