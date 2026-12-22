'use client'
// BAGDROP — Field staff dashboard (phase 2). Shows only jobs assigned to the
// signed-in staff member: pickups and deliveries for today and tomorrow (IST).
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase'

type JobType = 'pickup' | 'delivery'
type Day = 'today' | 'tomorrow'

interface Job {
  id: string
  tracking_id: string
  customer_name: string | null
  customer_phone: string | null
  pickup_date?: string | null
  delivery_date?: string | null
  pickup_time?: string | null
  delivery_time?: string | null
  pickup_address?: string | null
  delivery_address?: string | null
  pickup_city?: string | null
  delivery_city?: string | null
  pickup_instructions?: string | null
  total_bags: number | null
  pickup_job_status?: string | null
  delivery_job_status?: string | null
}

const PICKUP_STEPS = ['assigned', 'accepted', 'on_the_way', 'reached_pickup', 'pickup_in_progress', 'pickup_completed']
const DELIVERY_STEPS = ['assigned', 'accepted', 'on_the_way', 'reached_delivery', 'delivery_in_progress', 'delivery_completed']
const LABEL: Record<string, string> = {
  assigned: 'Assigned', accepted: 'Accepted', on_the_way: 'On the way',
  reached_pickup: 'Reached pickup', pickup_in_progress: 'Pickup in progress', pickup_completed: 'Pickup completed',
  reached_delivery: 'Reached delivery', delivery_in_progress: 'Delivery in progress', delivery_completed: 'Delivery completed',
  pickup_failed: 'Pickup failed / customer unavailable', delivery_failed: 'Delivery failed / customer unavailable',
  rescheduled_issue: 'Rescheduled / issue reported',
}
const TABS: { type: JobType; day: Day; label: string }[] = [
  { type: 'pickup', day: 'today', label: "Today's pickups" },
  { type: 'delivery', day: 'today', label: "Today's deliveries" },
  { type: 'pickup', day: 'tomorrow', label: "Tomorrow's pickups" },
  { type: 'delivery', day: 'tomorrow', label: "Tomorrow's deliveries" },
]

function statusOf(job: Job, type: JobType): string | null {
  return (type === 'pickup' ? job.pickup_job_status : job.delivery_job_status) ?? null
}

