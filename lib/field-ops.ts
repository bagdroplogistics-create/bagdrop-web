// BAGDROP — Field Ops data layer (server only).
// Every query is scoped in SQL to ONE staff member (their pickup_staff_id /
// delivery_staff_id), to operational booking statuses, and to the staff
// member's test/real mode. Staff-facing results never include prices, payment
// data, emails or other customers' records.
import { supabaseAdmin } from '@/lib/supabase'
import { formatCustomerName } from '@/lib/constants'
import { normalizeCity } from '@/lib/city-normalize'
import {
  JOB, OPERATIONAL_STATUSES, PICKUP_DONE_MAIN, DELIVERY_DONE_MAIN, istDate, isIsoDate, sortJobs, toStaffJob, isOpen,
  type JobType, type StaffJob, type RawJobRow,
} from '@/lib/staff-jobs'
import type { StaffUser } from '@/lib/staff-auth'

export const MAX_ROWS = 500   // hard ceiling per request; a person never has this many open jobs

export type Scope = 'today' | 'tomorrow' | 'pending' | 'completed' | 'all' | 'date'
export const SCOPES: Scope[] = ['today', 'tomorrow', 'pending', 'completed', 'all', 'date']

const OPEN_PICKUP = ['assigned', 'accepted', 'on_the_way', 'reached_pickup', 'pickup_in_progress']
const OPEN_DELIVERY = ['assigned', 'accepted', 'on_the_way', 'reached_delivery', 'delivery_in_progress']

// A leg also counts as finished once the admin has moved the booking past it
// (e.g. marked it Picked Up / Delivered on the website), so the field app and
// the admin dashboard always agree. See lib/staff-jobs.ts effectiveJobStatus().
const doneMain = (type: JobType) => `(${(type === 'pickup' ? PICKUP_DONE_MAIN : DELIVERY_DONE_MAIN).join(',')})`
const notDoneByAdmin = (q: Q, type: JobType): Q => q.not('status', 'in', doneMain(type))
export const legFinishedFilter = (type: JobType) => `${JOB[type].statusCol}.eq.${JOB[type].done},status.in.${doneMain(type)}`

function selectCols(type: JobType, withOptional: boolean): string {
  const c = JOB[type]
  const cols = ['id', 'tracking_id', 'title', 'customer_name', 'customer_phone', 'status',
    'total_bags', 'from_city', 'to_city', c.dateCol, c.addrCol, c.statusCol, c.staffCol,
    // both legs, so every card can show pickup AND delivery date + location
    'pickup_date', 'time_slot', 'pickup_address', 'delivery_date', 'drop_address', 'total_amount']
  // time_slot always exists; delivery_time_slot / pickup_instructions are optional columns
  // some databases may not have yet — drop them on a retry instead of failing the app.
  if (type === 'pickup') { cols.push(c.timeCol); if (withOptional) cols.push('pickup_instructions', 'delivery_time_slot') }
  else if (withOptional) cols.push(c.timeCol)
  return Array.from(new Set(cols)).join(', ')
}

// Supabase's builder generics make the typed builder awkward to pass around; the
// builder is only ever used through this loose alias inside this file.
type Q = any // eslint-disable-line @typescript-eslint/no-explicit-any

function baseQuery(staff: StaffUser, type: JobType, cols: string, head = false): Q {
  const c = JOB[type]
  let q: Q = supabaseAdmin
    .from('bookings')
    .select(cols, head ? { count: 'exact', head: true } : undefined)
    .in('status', OPERATIONAL_STATUSES)
    .eq('is_test', staff.is_test)
  // Team-wide staff see every confirmed job; everyone else only their own.
  if (!staff.sees_all) q = q.eq(c.staffCol, staff.id)
  return q
}

function withAssignee(job: StaffJob, row: RawJobRow, type: JobType, staff: StaffUser): StaffJob {
  const owner = row[JOB[type].staffCol] as string | null | undefined
  return { ...job, assignee: owner === staff.id ? 'me' : owner ? 'other' : 'unassigned' }
}