export default function TeamDashboardPage() {
  const router = useRouter()
  const [token, setToken] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [jobs, setJobs] = useState<Record<number, Job[]>>({})
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async (accessToken: string) => {
    const results = await Promise.all(TABS.map(t =>
      fetch(`/api/staff/jobs?type=${t.type}&day=${t.day}`, { headers: { Authorization: `Bearer ${accessToken}` } })
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
    )).catch(status => {
      if (status === 401) return null
      setError('Could not load jobs. Check your connection and try again.')
      return undefined
    })
    if (results === null) {
      await supabaseBrowser.auth.signOut()
      router.replace('/team-login')
      return
    }
    if (results) setJobs(Object.fromEntries(results.map((r, i) => [i, r.jobs as Job[]])))
  }, [router])

  useEffect(() => {
    supabaseBrowser.auth.getSession().then(({ data }) => {
      if (!data.session) { router.replace('/team-login'); return }
      setToken(data.session.access_token)
      load(data.session.access_token)
    })
  }, [load, router])

  async function setStatus(job: Job, type: JobType, status: string) {
    if (!token) return
    setBusyId(job.id)
    setError('')
    const res = await fetch(`/api/staff/jobs/${job.id}/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, status }),
    })
    setBusyId(null)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? 'Update failed. Try again.')
      return
    }
    await load(token)
  }

  async function signOut() {
    await supabaseBrowser.auth.signOut()
    router.replace('/team-login')
  }

  const tab = TABS[active]
  const list = jobs[active] ?? []
  const steps = tab.type === 'pickup' ? PICKUP_STEPS : DELIVERY_STEPS

  return (
    <main className="min-h-screen bg-[#F5F7FA] pb-10">
      <header className="flex items-center justify-between bg-[#172334] px-4 py-4 text-white">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-orange-400">Bagdrop Field Team</p>
          <p className="text-base font-bold">My jobs</p>
        </div>
        <button onClick={signOut} className="rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold">Sign out</button>
      </header>

      <div className="grid grid-cols-2 gap-2 p-4">
        {TABS.map((t, i) => (
          <button key={t.label} onClick={() => setActive(i)}
            className={`rounded-xl border p-3 text-left ${i === active ? 'border-orange-400 bg-orange-50' : 'border-[#E5EAF0] bg-white'}`}>
            <p className="text-xs font-semibold text-[#758195]">{t.label}</p>
            <p className="mt-1 text-2xl font-bold text-[#172334]">{jobs[i]?.length ?? '—'}</p>
          </button>
        ))}
      </div>

      {error && <p className="mx-4 mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="space-y-3 px-4">
        {list.length === 0 && <p className="rounded-xl bg-white p-5 text-center text-sm text-[#758195]">No jobs here.</p>}
        {list.map(job => {
          const status = statusOf(job, tab.type)
          const idx = status === null ? 0 : steps.indexOf(status)
          const next = steps[idx + 1]
          const address = tab.type === 'pickup' ? job.pickup_address : job.delivery_address
          const city = tab.type === 'pickup' ? job.pickup_city : job.delivery_city
          const time = tab.type === 'pickup' ? job.pickup_time : job.delivery_time
          const fullAddress = [address, city].filter(Boolean).join(', ')
          return (
            <article key={job.id} className="rounded-2xl border border-[#E5EAF0] bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xl font-extrabold tracking-tight text-orange-600">{job.tracking_id}</p>
                <span className="rounded-full bg-[#F5F7FA] px-2.5 py-1 text-xs font-semibold text-[#172334]">
                  {job.total_bags ?? '—'} bags
                </span>
              </div>
              <p className="mt-2 text-base font-bold text-[#172334]">{job.customer_name ?? 'Customer'}</p>
              <p className="mt-1 text-sm font-semibold text-[#172334]">{time ?? 'Time not set'}</p>
              <p className="mt-1 text-sm text-[#4A5568]">{fullAddress || 'Address not set'}</p>
              {tab.type === 'pickup' && job.pickup_instructions && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">{job.pickup_instructions}</p>
              )}
              <p className="mt-3 text-sm">
                Status: <span className="font-semibold text-[#172334]">{status ? LABEL[status] ?? status : 'Not started'}</span>
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2">
                {job.customer_phone && (
                  <a href={`tel:${job.customer_phone}`} className="rounded-lg border border-[#E5EAF0] py-2.5 text-center text-sm font-semibold text-[#172334]">Call customer</a>
                )}
                {fullAddress && (
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`} target="_blank" rel="noopener noreferrer"
                    className="rounded-lg border border-[#E5EAF0] py-2.5 text-center text-sm font-semibold text-[#172334]">Open in Maps</a>
                )}
              </div>

              {next && (
                <button disabled={busyId === job.id} onClick={() => setStatus(job, tab.type, next)}
                  className="mt-3 w-full rounded-lg bg-orange-500 py-3 text-base font-semibold text-white shadow-sm hover:bg-orange-600 disabled:opacity-60">
                  {busyId === job.id ? 'Saving…' : `Mark: ${LABEL[next]}`}
                </button>
              )}
              {status !== null && !status.endsWith('completed') && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button disabled={busyId === job.id} onClick={() => setStatus(job, tab.type, tab.type === 'pickup' ? 'pickup_failed' : 'delivery_failed')}
                    className="rounded-lg border border-red-200 py-2.5 text-sm font-semibold text-red-600">Failed</button>
                  <button disabled={busyId === job.id} onClick={() => setStatus(job, tab.type, 'rescheduled_issue')}
                    className="rounded-lg border border-amber-200 py-2.5 text-sm font-semibold text-amber-700">Reschedule / issue</button>
                </div>
              )}
            </article>
          )
        })}
      </section>
    </main>
  )
}