function applyScope(q: Q, type: JobType, scope: Scope, date: string | null): Q {
  const c = JOB[type]
  const today = istDate(0)
  const open = type === 'pickup' ? OPEN_PICKUP : OPEN_DELIVERY
  switch (scope) {
    case 'today':    q = q.eq(c.dateCol, today); break
    case 'tomorrow': q = q.eq(c.dateCol, istDate(1)); break
    case 'date':     q = q.eq(c.dateCol, date ?? today); break
    case 'pending':
      q = notDoneByAdmin(q.lte(c.dateCol, today).or(`${c.statusCol}.is.null,${c.statusCol}.in.(${open.join(',')})`), type)
      break
    case 'completed':
      q = q.or(legFinishedFilter(type)).gte(c.dateCol, istDate(-14))
      break
    case 'all':
      // Everything still on the person's plate, plus issues; finished work lives under Completed.
      q = notDoneByAdmin(q.or(`${c.statusCol}.is.null,${c.statusCol}.neq.${c.done}`), type)
      break
  }
  return q
}

export interface JobFilters {
  type: JobType
  scope: Scope
  date?: string | null
  city?: string | null     // normalized city key, from the location summary
  status?: string | null
  q?: string | null
  page?: number
  pageSize?: number
}

export interface JobPage { jobs: StaffJob[]; total: number; page: number; pages: number }

async function runJobs(staff: StaffUser, f: JobFilters): Promise<RawJobRow[]> {
  const c = JOB[f.type]
  const date = isIsoDate(f.date) ? f.date : null
  for (const withOptional of [true, false]) {
    let q = applyScope(baseQuery(staff, f.type, selectCols(f.type, withOptional)), f.type, f.scope, date)
    q = q.order(c.dateCol, { ascending: f.scope !== 'completed', nullsFirst: false }).limit(MAX_ROWS)
    const { data, error } = await q
    if (!error) return (data ?? []) as RawJobRow[]
    if (!withOptional) throw new Error(error.message)
    console.warn('[field-ops] retrying without optional columns:', error.message)
  }
  return []
}

export async function loadJobs(staff: StaffUser, f: JobFilters): Promise<JobPage> {
  const rows = await runJobs(staff, f)
  const now = Date.now()
  let jobs = rows.map(r => withAssignee(toStaffJob(r, f.type, formatCustomerName, now), r, f.type, staff))

  if (f.city) jobs = jobs.filter(j => normalizeCity(j.city) === f.city)
  if (f.status && f.status !== 'all') jobs = jobs.filter(j => j.job_status === f.status)
  const needle = (f.q ?? '').trim().toLowerCase().slice(0, 60)
  if (needle) {
    jobs = jobs.filter(j =>
      (j.tracking_id ?? '').toLowerCase().includes(needle)
      || j.customer_name.toLowerCase().includes(needle)
      || (j.address ?? '').toLowerCase().includes(needle))
  }
  jobs = sortJobs(jobs)
  if (f.scope === 'completed') jobs.reverse()   // most recent first

  const pageSize = Math.min(Math.max(f.pageSize ?? 25, 1), 100)
  const total = jobs.length
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(Math.max(f.page ?? 1, 1), pages)
  return { jobs: jobs.slice((page - 1) * pageSize, page * pageSize), total, page, pages }
}

/** One job, only if it belongs to this staff member's leg. Null otherwise (same answer for "missing" and "not yours"). */
export async function loadJob(staff: StaffUser, type: JobType, id: string): Promise<StaffJob | null> {
  for (const withOptional of [true, false]) {
    const { data, error } = await baseQuery(staff, type, selectCols(type, withOptional)).eq('id', id).maybeSingle()
    if (!error) return data ? withAssignee(toStaffJob(data as RawJobRow, type, formatCustomerName), data as RawJobRow, type, staff) : null
    if (!withOptional) throw new Error(error.message)
  }
  return null
}

// ─── Summary cards ──────────────────────────────────────────────────────────
export interface LegSummary {
  today_total: number
  today_done: number
  tomorrow_total: number
  pending: number            // open work dated today or earlier (includes overdue)
  completed_today: number
}
export interface Summary { pickup: LegSummary; delivery: LegSummary; date: string }

async function count(staff: StaffUser, type: JobType, scope: Scope, extra?: (q: Q) => Q): Promise<number> {
  const c = JOB[type]
  let q = applyScope(baseQuery(staff, type, c.dateCol, true), type, scope, null)
  if (extra) q = extra(q)
  const { count: n, error } = await q
  if (error) throw new Error(error.message)
  return n ?? 0
}

async function legSummary(staff: StaffUser, type: JobType): Promise<LegSummary> {
  const [today_total, today_done, tomorrow_total, pending] = await Promise.all([
    count(staff, type, 'today'),
    count(staff, type, 'today', q => q.or(legFinishedFilter(type))),
    count(staff, type, 'tomorrow'),
    count(staff, type, 'pending'),
  ])
  return { today_total, today_done, tomorrow_total, pending, completed_today: today_done }
}

export async function loadSummary(staff: StaffUser): Promise<Summary> {
  const [pickup, delivery] = await Promise.all([legSummary(staff, 'pickup'), legSummary(staff, 'delivery')])
  return { pickup, delivery, date: istDate(0) }
}

// ─── Location grouping ──────────────────────────────────────────────────────
export interface LocationRow {
  key: string               // normalized city, passed back as ?city=
  label: string             // city as it appears on the bookings (title-cased) — never invented
  branch: string | null     // matched branch from the branches master, if any
  total: number
  pending: number
  completed: number
  issues: number
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b\w/g, m => m.toUpperCase())
}

/** Groups the person's jobs for one date by the booking's city, matched to the branch master. No guessing from address text. */
export async function loadLocations(staff: StaffUser, type: JobType, date: string): Promise<LocationRow[]> {
  const [{ jobs }, { data: branches }] = await Promise.all([
    loadJobs(staff, { type, scope: 'date', date, pageSize: 100 }),
    supabaseAdmin.from('branches').select('branch_name, city').eq('is_active', true),
  ])
  const byKey = new Map<string, LocationRow>()
  for (const j of jobs) {
    const key = normalizeCity(j.city) || 'unknown'
    let row = byKey.get(key)
    if (!row) {
      const br = (branches ?? []).find(b => normalizeCity(b.city) === key)
      row = {
        key, label: j.city ? titleCase(j.city.replace(/\s*\(.*?\)\s*/g, ' ').trim()) : 'City not set',
        branch: br?.branch_name ?? null, total: 0, pending: 0, completed: 0, issues: 0,
      }
      byKey.set(key, row)
    }
    row.total++
    if (j.due === 'done') row.completed++
    else if (j.due === 'issue') row.issues++
    else if (isOpen(type, j.job_status)) row.pending++
  }
  return [...byKey.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
}

// ─── History ────────────────────────────────────────────────────────────────
export interface JobEvent {
  id: string
  from_status: string | null
  to_status: string
  actor: string
  remarks: string | null
  bags_count: number | null
  bags_mismatch: boolean
  photos: number
  created_at: string
}

export async function loadJobHistory(bookingId: string, type: JobType): Promise<JobEvent[]> {
  const { data } = await supabaseAdmin
    .from('field_job_events')
    .select('id, from_status, to_status, actor, remarks, bags_count, bags_mismatch, evidence_paths, created_at')
    .eq('booking_id', bookingId).eq('job_type', type)
    .order('created_at', { ascending: false }).limit(50)
  return (data ?? []).map(e => ({
    id: e.id, from_status: e.from_status, to_status: e.to_status, actor: e.actor,
    remarks: e.remarks, bags_count: e.bags_count, bags_mismatch: !!e.bags_mismatch,
    photos: Array.isArray(e.evidence_paths) ? e.evidence_paths.length : 0, created_at: e.created_at,
  }))
}

export const EVIDENCE_BUCKET = 'field-job-evidence'
