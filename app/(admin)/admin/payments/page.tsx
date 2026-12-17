'use client'

import type { ProofFile } from '@/lib/payment-proof-files'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  CreditCard, Search, RefreshCw, ChevronDown,
  CheckCircle, XCircle, Clock, AlertCircle, Plus, X, Save, FileText, Loader2,
  Paperclip, Trash2, Upload, Download, GitMerge, Pencil, Check,
} from 'lucide-react'
import { getRoleFromSession, can } from '@/lib/roles'
import type { AdminRole } from '@/lib/admin-auth'
import { formatCustomerName } from '@/lib/constants'
import { INVOICE_COMPANY, INVOICE_BANK } from '@/lib/company-info'
import { amountInWords } from '@/lib/number-to-words'

interface Payment {
  id:                string
  payment_id:        string
  booking_id:        string | null
  title?:            string | null
  customer_name:     string
  customer_phone:    string
  amount:            number
  payment_method:    string
  payment_status:    string
  payment_reference: string | null
  notes:             string | null
  verified_by:       string | null
  verified_at:       string | null
  refund_amount:     number | null
  created_at:        string
  // Not a real row in `payments` -- derived from a confirmed booking that
  // has no payment logged yet (see app/api/admin/payments/route.ts). Has no
  // real payments.id to Verify/Refund against; the id is "booking:<uuid>"
  // purely so the frontend has a stable React key.
  is_synthetic?:     boolean
  // Matches Zoho Books' Payments Received columns — computed server-side,
  // see the enrichment in GET /api/admin/payments.
  invoice_number?:   string | null
  unused_amount?:    number
  // Files uploaded via the Record Payment form's Attachments field — see
  // supabase/migrations/20260818c_payment_attachments.sql and
  // app/api/admin/payments/[id]/attachments/route.ts. Absent/undefined for
  // synthetic booking-derived rows and any payment created before this
  // column existed.
  attachments?: { url: string; filename: string; size: number; type: string; uploaded_at: string }[]
  // Booking-workflow payment-proof screenshots for the same booking (filled by GET /api/admin/payments).
  proof_files?: ProofFile[]
  // Payment Acknowledgement + Payment Receipt automation (2026-09-07) —
  // see lib/payment-receipt-notification.ts. Set once Accounts approves
  // this payment's verification; absent/undefined for any payment created
  // before supabase/migrations/20260907_payment_receipt_acknowledgement.sql
  // was run, or for a synthetic booking-derived row (never has a real
  // payments.id to send a receipt for).
  receipt_pdf_url?:          string | null
  receipt_email_status?:     string | null
  receipt_email_sent_at?:    string | null
  receipt_email_error?:      string | null
  receipt_whatsapp_status?:  string | null
  receipt_whatsapp_sent_at?: string | null
  receipt_whatsapp_error?:   string | null
  // Which month this payment counts toward in the Monthly Breakdown / month
  // filter — the linked booking's completed_month_override ?? pickup_date,
  // computed server-side (GET /api/admin/payments). NOT the same thing as
  // created_at (the Date column, still the real date the money was
  // collected — untouched). Founder-reported 2026-09-16 (Ms. Kanak,
  // BDP-2026-0017, ₹78,750 advance paid in Sept for a December pickup):
  // confirmed the collection date shown is correct, but Month-wise Payment
  // Received should report by the booking's operational month.
  reporting_month_date?: string | null
  // The linked booking's pickup date (YYYY-MM-DD) — shown in the table so a payment's
  // inquiry month is visible at a glance. Null for a payment with no linked booking.
  pickup_date?: string | null
  booking_tracking_id?: string | null
  month_source?: 'payment_date' | 'month_override' | 'pickup_date'
}

// This filter/badge set covers two different value spaces that GET
// /api/admin/payments merges into one list: real `payments` rows (own
// status can be pending / pending_verification / paid / rejected / failed /
// refunded) and synthetic per-booking rows for confirmed bookings with no
// logged payment (status here is the booking's own derived aggregate —
// pending / partially_paid / pending_verification / approved_pending /
// paid). partially_paid, pending_verification and rejected were added by
// the Full/Partial/VIP/Verification payment-accounting rework (2026-08-19)
// — see lib/payment-status.ts.
const STATUS_CFG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  pending:              { label: 'Pending',              color: '#d97706', bg: '#fef3c7', icon: <Clock className="h-3 w-3" /> },
  partially_paid:       { label: 'Partially Paid',        color: '#ea580c', bg: '#ffedd5', icon: <Clock className="h-3 w-3" /> },
  pending_verification: { label: 'Under Verification',    color: '#d97706', bg: '#fef3c7', icon: <Clock className="h-3 w-3" /> },
  approved_pending:     { label: 'Approved (Unpaid)',     color: '#d97706', bg: '#fef3c7', icon: <Clock className="h-3 w-3" /> },
  paid:                 { label: 'Paid',                  color: '#16a34a', bg: '#dcfce7', icon: <CheckCircle className="h-3 w-3" /> },
  rejected:             { label: 'Rejected',              color: '#dc2626', bg: '#fee2e2', icon: <XCircle className="h-3 w-3" /> },
  failed:               { label: 'Failed',                color: '#dc2626', bg: '#fee2e2', icon: <XCircle className="h-3 w-3" /> },
  refunded:             { label: 'Refunded',              color: '#7c3aed', bg: '#ede9fe', icon: <AlertCircle className="h-3 w-3" /> },
}

const METHOD_LABELS: Record<string, string> = {
  upi: 'UPI', qr: 'QR Code', bank: 'Bank Transfer', cash: 'Cash',
}

function Badge({ status }: { status: string }) {
  const c = STATUS_CFG[status] ?? { label: status, color: '#6b7280', bg: '#f3f4f6', icon: null }
  return (
    <span style={{ color: c.color, background: c.bg }}
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
      {c.icon}{c.label}
    </span>
  )
}

function fmtDate(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
// For the <input type="date"> value attribute — local YYYY-MM-DD, not the
// UTC-shifted result toISOString().slice(0,10) would give near midnight IST.
function toDateInputValue(d: string) {
  const dt = new Date(d)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}
function fmtRs(n: number) { return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 }) }

// Full edit for any row — fix a wrong name, phone, amount, mode, reference, date or note.
// Only the fields that actually changed are sent (sending an unchanged amount would reset the
// receipt status). A "From Booking" row has no payment record, so it edits the booking's name only.
function EditPaymentModal({ p, adminKey, onSaved, onClose }: { p: Payment; adminKey: string; onSaved: () => void; onClose: () => void }) {
  const synthetic = !!p.is_synthetic
  const [title, setTitle]         = useState(p.title ?? '')
  const [name, setName]           = useState(p.customer_name)
  const [phone, setPhone]         = useState(p.customer_phone)
  const [amount, setAmount]       = useState(String(p.amount))
  const [method, setMethod]       = useState(p.payment_method)
  const [reference, setReference] = useState(p.payment_reference ?? '')
  const [date, setDate]           = useState(toDateInputValue(p.created_at))
  const [notes, setNotes]         = useState(p.notes ?? '')
  const [sync, setSync]           = useState(true)
  const origMonth = monthKey(p.reporting_month_date ?? p.created_at)
  const [reportMonth, setReportMonth] = useState(origMonth)
  const [saving, setSaving]       = useState(false)
  const [err, setErr]             = useState('')
  const [files, setFiles]         = useState<File[]>([])
  const inp = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none'

  async function save() {
    setErr('')
    if (name.trim().length < 2) { setErr('Enter the customer name.'); return }
    const amt = Number(amount)
    if (!synthetic && (!Number.isFinite(amt) || amt < 0)) { setErr('Enter a valid amount.'); return }
    const body: Record<string, unknown> = {}
    if (name.trim() !== p.customer_name) body.customer_name = name.trim()
    if ((title || '') !== (p.title ?? '')) body.title = title
    if (!synthetic) {
      if (phone.trim() !== p.customer_phone) body.customer_phone = phone.trim()
      if (amt !== Number(p.amount)) body.amount = amt
      if (method !== p.payment_method) body.payment_method = method
      if (reference.trim() !== (p.payment_reference ?? '')) body.payment_reference = reference.trim()
      if (date !== toDateInputValue(p.created_at)) body.payment_date = date
      if (notes.trim() !== (p.notes ?? '')) body.notes = notes.trim()
    }
    const monthChanged = !!p.booking_id && /^\d{4}-\d{2}$/.test(reportMonth) && reportMonth !== origMonth
    if (Object.keys(body).length === 0 && !monthChanged && files.length === 0) { onClose(); return }
    setSaving(true)
    // Payment screenshot / receipt: attach to this payment (same endpoint as the Record Payment form).
    if (files.length > 0 && !synthetic) {
      for (const f of files) {
        const fd = new FormData()
        fd.append('file', f)
        const up = await fetch(`/api/admin/payments/${p.id}/attachments`, {
          method: 'POST', headers: { 'x-admin-key': adminKey }, body: fd,
        })
        if (!up.ok) { const uj = await up.json().catch(() => ({})); setErr(uj.error ?? `Could not upload ${f.name}.`); setSaving(false); return }
      }
      if (Object.keys(body).length === 0 && !monthChanged) { onSaved(); return }
    }
    try {
      // Move the booking to another reporting month (affects Payments, Dashboard and Reports alike).
      if (monthChanged) {
        const mr = await fetch(`/api/admin/bookings/${p.booking_id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
          body: JSON.stringify({ completed_month_override: `${reportMonth}-01` }),
        })
        if (!mr.ok) { const mj = await mr.json().catch(() => ({})); setErr(mj.error ?? 'Could not change the month.'); setSaving(false); return }
        if (Object.keys(body).length === 0) { onSaved(); return }
      }
      let res: Response
      if (synthetic) {
        // booking-derived row: edit the booking itself
        res = await fetch(`/api/admin/bookings/${p.booking_id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
          body: JSON.stringify({ customer_name: body.customer_name, title: body.title }),
        })
      } else {
        res = await fetch(`/api/admin/payments/${p.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
          body: JSON.stringify({ ...body, sync_booking: sync }),
        })
      }
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { setErr(j.error ?? 'Could not save.'); setSaving(false); return }
      onSaved()
    } catch { setErr('Network error. Try again.'); setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-gray-900">Edit payment</h3>
            <p className="font-mono text-xs text-orange-600">{p.payment_id}</p>
          </div>
          <button onClick={onClose} className="rounded p-1 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-[110px_1fr] gap-3">
            <label className="text-xs font-semibold text-gray-600">Title
              <select value={title} onChange={e => setTitle(e.target.value)} className={inp + ' mt-1'}>
                <option value="">—</option>
                {['Mr.', 'Mrs.', 'Ms.', 'M/S'].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-gray-600">Customer name
              <input value={name} onChange={e => setName(e.target.value)} className={inp + ' mt-1'} />
            </label>
          </div>
          {synthetic ? (
            <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800">This row comes from the booking and has no payment logged yet, so only the name can be edited here. Use Log Payment to record the money.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-gray-600">Phone
                  <input value={phone} onChange={e => setPhone(e.target.value)} className={inp + ' mt-1'} />
                </label>
                <label className="text-xs font-semibold text-gray-600">Amount (₹)
                  <input type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} className={inp + ' mt-1'} />
                </label>
                <label className="text-xs font-semibold text-gray-600">Mode
                  <select value={method} onChange={e => setMethod(e.target.value)} className={inp + ' mt-1'}>
                    {Object.entries(METHOD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-gray-600">Payment date
                  <input type="date" value={date} onChange={e => setDate(e.target.value)} className={inp + ' mt-1'} />
                </label>
              </div>
              <label className="block text-xs font-semibold text-gray-600">Reference #
                <input value={reference} onChange={e => setReference(e.target.value)} className={inp + ' mt-1'} />
              </label>
              <label className="block text-xs font-semibold text-gray-600">Notes
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className={inp + ' mt-1'} />
              </label>
              {p.booking_id && (
                <label className="flex items-start gap-2 text-xs text-gray-600">
                  <input type="checkbox" checked={sync} onChange={e => setSync(e.target.checked)} className="mt-0.5" />
                  <span>Also update the name on the linked booking and lead</span>
                </label>
              )}
              {Number(amount) !== Number(p.amount) && p.payment_status === 'paid' && (
                <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Changing the amount re-arms the payment receipt so it can be resent with the new value.</p>
              )}
            </>
          )}
          <div className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-xs text-gray-600">
            <p>
              Linked booking: <b className="font-mono">{p.booking_tracking_id ?? (p.booking_id ? 'yes' : 'none')}</b>
              {' · '}Counts toward <b>{monthLabel(origMonth)}</b>
              {' '}({p.month_source === 'month_override' ? 'booking month override'
                : p.month_source === 'pickup_date' ? 'booking pickup date'
                : 'payment date, because no booking month is available'})
            </p>
            {p.booking_id ? (
              <label className="mt-2 block font-semibold">Report under month
                <input type="month" value={reportMonth} onChange={e => setReportMonth(e.target.value)} className={inp + ' mt-1 max-w-[200px]'} />
              </label>
            ) : (
              <p className="mt-1 text-amber-700">Not linked to a booking. Change the payment date above to move it to another month.</p>
            )}
          </div>
          {!synthetic && (
            <div>
              <label className="block text-xs font-semibold text-gray-700">Payment screenshot / receipt</label>
              <input type="file" multiple accept="image/*,application/pdf" onChange={e => setFiles(Array.from(e.target.files ?? []))}
                className="mt-1 block w-full text-xs text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-orange-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-orange-700" />
              {files.length > 0 && <p className="mt-1 text-xs text-gray-500">{files.length} file(s) will be attached when you save.</p>}
            </div>
          )}
          {err && <p className="text-xs text-red-600">{err}</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} disabled={saving} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600">Cancel</button>
          <button onClick={save} disabled={saving} className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
          </button>
        </div>
      </div>
    </div>
  )
}

// Month-wise breakdown — groups by reporting_month_date (server-computed —
// see that field's comment on the Payment interface above), NOT created_at
// (the Date column, which stays the real date the money was collected).
// Founder-reported 2026-09-16 (Ms. Kanak, ₹78,750 paid in Sept as an
// advance for a December pickup): confirmed the collection date is
// correct, but Month-wise Payment Received should count toward the
// booking's own operational month instead. "YYYY-MM" sorts correctly as a
// plain string, so no numeric/Date parsing needed for the ordering.
function monthKey(iso: string) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

// ── Record Payment modal ────────────────────────────────────────
// Zoho Books "Invoice Payment" / "Customer Advance" layout — Customer
// Name search, Amount Received, Bank Charges, Payment Date, an
// auto-generated Payment#, Payment Mode, Deposit To, Reference#, a Tax
// Deducted toggle, an Unpaid Invoices table to apply the payment against
// (Invoice Payment tab only), and a running Amount Received / Used /
// Excess summary. Deliberately has NO Attachments section — this app has
// no file-upload storage wired up for payments, and a button that looks
// like it uploads but silently does nothing would be worse than not
// having it; a real Attachments feature is a separate follow-up if wanted.
interface PaymentFormPrefill {
  booking_id?: string; customer_name?: string; customer_phone?: string
  amount?: string; payment_status?: string; notes?: string
}

interface CustomerSearchResult {
  title: string | null; name: string; phone: string; email: string | null
}

interface UnpaidInvoiceRow {
  id: string; invoice_number: string; invoice_date: string | null
  total_amount: number; booking_id: string | null
}

function todayStr() { return new Date().toISOString().slice(0, 10) }

function RecordPaymentModal({ adminKey, initial, onSaved, onClose }: { adminKey: string; initial?: PaymentFormPrefill; onSaved: () => void; onClose: () => void }) {
  const [tab, setTab] = useState<'invoice' | 'advance'>('invoice')

  const [form, setForm] = useState({
    customer_name: initial?.customer_name ?? '',
    // Populated when a customer is picked from search (pickCustomer below)
    // so the resulting payment row stores their real title instead of
    // letting payments.title fall back to its DB default ('Mr.') — see
    // lib/constants.ts's resolveCustomerTitle, used server-side either way
    // as a fallback if this is left blank (manually-typed name).
    title: '' as string,
    customer_phone: initial?.customer_phone ?? '',
    amount: initial?.amount ?? '',
    bank_charges: '',
    payment_date: todayStr(),
    payment_method: 'upi',
    payment_reference: '',
    notes: initial?.notes ?? '',
  })
  const [taxDeducted, setTaxDeducted] = useState(false)
  const [tdsAmount,   setTdsAmount]   = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }))

  // ── Customer search (skipped entirely when `initial` already pins the
  // exact booking/customer — the "Log Payment" flow from a synthetic row) ──
  const customerLocked = !!initial
  const [custQ,       setCustQ]       = useState('')
  const [custResults,  setCustResults] = useState<CustomerSearchResult[]>([])
  const [custOpen,     setCustOpen]    = useState(false)
  const [custLoading,  setCustLoading] = useState(false)

  useEffect(() => {
    if (customerLocked || !custOpen) return
    setCustLoading(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/customers/search?key=${adminKey}&q=${encodeURIComponent(custQ.trim())}`)
        const j   = await res.json()
        setCustResults(res.ok ? (j.customers ?? []) : [])
      } catch { setCustResults([]) }
      setCustLoading(false)
    }, 250)
    return () => clearTimeout(t)
  }, [custQ, custOpen, adminKey, customerLocked])

  function pickCustomer(c: CustomerSearchResult) {
    setForm(f => ({ ...f, customer_name: c.name, customer_phone: c.phone, title: c.title ?? '' }))
    setCustQ(''); setCustResults([]); setCustOpen(false)
  }

  // ── Existing bookings for the picked customer (Customer Advance tab) ──
  // Lets the advance payment link to the booking that already exists, so its
  // screenshot and receipt stay with that booking instead of a duplicate inquiry.
  const [linkBookings,  setLinkBookings]  = useState<{ id: string; tracking_id: string | null; status: string | null; pickup_date: string | null; total_amount: number | null }[]>([])
  const [linkBookingId, setLinkBookingId] = useState('')
  useEffect(() => {
    if (customerLocked || tab !== 'advance' || !form.customer_phone.trim()) {
      setLinkBookings([]); setLinkBookingId(''); return
    }
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ key: adminKey, phone: form.customer_phone.trim() })
        const res = await fetch(`/api/admin/payments/customer-bookings?${qs}`)
        const j = await res.json()
        const list = res.ok ? (j.bookings ?? []) : []
        setLinkBookings(list)
        setLinkBookingId(list[0]?.id ?? '')
      } catch { setLinkBookings([]); setLinkBookingId('') }
    }, 300)
    return () => clearTimeout(t)
  }, [form.customer_phone, tab, customerLocked, adminKey])

  // ── Unpaid invoices for the selected customer (Invoice Payment tab) ──
  const [unpaidInvoices,  setUnpaidInvoices]  = useState<UnpaidInvoiceRow[]>([])
  const [invoicesLoading, setInvoicesLoading] = useState(false)
  const [selectedInvoice, setSelectedInvoice] = useState<UnpaidInvoiceRow | null>(null)
  const [appliedAmount,   setAppliedAmount]   = useState('')

  useEffect(() => {
    if (customerLocked || tab !== 'invoice' || !form.customer_phone.trim()) {
      setUnpaidInvoices([]); setSelectedInvoice(null); setAppliedAmount(''); return
    }
    setInvoicesLoading(true)
    const t = setTimeout(async () => {
      try {
        const qs  = new URLSearchParams({ key: adminKey, search: form.customer_phone.trim(), limit: '100' })
        const res = await fetch(`/api/admin/invoices?${qs}`)
        const j   = await res.json()
        const rows: UnpaidInvoiceRow[] = res.ok
          ? (j.invoices ?? [])
              .filter((r: { generated?: boolean; payment_status?: string }) => r.generated && r.payment_status !== 'paid')
              .map((r: { id: string; invoice_number: string; invoice_date: string | null; total_amount: number; booking_id: string | null }) => ({
                id: r.id, invoice_number: r.invoice_number, invoice_date: r.invoice_date,
                total_amount: Number(r.total_amount ?? 0), booking_id: r.booking_id,
              }))
          : []
        setUnpaidInvoices(rows)
      } catch { setUnpaidInvoices([]) }
      setInvoicesLoading(false)
    }, 300)
    return () => clearTimeout(t)
  }, [form.customer_phone, tab, adminKey, customerLocked])

  function toggleInvoice(row: UnpaidInvoiceRow) {
    if (selectedInvoice?.id === row.id) {
      setSelectedInvoice(null); setAppliedAmount('')
    } else {
      setSelectedInvoice(row)
      const received = Number(form.amount) || 0
      setAppliedAmount(String(Math.min(received || row.total_amount, row.total_amount)))
    }
  }

  const amountReceived = Number(form.amount) || 0
  const amountUsed      = selectedInvoice ? (Number(appliedAmount) || 0) : 0
  const amountExcess    = Math.max(0, amountReceived - amountUsed)

  // ── Attachments ──────────────────────────────────────────────────
  // Files are picked here and held as plain browser File objects (there's
  // no payments.id to upload against until the row is actually inserted),
  // then uploaded one-by-one to /api/admin/payments/{id}/attachments right
  // after a successful save — same "create row, then attach" ordering
  // app/api/admin/bookings/[id]/payment-proof/route.ts uses server-side.
  // Same allowed-type / size / count limits as that route, enforced here
  // too so a bad file is rejected before the user even hits Save.
  const MAX_ATTACHMENTS  = 5
  const MAX_ATTACH_BYTES = 10 * 1024 * 1024
  const ALLOWED_ATTACH_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])

  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [uploadingAttachments, setUploadingAttachments] = useState(false)

  function addFiles(files: FileList | null) {
    if (!files) return
    setErr('')
    const next = [...pendingFiles]
    for (const f of Array.from(files)) {
      if (next.length >= MAX_ATTACHMENTS) { setErr(`Maximum ${MAX_ATTACHMENTS} attachments per payment.`); break }
      if (!ALLOWED_ATTACH_TYPES.has(f.type)) { setErr(`${f.name}: unsupported file type (use JPG/PNG/WEBP/HEIC or PDF).`); continue }
      if (f.size > MAX_ATTACH_BYTES) { setErr(`${f.name}: file too large (max 10MB).`); continue }
      next.push(f)
    }
    setPendingFiles(next)
  }
  function removeFile(idx: number) { setPendingFiles(fs => fs.filter((_, i) => i !== idx)) }
  function fmtBytes(n: number) { return n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB` }

  async function save(status: 'pending' | 'paid') {
    if (!form.customer_name.trim() || !form.customer_phone.trim()) { setErr('Select or enter a customer.'); return }
    if (!amountReceived) { setErr('Amount Received is required.'); return }
    if (!form.payment_date) { setErr('Payment Date is required.'); return }
    setSaving(true); setErr('')

    const bookingId = initial?.booking_id || (tab === 'invoice' ? selectedInvoice?.booking_id : linkBookingId) || ''

    const res = await fetch('/api/admin/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({
        customer_name:      form.customer_name.trim(),
        title:              form.title || undefined,
        customer_phone:     form.customer_phone.trim(),
        amount:             amountReceived,
        bank_charges:       form.bank_charges ? Number(form.bank_charges) : 0,
        payment_date:       form.payment_date,
        payment_method:     form.payment_method,
        payment_reference:  form.payment_reference.trim(),
        notes:              form.notes.trim(),
        booking_id:         bookingId,
        tds_deducted:       taxDeducted,
        tds_amount:         taxDeducted ? (tdsAmount ? Number(tdsAmount) : null) : null,
        payment_status:     status,
      }),
    })
    if (!res.ok) { const j = await res.json().catch(() => ({})); setErr(j.error ?? 'Failed to save payment'); setSaving(false); return }

    const { payment, duplicate } = await res.json()

    // Server-side duplicate-resubmission guard (POST /api/admin/payments/
    // route.ts, 2026-09-16 fix) — a real 'paid' payment for this exact
    // amount already existed for this booking within the last 30 minutes,
    // so the server reused it instead of inserting a new row / sending a
    // second Payment Received receipt. Stop here rather than closing
    // silently, so it's clear nothing new was recorded.
    if (duplicate) {
      setErr('Already recorded — a payment of this exact amount was logged for this booking within the last 30 minutes, so no duplicate entry or second receipt was created.')
      setSaving(false)
      return
    }

    if (pendingFiles.length > 0 && payment?.id) {
      setUploadingAttachments(true)
      for (const f of pendingFiles) {
        const fd = new FormData()
        fd.append('file', f)
        try {
          const upRes = await fetch(`/api/admin/payments/${payment.id}/attachments`, {
            method: 'POST', headers: { 'x-admin-key': adminKey }, body: fd,
          })
          if (!upRes.ok) console.error('[RecordPaymentModal] attachment upload failed:', await upRes.text())
        } catch (e) {
          // Payment itself is already saved — an attachment failure shouldn't
          // block the flow or lose the recorded payment, just log it.
          console.error('[RecordPaymentModal] attachment upload error:', e)
        }
      }
      setUploadingAttachments(false)
    }

    onSaved()
  }

  const inp    = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400'
  const sel    = inp + ' bg-white'
  const inpRO  = inp + ' cursor-not-allowed bg-gray-50 text-gray-400'
  const lbl    = 'mb-1.5 block text-xs font-semibold text-gray-600'
  const reqLbl = lbl + ' after:ml-0.5 after:text-red-400 after:content-["*"]'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 pt-4">
          <div className="flex gap-6">
            {(['invoice', 'advance'] as const).map(t => (
              <button key={t} onClick={() => !customerLocked && setTab(t)}
                disabled={customerLocked}
                className={`border-b-2 pb-3 text-sm font-semibold ${tab === t ? 'border-orange-500 text-gray-900' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
                {t === 'invoice' ? 'Invoice Payment' : 'Customer Advance'}
              </button>
            ))}
          </div>
          <button onClick={onClose} className="mb-2"><X className="h-5 w-5 text-gray-400" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {initial && (
            <p className="mb-4 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700">
              Prefilled from a confirmed booking with no payment logged yet.
            </p>
          )}

          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            {/* Customer Name */}
            <div className="relative col-span-2">
              <label className={reqLbl}>Customer Name</label>
              {customerLocked ? (
                <input value={`${form.customer_name} · ${form.customer_phone}`} readOnly className={inpRO} />
              ) : (
                <>
                  <input
                    value={form.customer_name}
                    onChange={e => { setForm(f => ({ ...f, customer_name: e.target.value, title: '' })); setCustQ(e.target.value) }}
                    onFocus={() => setCustOpen(true)}
                    onBlur={() => setTimeout(() => setCustOpen(false), 160)}
                    placeholder="Select Customer" className={inp} />
                  {custOpen && (
                    <div className="absolute left-0 top-full z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-xl">
                      {custLoading ? (
                        <div className="px-3 py-3 text-xs text-gray-400">Searching…</div>
                      ) : custResults.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-gray-400">No customers found</div>
                      ) : custResults.map(c => (
                        <button key={c.phone} onMouseDown={() => pickCustomer(c)}
                          className="block w-full border-b border-gray-50 px-3 py-2 text-left last:border-0 hover:bg-orange-50">
                          <p className="text-sm font-semibold text-gray-800">{formatCustomerName(c.title, c.name) || c.name}</p>
                          <p className="text-xs text-gray-400">{c.phone}{c.email ? ` · ${c.email}` : ''}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div>
              <label className={reqLbl}>Amount Received</label>
              <input type="number" value={form.amount} onChange={set('amount')} placeholder="0.00" className={inp} />
            </div>
            <div>
              <label className={lbl}>Bank Charges (if any)</label>
              <input type="number" value={form.bank_charges} onChange={set('bank_charges')} placeholder="0.00" className={inp} />
            </div>

            <div>
              <label className={reqLbl}>Payment Date</label>
              <input type="date" value={form.payment_date} onChange={set('payment_date')} className={inp} />
            </div>
            <div>
              <label className={lbl}>Payment#</label>
              <input value="Auto-generated on save" readOnly className={inpRO} />
            </div>

            <div>
              <label className={lbl}>Payment Mode</label>
              <select value={form.payment_method} onChange={set('payment_method')} className={sel}>
                {Object.entries(METHOD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className={reqLbl}>Deposit To</label>
              <select value="bank" disabled className={sel + ' cursor-not-allowed text-gray-500'}>
                <option value="bank">{INVOICE_BANK.bankName}</option>
              </select>
            </div>

            <div>
              <label className={lbl}>Reference#</label>
              <input value={form.payment_reference} onChange={set('payment_reference')} placeholder="UTR / Cheque No." className={inp} />
            </div>
            <div>
              <label className={lbl}>Tax deducted?</label>
              <div className="flex items-center gap-4 pt-2 text-sm text-gray-700">
                <label className="flex items-center gap-1.5">
                  <input type="radio" checked={!taxDeducted} onChange={() => setTaxDeducted(false)} /> No Tax deducted
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" checked={taxDeducted} onChange={() => setTaxDeducted(true)} /> Yes, TDS
                </label>
              </div>
              {taxDeducted && (
                <input type="number" value={tdsAmount} onChange={e => setTdsAmount(e.target.value)}
                  placeholder="TDS amount (₹)" className={inp + ' mt-2'} />
              )}
            </div>
          </div>

          {/* Link to an existing booking (Customer Advance tab) */}
          {tab === 'advance' && !customerLocked && linkBookings.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-sm font-bold text-gray-800">Link to existing booking</p>
              <select value={linkBookingId} onChange={e => setLinkBookingId(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm">
                <option value="">No booking (standalone advance)</option>
                {linkBookings.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.tracking_id ?? b.id} · {b.status ?? '—'} · {b.pickup_date ?? 'no pickup date'} · ₹{Number(b.total_amount ?? 0).toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-500">Pick the customer's existing booking so this payment and its screenshot stay with it. Choose "No booking" only for a true standalone advance.</p>
            </div>
          )}

          {/* Unpaid Invoices */}
          {tab === 'invoice' && !customerLocked && (
            <div className="mt-6">
              <p className="mb-2 text-sm font-bold text-gray-800">Unpaid Invoices</p>
              <div className="overflow-hidden rounded-lg border border-gray-200">
                <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 text-left text-gray-500">
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2 font-semibold">Invoice Number</th>
                      <th className="px-3 py-2 text-right font-semibold">Invoice Amount</th>
                      <th className="px-3 py-2 text-right font-semibold">Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!form.customer_phone.trim() ? (
                      <tr><td colSpan={4} className="px-3 py-4 text-center text-gray-400">Select a customer to see their unpaid invoices.</td></tr>
                    ) : invoicesLoading ? (
                      <tr><td colSpan={4} className="px-3 py-4 text-center text-gray-400">Loading…</td></tr>
                    ) : unpaidInvoices.length === 0 ? (
                      <tr><td colSpan={4} className="px-3 py-4 text-center text-gray-400">There are no unpaid invoices for this customer.</td></tr>
                    ) : unpaidInvoices.map(row => (
                      <tr key={row.id} onClick={() => toggleInvoice(row)}
                        className={`cursor-pointer border-t border-gray-100 ${selectedInvoice?.id === row.id ? 'bg-orange-50' : 'hover:bg-gray-50'}`}>
                        <td className="px-3 py-2 text-gray-600">{fmtDate(row.invoice_date)}</td>
                        <td className="px-3 py-2 font-mono font-bold text-orange-600">{row.invoice_number}</td>
                        <td className="px-3 py-2 text-right text-gray-700">{fmtRs(row.total_amount)}</td>
                        <td className="px-3 py-2 text-right">
                          {selectedInvoice?.id === row.id ? (
                            <input type="number" value={appliedAmount} onClick={e => e.stopPropagation()}
                              onChange={e => setAppliedAmount(e.target.value)}
                              className="w-24 rounded border border-orange-300 px-2 py-1 text-right text-xs" />
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>

              <div className="mt-3 flex flex-col items-end gap-1 text-xs">
                <div className="flex w-56 justify-between"><span className="text-gray-500">Amount Received</span><span className="font-semibold text-gray-800">{fmtRs(amountReceived)}</span></div>
                <div className="flex w-56 justify-between"><span className="text-gray-500">Amount used for Payments</span><span className="font-semibold text-gray-800">{fmtRs(amountUsed)}</span></div>
                <div className="flex w-56 justify-between"><span className="text-gray-500">Amount Refunded</span><span className="font-semibold text-gray-800">₹0</span></div>
                <div className="flex w-56 justify-between border-t border-gray-200 pt-1"><span className="font-semibold text-amber-600">Amount in Excess</span><span className="font-bold text-amber-600">{fmtRs(amountExcess)}</span></div>
              </div>
            </div>
          )}

          <div className="mt-6">
            <label className={lbl}>Notes (internal use)</label>
            <textarea value={form.notes} onChange={set('notes')} rows={2} className={inp} placeholder="Any additional notes…" />
          </div>

          <div className="mt-6">
            <label className={lbl}>Attachments</label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-200 px-4 py-4 text-sm text-gray-500 hover:border-orange-300 hover:bg-orange-50/50">
              <Upload className="h-4 w-4" />
              Upload File
              <span className="text-xs text-gray-400">(JPG, PNG, PDF · max 10MB · up to {MAX_ATTACHMENTS})</span>
              <input type="file" className="hidden" multiple
                accept="image/jpeg,image/jpg,image/png,image/webp,image/heic,image/heif,application/pdf"
                onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
            </label>

            {pendingFiles.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {pendingFiles.map((f, i) => (
                  <div key={`${f.name}-${i}`} className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs">
                    <span className="flex items-center gap-2 truncate text-gray-700">
                      <Paperclip className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 text-gray-400">{fmtBytes(f.size)}</span>
                    </span>
                    <button onClick={() => removeFile(i)} className="shrink-0 text-gray-400 hover:text-red-500">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {err && <p className="mt-3 text-xs text-red-500">{err}</p>}
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={() => save('pending')} disabled={saving || uploadingAttachments}
            className="rounded-lg border border-gray-200 px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            Save as Draft
          </button>
          <button onClick={() => save('paid')} disabled={saving || uploadingAttachments}
            className="flex items-center gap-2 rounded-lg bg-orange-500 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
            <Save className="h-4 w-4" />
            {uploadingAttachments ? 'Uploading attachments…' : saving ? 'Saving…' : 'Save as Paid'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Payment Receipt panel ───────────────────────────────────────
// Zoho Books-style "Payment Receipt" detail view, opened by clicking a
// payment's Payment# in the table below. Mirrors Zoho's own layout field-
// for-field: company header, PAYMENT RECEIPT title, Payment Date/Reference
// Number/Payment Mode + a green Amount Received box, Amount Received In
// Words, Received From (customer + billing address) / Authorized
// Signature, a "Payment for" table linking the invoice it was applied to,
// Deposit To / Notes, and a Journal section. The Journal entry is the one
// fully deterministic double-entry every accounting system produces for a
// simple invoice payment — Debit the deposit account, Credit Accounts
// Receivable, both equal to the payment amount — so showing it isn't
// inventing data, just the mechanical consequence of the payment amount
// and deposit account this app already knows for certain.
interface PaymentReceiptInvoice {
  invoice_number: string; invoice_date: string | null; total_amount: number; customer_address: string | null
}
interface PaymentReceiptDetail {
  payment: Payment
  invoice: PaymentReceiptInvoice | null
  customer_address: string | null
  unused_amount: number
  proof_files?: ProofFile[]
}

function fmtRs2(n: number) {
  return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function fmtDateLong(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function PaymentReceiptPanel({ paymentId, adminKey, onClose }: { paymentId: string; adminKey: string; onClose: () => void }) {
  const [detail,  setDetail]  = useState<PaymentReceiptDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [err,     setErr]     = useState('')
  // Payment Acknowledgement + Payment Receipt — Retry (see
  // app/api/admin/payments/[id]/send-receipt/route.ts). Tracks which
  // channel is currently retrying so only that button shows a spinner.
  const [retrying, setRetrying] = useState<'email' | 'whatsapp' | null>(null)
  // Amount correction — Founder-reported 2026-09-08: a payment-proof row
  // correctly clamped to ₹0 (already-recorded-elsewhere case — see
  // app/api/admin/bookings/[id]/payment-proof/route.ts) still generated a
  // confusing "₹0.00 received" customer receipt. There was no way to fix
  // an existing payment's amount at all before this — PATCHing it here
  // also resets receipt_*_status server-side (see the route) so the
  // now-unlocked Retry buttons below can resend a corrected receipt.
  const [editingAmount, setEditingAmount] = useState(false)
  const [amountDraft,   setAmountDraft]   = useState('')
  const [savingAmount,  setSavingAmount]  = useState(false)

  async function saveAmount() {
    const n = Number(amountDraft)
    if (!Number.isFinite(n) || n < 0) { alert('Enter a valid, non-negative amount'); return }
    setSavingAmount(true)
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ amount: n }),
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        alert('Could not update amount: ' + (e.error ?? 'Unknown error'))
        return
      }
      setEditingAmount(false)
      await loadDetail()
    } catch {
      alert('Could not update amount — network error')
    } finally {
      setSavingAmount(false)
    }
  }

  const loadDetail = useCallback(() => {
    setLoading(true); setErr('')
    return fetch(`/api/admin/payments/${paymentId}?key=${adminKey}`)
      .then(async res => {
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not load payment')
        return res.json()
      })
      .then(j => setDetail(j))
      .catch(e => setErr(e.message ?? 'Could not load payment'))
      .finally(() => setLoading(false))
  }, [paymentId, adminKey])

  useEffect(() => {
    let cancelled = false
    loadDetail().then(() => {
      if (cancelled) return
    })
    return () => { cancelled = true }
  }, [loadDetail])

  async function retryNotification(channel: 'email' | 'whatsapp') {
    setRetrying(channel)
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}/send-receipt`, {
        method: 'POST',
        headers: { 'x-admin-key': adminKey },
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        alert('Could not resend: ' + (e.error ?? 'Unknown error'))
        return
      }
      await loadDetail()
    } catch (e) {
      alert('Could not resend: ' + (e instanceof Error ? e.message : 'Network error'))
    } finally {
      setRetrying(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="flex h-full w-full max-w-3xl flex-col bg-gray-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3.5">
          <h2 className="text-base font-bold text-gray-900">
            Payment Receipt {detail?.payment.payment_id ? `— ${detail.payment.payment_id}` : ''}
          </h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-orange-400" /></div>
          ) : err ? (
            <div className="flex items-center justify-center py-24 text-sm text-red-500">{err}</div>
          ) : detail ? (
            <div className="relative mx-auto max-w-2xl overflow-hidden rounded-lg border border-gray-200 bg-white px-10 pb-10 pt-16 shadow-sm">
              {detail.payment.payment_status === 'paid' && (
                // Corner ribbon — confined to a small clipped box right in the
                // top-left corner (classic "folded corner" pattern) instead of
                // a long diagonal banner cutting across the card, which used
                // to sit right on top of the logo/company name. The extra
                // pt-16 on the card above (was p-10 on all sides) also gives
                // the ribbon clear space above the logo row.
                <div className="absolute left-0 top-0 h-24 w-24 overflow-hidden">
                  <div className="absolute left-[-32px] top-[18px] w-[120px] rotate-[-45deg] bg-green-600 py-1 text-center shadow-sm">
                    <span className="text-[11px] font-bold tracking-widest text-white">Paid</span>
                  </div>
                </div>
              )}

              {/* Company header */}
              <div className="flex items-start gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/logo-icon.png" alt="" className="h-14 w-11 shrink-0" />
                <div>
                  <p className="text-base font-bold text-gray-900">{INVOICE_COMPANY.name}</p>
                  <p className="mt-1 text-xs text-gray-500">{INVOICE_COMPANY.addressLine1}</p>
                  <p className="text-xs text-gray-500">{INVOICE_COMPANY.addressLine2}</p>
                  <p className="text-xs text-gray-500">GSTIN: {INVOICE_COMPANY.gstin}</p>
                  <p className="text-xs text-gray-500">{INVOICE_COMPANY.phone} · {INVOICE_COMPANY.email}</p>
                  <p className="text-xs text-gray-500">{INVOICE_COMPANY.web}</p>
                </div>
              </div>

              <div className="my-6 border-t border-gray-200" />
              <h3 className="text-center text-lg font-bold tracking-wide text-gray-900">PAYMENT RECEIPT</h3>
              <div className="my-6 border-t border-gray-200" />

              {/* Payment meta + Amount box */}
              <div className="flex items-start justify-between gap-6">
                <div className="space-y-2 text-sm">
                  <div className="flex gap-6"><span className="w-40 text-gray-500">Payment Date</span><span className="font-semibold text-gray-900">{fmtDateLong(detail.payment.created_at)}</span></div>
                  <div className="flex gap-6"><span className="w-40 text-gray-500">Reference Number</span><span className="font-semibold text-gray-900">{detail.payment.payment_reference || '—'}</span></div>
                  <div className="flex gap-6"><span className="w-40 text-gray-500">Payment Mode</span><span className="font-semibold text-gray-900">{METHOD_LABELS[detail.payment.payment_method] ?? detail.payment.payment_method}</span></div>
                  <div className="flex gap-6"><span className="w-40 text-gray-500">Amount Received In Words</span><span className="font-semibold text-gray-900">{amountInWords(Number(detail.payment.amount))}</span></div>
                </div>
                <div className="shrink-0 rounded-lg bg-green-600 px-6 py-4 text-center">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-green-100">Amount Received</p>
                  {editingAmount ? (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        type="number" min="0" step="0.01" autoFocus
                        value={amountDraft}
                        onChange={e => setAmountDraft(e.target.value)}
                        className="w-24 rounded border-0 px-1.5 py-1 text-right text-sm font-bold text-gray-900"
                      />
                      <button onClick={saveAmount} disabled={savingAmount}
                        className="rounded bg-white/90 px-2 py-1 text-[11px] font-bold text-green-700 hover:bg-white disabled:opacity-50">
                        {savingAmount ? '…' : 'Save'}
                      </button>
                      <button onClick={() => setEditingAmount(false)} disabled={savingAmount}
                        className="text-[11px] text-green-100 hover:text-white">✕</button>
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center justify-center gap-2">
                      <p className="text-xl font-bold text-white">{fmtRs2(detail.payment.amount)}</p>
                      <button
                        onClick={() => { setAmountDraft(String(detail.payment.amount)); setEditingAmount(true) }}
                        title="Correct this payment's amount"
                        className="text-[11px] font-semibold text-green-100 underline decoration-dotted underline-offset-2 hover:text-white">
                        correct
                      </button>
                    </div>
                  )}
                </div>
              </div>
              {editingAmount && (
                <p className="mt-1 text-right text-[11px] text-amber-600">
                  Saving will also re-arm the Receipt Retry buttons below if a receipt was already sent, so a corrected one can go out.
                </p>
              )}

              <div className="my-6 border-t border-gray-200" />

              {/* Received From / Signature */}
              <div className="flex items-start justify-between gap-6">
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">Received From</p>
                  <p className="font-semibold text-blue-700">{formatCustomerName(detail.payment.title, detail.payment.customer_name) || detail.payment.customer_name}</p>
                  {detail.customer_address && (
                    <p className="mt-1 max-w-xs whitespace-pre-line text-xs text-gray-500">{detail.customer_address}</p>
                  )}
                  {detail.payment.customer_phone && <p className="mt-1 text-xs text-gray-500">{detail.payment.customer_phone}</p>}
                </div>
                <div className="mt-8 shrink-0 text-center">
                  <div className="w-36 border-t border-gray-300 pt-1.5 text-xs font-semibold text-gray-600">Authorized Signature</div>
                </div>
              </div>

              {/* Payment for */}
              <div className="mt-8">
                <p className="mb-2 text-sm font-bold text-gray-800">Payment for</p>
                <div className="overflow-hidden rounded-lg border border-gray-200">
                  <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-gray-50 text-left text-gray-500">
                        <th className="px-3 py-2 font-semibold">Invoice Number</th>
                        <th className="px-3 py-2 font-semibold">Invoice Date</th>
                        <th className="px-3 py-2 text-right font-semibold">Invoice Amount</th>
                        <th className="px-3 py-2 text-right font-semibold">Payment Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.invoice ? (
                        <tr className="border-t border-gray-100">
                          <td className="px-3 py-2 font-mono font-bold text-orange-600">{detail.invoice.invoice_number}</td>
                          <td className="px-3 py-2 text-gray-700">{fmtDateLong(detail.invoice.invoice_date)}</td>
                          <td className="px-3 py-2 text-right text-gray-700">{fmtRs2(detail.invoice.total_amount)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-gray-900">{fmtRs2(Number(detail.payment.amount) - detail.unused_amount)}</td>
                        </tr>
                      ) : (
                        <tr className="border-t border-gray-100">
                          <td colSpan={4} className="px-3 py-3 text-center text-gray-400">
                            {detail.unused_amount > 0 ? 'Not yet applied to an invoice — fully unused' : 'No linked invoice'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  </div>
                </div>
                {detail.unused_amount > 0 && (
                  <p className="mt-1.5 text-right text-xs font-semibold text-amber-600">Unused Amount: {fmtRs2(detail.unused_amount)}</p>
                )}
              </div>

              <div className="my-6 border-t border-gray-200" />

              <div className="space-y-1 text-xs">
                <p><span className="font-semibold text-gray-700">Deposit To:</span> <span className="text-gray-500">{INVOICE_BANK.bankName}</span></p>
                {detail.payment.notes && (
                  <p><span className="font-semibold text-gray-700">Notes:</span> <span className="text-gray-500">{detail.payment.notes}</span></p>
                )}
              </div>

              {!!(detail.payment.attachments?.length || detail.proof_files?.length) && (
                <>
                  <div className="my-6 border-t border-gray-200" />
                  <div>
                    <p className="mb-2 text-xs font-semibold text-gray-700">Attachments &amp; payment proof</p>
                    <div className="space-y-1.5">
                      {[...(detail.payment.attachments ?? []), ...(detail.proof_files ?? [])].map(a => (
                        <a key={a.url} href={a.url} target="_blank" rel="noopener noreferrer"
                          className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs hover:bg-gray-100">
                          <span className="flex items-center gap-2 truncate text-gray-700">
                            <Paperclip className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                            <span className="truncate">{a.filename}</span>
                          </span>
                          <Download className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                        </a>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="my-6 border-t border-gray-200" />

              {/* Journal — see the component-level comment above for why
                  this is a real, deterministic double-entry and not
                  fabricated ledger data. */}
              <div>
                <div className="mb-4 border-b border-gray-200">
                  <span className="inline-block border-b-2 border-blue-600 pb-2 text-sm font-semibold text-blue-700">Journal</span>
                </div>
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs text-gray-400">
                    Amount is displayed in your base currency{' '}
                    <span className="ml-1 rounded bg-green-600 px-1.5 py-0.5 text-[10px] font-bold text-white">INR</span>
                  </p>
                  <div className="flex overflow-hidden rounded-md border border-gray-200 text-xs">
                    <span className="bg-gray-100 px-3 py-1 font-medium text-gray-700">Accrual</span>
                    <span className="px-3 py-1 text-gray-400">Cash</span>
                  </div>
                </div>
                <p className="mb-2 text-sm font-bold text-gray-800">
                  {detail.invoice ? `Invoice Payment  -  ${detail.invoice.invoice_number}` : 'Payment'}
                </p>
                <div className="overflow-x-auto rounded-lg border border-gray-200">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-gray-50 text-left text-gray-500">
                        <th className="px-3 py-2 font-semibold">Account</th>
                        <th className="px-3 py-2 text-right font-semibold">Debit</th>
                        <th className="px-3 py-2 text-right font-semibold">Credit</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-t border-gray-100">
                        <td className="px-3 py-2 text-gray-700">{INVOICE_BANK.bankName}</td>
                        <td className="px-3 py-2 text-right text-gray-700">{fmtRs2(detail.payment.amount)}</td>
                        <td className="px-3 py-2 text-right text-gray-700">0.00</td>
                      </tr>
                      <tr className="border-t border-gray-100">
                        <td className="px-3 py-2 text-blue-700">Accounts Receivable</td>
                        <td className="px-3 py-2 text-right text-gray-700">0.00</td>
                        <td className="px-3 py-2 text-right text-gray-700">{fmtRs2(detail.payment.amount)}</td>
                      </tr>
                      <tr className="border-t-2 border-gray-300 font-bold text-gray-900">
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-right">{fmtRs2(detail.payment.amount)}</td>
                        <td className="px-3 py-2 text-right">{fmtRs2(detail.payment.amount)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Customer Notification — Payment Acknowledgement + Receipt
                  automation (2026-09-07). Only shown for a Paid payment —
                  sendPaymentReceiptAcknowledgment() only ever fires once
                  Accounts has approved verification, so there's nothing to
                  show for any other status. See
                  lib/payment-receipt-notification.ts / app/api/admin/
                  payments/[id]/send-receipt/route.ts. */}
              {detail.payment.payment_status === 'paid' && (
                <>
                  <div className="my-6 border-t border-gray-200" />
                  <div>
                    <p className="mb-3 text-sm font-bold text-gray-800">Customer Notification — Payment Acknowledgement &amp; Receipt</p>
                    <div className="space-y-2">
                      {([
                        { channel: 'email' as const,    label: 'Email + Receipt PDF', status: detail.payment.receipt_email_status,    sentAt: detail.payment.receipt_email_sent_at,    error: detail.payment.receipt_email_error },
                        { channel: 'whatsapp' as const, label: 'WhatsApp',            status: detail.payment.receipt_whatsapp_status, sentAt: detail.payment.receipt_whatsapp_sent_at, error: detail.payment.receipt_whatsapp_error },
                      ]).map(row => (
                        <div key={row.channel} className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold text-gray-700">{row.label}</span>
                            {row.status === 'sent' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 font-semibold text-green-700">
                                <CheckCircle className="h-3 w-3" /> Sent{row.sentAt ? ` · ${fmtDateLong(row.sentAt)}` : ''}
                              </span>
                            ) : row.status === 'failed' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700" title={row.error ?? undefined}>
                                <XCircle className="h-3 w-3" /> Failed{row.error ? ` — ${row.error}` : ''}
                              </span>
                            ) : row.status === 'skipped' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-gray-200 px-2 py-0.5 font-semibold text-gray-500" title={row.error ?? undefined}>
                                Skipped{row.error ? ` — ${row.error}` : ''}
                              </span>
                            ) : (
                              <span className="text-gray-400">Not sent yet</span>
                            )}
                          </div>
                          {row.status !== 'sent' && (
                            <button
                              onClick={() => retryNotification(row.channel)}
                              disabled={retrying === row.channel}
                              className="rounded-md border border-gray-200 bg-white px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-40">
                              {retrying === row.channel ? 'Retrying…' : 'Retry'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {detail.payment.receipt_pdf_url && (
                      <a href={detail.payment.receipt_pdf_url} target="_blank" rel="noopener noreferrer"
                        onClick={async (e) => {
                          // Rebuild first so the PDF always carries the current Payment Date.
                          e.preventDefault()
                          const w = window.open('', '_blank')
                          try {
                            const res = await fetch(`/api/admin/payments/${paymentId}/send-receipt?regenerate=1`, { method: 'POST', headers: { 'x-admin-key': adminKey } })
                            const j = await res.json().catch(() => ({}))
                            const url = j?.receipt?.receipt_pdf_url || detail.payment.receipt_pdf_url
                            if (w) w.location.href = url; else window.open(url, '_blank')
                            loadDetail()
                          } catch {
                            if (w) w.location.href = detail.payment.receipt_pdf_url as string
                          }
                        }}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">
                        <Download className="h-3 w-3" /> View generated Receipt PDF
                      </a>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

// ── Main Page ────────────────────────────────────────────────────
export default function PaymentsPage() {
  const router = useRouter()
  const [adminKey,  setAdminKey]  = useState('')
  const [role,      setRole]      = useState<AdminRole>(null)
  const [authed,    setAuthed]    = useState(false)
  const [renderLimit, setRenderLimit] = useState(100)
  const [rawPayments, setPayments] = useState<Payment[]>([])
  const [loading,   setLoading]   = useState(false)
  const [filter,    setFilter]    = useState('all')
  const [search,    setSearch]    = useState('')
  // Search is applied instantly in the browser on the already-loaded list (no server
  // round-trip per keystroke). The server is only hit when the status filter changes.
  const payments = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rawPayments
    const qd = q.replace(/\D/g, '')
    return rawPayments.filter(p => {
      const r = p as unknown as Record<string, unknown>
      const hay = [p.customer_name, p.customer_phone, p.payment_id, r.invoice_number, r.booking_tracking_id, r.payment_reference]
        .filter(Boolean).join(' ').toLowerCase()
      return hay.includes(q) || (qd.length >= 4 && String(p.customer_phone ?? '').replace(/\D/g, '').includes(qd))
    })
  }, [rawPayments, search])
  const [monthFilter, setMonthFilter] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [modalPrefill, setModalPrefill] = useState<PaymentFormPrefill | undefined>(undefined)
  const [updating,  setUpdating]  = useState<string | null>(null)
  // Payment Receipt panel — set to a real payments.id to open it; never
  // opened for synthetic (is_synthetic) rows, which have no real row to
  // fetch a receipt for.
  const [viewingPaymentId, setViewingPaymentId] = useState<string | null>(null)
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null)
  const [fixingDuplicates, setFixingDuplicates] = useState(false)
  // Bulk "Log as Paid from confirmation date" — Founder-confirmed
  // 2026-09-28: a large batch of "From Booking / no payment logged" rows
  // were actually paid at booking-confirmation time and just never
  // individually logged. Keyed by booking_id (Set) since that's what the
  // bulk endpoint needs; only ever populated with is_synthetic rows whose
  // payment_status is exactly 'pending' — see eligibleForBulk below, which
  // deliberately excludes 'approved_pending' (Skybird approved-without-
  // payment — must never be silently marked Paid).
  const [selectedForBulk, setSelectedForBulk] = useState<Set<string>>(new Set())
  const [bulkLogging, setBulkLogging] = useState(false)
  function eligibleForBulk(p: Payment): boolean { return !!p.is_synthetic && p.payment_status === 'pending' && !!p.booking_id }
  function toggleBulk(bookingId: string) {
    setSelectedForBulk(prev => {
      const next = new Set(prev)
      if (next.has(bookingId)) next.delete(bookingId); else next.add(bookingId)
      return next
    })
  }
  async function runBulkLog() {
    if (selectedForBulk.size === 0) return
    const names = visiblePayments.filter(p => p.booking_id && selectedForBulk.has(p.booking_id)).map(p => p.customer_name)
    if (!confirm(
      `Log ${selectedForBulk.size} booking(s) as Paid, backdated to each booking's own confirmation date (from status_history)?\n\n` +
      names.slice(0, 8).join(', ') + (names.length > 8 ? `, +${names.length - 8} more` : '') +
      `\n\nNo customer notification will be sent — these are backdated bookkeeping corrections, not new payment events.`
    )) return
    setBulkLogging(true)
    try {
      const res = await fetch('/api/admin/payments/bulk-log-from-confirmation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ booking_ids: Array.from(selectedForBulk) }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { alert(j.error ?? 'Bulk log failed'); return }
      const skippedLines = (j.skipped ?? []).map((s: { tracking_id: string | null; reason: string }) => `${s.tracking_id ?? '?'}: ${s.reason}`)
      alert(
        `Logged ${j.loggedCount} payment(s) as Paid.` +
        (j.skippedCount ? `\n\nSkipped ${j.skippedCount}:\n${skippedLines.join('\n')}` : '')
      )
      setSelectedForBulk(new Set())
      fetchPayments()
    } catch {
      alert('Network error — please try again')
    } finally {
      setBulkLogging(false)
    }
  }
  // Inline Payment Date correction — founder-reported 2026-09-05: a real
  // payment (Dinesh Patel, completed in August) had been logged a few days
  // late, so its created_at defaulted to today instead of the actual
  // payment date and it silently landed in the wrong month's bucket below,
  // with no way to fix it. editingDateId is a real payments.id (never set
  // for synthetic rows — see Payment.is_synthetic).
  const [editingDateId, setEditingDateId] = useState<string | null>(null)
  const [editingDateValue, setEditingDateValue] = useState('')
  const [savingDate, setSavingDate] = useState(false)

  // One-time cleanup utility (2026-08-26, founder-reported: BDP-2026-0008/
  // 0009, BDP-2026-0006/0007 showing as separate "Paid" rows for the same
  // real payment) — see app/api/admin/payments/fix-duplicate-uploads/
  // route.ts for the full explanation and the safety scoping (only merges
  // an unambiguous upload+non-upload pair on the same booking; anything
  // more complex is left for manual review, never guessed at). Uses
  // window.confirm/alert rather than a custom modal since this is a rare,
  // explicit utility action, not a everyday workflow step — matches this
  // page's existing refundPayment() convention just above.
  async function fixDuplicatePayments() {
    setFixingDuplicates(true)
    try {
      const previewRes = await fetch(`/api/admin/payments/fix-duplicate-uploads?key=${adminKey}`, {
        headers: { 'x-admin-key': adminKey },
      })
      const preview = await previewRes.json().catch(() => ({}))
      if (!previewRes.ok) { alert(preview.error ?? 'Scan failed'); return }

      if (!preview.fixable || preview.fixable.length === 0) {
        alert(preview.ambiguousCount > 0
          ? `No safe-to-auto-fix duplicates found. ${preview.ambiguousCount} booking(s) have a more complex payment pattern (more than 2 payments) and need manual review in the list below.`
          : 'No duplicate payments found — nothing to fix.')
        return
      }

      type FixablePreview = { customer_name: string; amount: number }
      const summary = (preview.fixable as FixablePreview[])
        .map(p => `• ${p.customer_name} — ${fmtRs(p.amount)}`)
        .join('\n')
      const confirmed = window.confirm(
        `Found ${preview.fixable.length} duplicate payment pair(s):\n\n${summary}\n\n` +
        `Each pair will be merged into a single entry (the payment-proof row is kept and upgraded; the redundant manually-recorded row is removed). ` +
        `No customer's actual paid amount changes. Proceed?`
      )
      if (!confirmed) return

      const fixRes = await fetch(`/api/admin/payments/fix-duplicate-uploads?key=${adminKey}`, {
        method: 'POST',
        headers: { 'x-admin-key': adminKey },
      })
      const result = await fixRes.json().catch(() => ({}))
      if (!fixRes.ok) { alert(result.error ?? 'Fix failed'); return }

      alert(
        `Merged ${result.mergedCount} duplicate payment pair(s).` +
        (result.failed?.length ? ` ${result.failed.length} failed — check server logs.` : '') +
        (result.ambiguousCount ? ` ${result.ambiguousCount} booking(s) still need manual review.` : '')
      )
      fetchPayments()
    } catch {
      alert('Network error — please try again')
    } finally {
      setFixingDuplicates(false)
    }
  }

  function openLogPaymentModal(p: Payment) {
    setModalPrefill({
      booking_id: p.booking_id ?? '',
      customer_name: p.customer_name,
      customer_phone: p.customer_phone,
      amount: String(p.amount),
      payment_status: p.payment_status === 'paid' ? 'paid' : 'pending',
      notes: 'Logged from confirmed booking (previously untracked in Payments)',
    })
    setShowModal(true)
  }

  useEffect(() => {
    const key = sessionStorage.getItem('bagdrop_admin_key')
    if (!key) { router.replace('/admin/login'); return }
    setAdminKey(key)
    setRole(getRoleFromSession())
    setAuthed(true)
  }, [router])

  const fetchPayments = useCallback(async () => {
    if (!adminKey) return
    setLoading(true)
    // limit=5000 — matches the ceiling GET /api/admin/payments already
    // fetches internally (admin-tool volumes only). Without an explicit
    // limit here, the API's own default of 50 silently truncated this page
    // to only the 50 most-recent payment/booking records (real + synthetic
    // combined, sorted newest-first) with NO pagination controls anywhere
    // on this page to reach anything older — so once total volume passed
    // 50, older real records (founder-reported 2026-09-05: Anuj Shah,
    // Jaydev Patel, Sachin Patel's ₹7,140 inquiry) simply vanished from the
    // Payments tab entirely, in every month, not just misfiled into the
    // wrong one. The Monthly Breakdown/month filter below only ever
    // operates on whatever's in `payments` state, so this was the true
    // root cause of records "disappearing," independent of the separate
    // created_at-vs-business-date fix above.
    const qs = `?key=${adminKey}&limit=5000${filter !== 'all' ? '&status=' + filter : ''}`
    // Stale-while-revalidate: show the last list for this filter instantly (this tab's session
    // cache), refresh from the server in the background.
    const ck = 'bagdrop_payments_cache:' + filter
    let hadCache = false
    try {
      const raw = sessionStorage.getItem(ck)
      if (raw) { setPayments(JSON.parse(raw)); hadCache = true }
    } catch { /* ignore bad cache */ }
    setLoading(!hadCache)
    try {
      const res = await fetch('/api/admin/payments' + qs, { cache: 'no-store' })
      if (res.ok) {
        const list = (await res.json()).payments ?? []
        setPayments(list)
        try { sessionStorage.setItem(ck, JSON.stringify(list)) } catch { /* storage full: skip */ }
      }
    } finally {
      setLoading(false)
    }
  }, [adminKey, filter])
  useEffect(() => { setRenderLimit(100) }, [search, filter, monthFilter])

  useEffect(() => { if (authed) fetchPayments() }, [authed, fetchPayments])

  async function verifyPayment(id: string) {
    setUpdating(id)
    await fetch(`/api/admin/payments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({ payment_status: 'paid' }),
    })
    setUpdating(null)
    fetchPayments()
  }

  async function refundPayment(id: string) {
    const reason = prompt('Reason for refund?')
    if (!reason) return
    // Founder-reported 2026-09-17 (BDA-2026-0163): this button used to only
    // ever send payment_status + refund_reason, never refund_amount — so
    // Dashboard Analytics' Refunds card (which filters on
    // payments.refund_amount > 0, see lib/dashboard-analytics-v2.ts) never
    // reflected a single refund issued through it. Defaults to the full
    // payment amount (the common case) but is editable for a partial
    // refund.
    const row = payments.find(p => p.id === id)
    const amtStr = prompt('Refund amount (₹)?', row ? String(row.amount) : '')
    if (!amtStr) return
    const refundAmount = Number(amtStr)
    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      alert('Enter a valid refund amount.')
      return
    }
    setUpdating(id)
    await fetch(`/api/admin/payments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({ payment_status: 'refunded', refund_reason: reason, refund_amount: refundAmount }),
    })
    setUpdating(null)
    fetchPayments()
  }

  // Repairs a row that's already marked Refunded but has no refund_amount
  // on it (₹0/blank) — the exact leftover state from every refund issued
  // through this button BEFORE the 2026-09-17 fix above (e.g. BDP-2026-0013,
  // Mr. Rakesh Patel: status Refunded, amount ₹5,250, but refund_amount
  // never got set, so it never counted on Dashboard Analytics' Refunds
  // card). The button above only ever shows for payment_status === 'paid',
  // so an already-refunded row like this had no way to be corrected — this
  // just PATCHes the missing refund_amount in directly, nothing else.
  async function fixRefundAmount(p: Payment) {
    const amtStr = prompt('This payment is marked Refunded but has no refund amount recorded. Enter the correct refund amount (₹):', String(p.amount))
    if (!amtStr) return
    const refundAmount = Number(amtStr)
    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      alert('Enter a valid refund amount.')
      return
    }
    setUpdating(p.id)
    await fetch(`/api/admin/payments/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({ refund_amount: refundAmount }),
    })
    setUpdating(null)
    fetchPayments()
  }

  function startEditDate(p: Payment) {
    setEditingDateId(p.id)
    setEditingDateValue(toDateInputValue(p.created_at))
  }

  async function saveEditDate(id: string) {
    if (!editingDateValue) return
    setSavingDate(true)
    await fetch(`/api/admin/payments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({ payment_date: editingDateValue }),
    })
    setSavingDate(false)
    setEditingDateId(null)
    fetchPayments()
  }

  // Counts as Collected on THIS page specifically — deliberately NOT the
  // shared countsTowardTotalPaid (which also excludes payment_method ===
  // 'upload'). Founder-reported 2026-09-16: Ms. Urmila Patel's approved
  // ₹5,250 payment-proof upload (BDP-2026-0001, the ONLY payment ever
  // recorded for her booking) was silently dropped from August's Collected
  // total, undercounting real money received by exactly that amount.
  // countsTowardTotalPaid's blanket "upload never counts" rule assumes an
  // upload row always has a real, non-upload duplicate sitting alongside it
  // for the same booking — true when recomputing a single booking's OWN
  // ledger sum (lib/payment-status.ts), where a genuine duplicate really
  // can still be present. It's NOT true here: `payments` (state above) came
  // from GET /api/admin/payments, which has ALREADY removed every upload
  // row that's redundant with a real payment for the same booking (see
  // that route's "Hide a redundant payment-proof upload" block). So any
  // upload row still present in this array is, by construction, the sole
  // recorded payment for its booking — real money the Payments page's own
  // Status column already shows as "Paid" — and must count here.
  function isCollectedHere(p: Payment): boolean { return p.payment_status === 'paid' }

  // Month-wise breakdown — built from the FULL (status/search-filtered but
  // not month-filtered) list, so it always shows every month at a glance
  // regardless of which month is currently selected below. Clicking a row
  // sets monthFilter to drill into that month's transactions in the table.
  const monthlySummary = useMemo(() => {
    const map = new Map<string, { count: number; collected: number; pending: number }>()
    for (const p of payments) {
      const key = monthKey(p.reporting_month_date ?? p.created_at)
      const cur = map.get(key) ?? { count: 0, collected: 0, pending: 0 }
      cur.count += 1
      if (isCollectedHere(p)) cur.collected += Number(p.amount)
      if (p.payment_method !== 'upload' && p.payment_status !== 'paid' && p.payment_status !== 'refunded') cur.pending += Number(p.amount)
      map.set(key, cur)
    }
    return Array.from(map.entries())
      .map(([key, v]) => ({ key, label: monthLabel(key), ...v }))
      .sort((a, b) => b.key.localeCompare(a.key))
  }, [payments])

  // Applies the month filter on top of whatever the server already
  // returned for the status/search filters — every summary card and the
  // table below read from this, so selecting a month narrows both
  // consistently, same as the existing status filter already does. Keyed
  // by reporting_month_date (same field Monthly Breakdown groups by above)
  // so clicking "December" in the breakdown actually shows Ms. Kanak's row
  // even though its Date column reads 9 Sept — otherwise the breakdown and
  // the filtered table would disagree about which month a payment is in.
  const visiblePayments = monthFilter === 'all'
    ? payments
    : payments.filter(p => monthKey(p.reporting_month_date ?? p.created_at) === monthFilter)

  // isCollectedHere, not countsTowardTotalPaid — see that function's
  // comment above for why an 'upload' row still present in this
  // already-deduplicated list must count toward Collected on this page.
  const totalPaid    = visiblePayments.filter(isCollectedHere).reduce((s, p) => s + Number(p.amount), 0)
  // Pending = confirmed/logged payments not yet paid and not refunded
  // (pending + approved_pending) — same definition used by the Payment
  // report in Reports & Analytics, so the two numbers agree. Upload rows
  // excluded here too — they're a verification trail, not money owed.
  const totalPending = visiblePayments.filter(p => p.payment_method !== 'upload' && p.payment_status !== 'paid' && p.payment_status !== 'refunded').reduce((s, p) => s + Number(p.amount), 0)

  // Founder-reported 2026-09-28: asked to "check all the data according to
  // paid status" for June/July/August after the Monthly Breakdown showed a
  // suspiciously large Pending figure for July. There was no way to hand
  // over the exact row-by-row data behind that total — the founder had to
  // eyeball the on-screen table one page at a time. This exports exactly
  // what's currently visible (respects the month/status/search filters
  // already applied above) as a CSV, including whether each row is a real
  // logged payment or a synthetic "booking confirmed, nothing logged yet"
  // row — that distinction is the difference between "genuinely
  // uncollected" and "collected but never recorded," which is the actual
  // question being asked.
  function exportCSV() {
    const header = ['Reporting Month', 'Date', 'Payment#', 'Customer', 'Phone', 'Amount', 'Status', 'Source', 'Booking ID']
    const rows = visiblePayments.map(p => [
      monthLabel(monthKey(p.reporting_month_date ?? p.created_at)),
      fmtDate(p.created_at),
      p.payment_id,
      p.customer_name,
      p.customer_phone,
      String(Number(p.amount)),
      STATUS_CFG[p.payment_status]?.label ?? p.payment_status,
      p.is_synthetic ? 'NOT LOGGED — booking confirmed, no payment recorded' : 'Logged payment',
      p.booking_id ?? '',
    ])
    const csv = [header, ...rows]
      .map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bagdrop-payments-${monthFilter === 'all' ? 'all' : monthFilter}-${todayStr()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (!authed) return null

  return (
    <>
      {showModal && (
        <RecordPaymentModal adminKey={adminKey} initial={modalPrefill}
          onSaved={() => { setShowModal(false); setModalPrefill(undefined); fetchPayments() }}
          onClose={() => { setShowModal(false); setModalPrefill(undefined) }} />
      )}

      {viewingPaymentId && (
        <PaymentReceiptPanel paymentId={viewingPaymentId} adminKey={adminKey} onClose={() => setViewingPaymentId(null)} />
      )}

      {editingPayment && (
        <EditPaymentModal p={editingPayment} adminKey={adminKey}
          onSaved={() => { setEditingPayment(null); fetchPayments() }}
          onClose={() => setEditingPayment(null)} />
      )}

      <div className="border-b border-gray-100 bg-white px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Payments</h1>
            <p className="mt-0.5 text-sm text-gray-400">
              {visiblePayments.length} transactions · {fmtRs(totalPaid)} collected
              {monthFilter !== 'all' && <span className="ml-1 font-semibold text-orange-500">— {monthLabel(monthFilter)}</span>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={exportCSV}
              title="Download the currently visible rows (respects the month/status/search filters above) as a CSV — marks each row as a real logged payment or a synthetic 'booking confirmed, nothing logged yet' row"
              className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">
              <Download className="h-4 w-4" />
              Export CSV
            </button>
            <button onClick={fixDuplicatePayments} disabled={fixingDuplicates}
              title="Scans for a payment-proof upload and a manually-recorded payment that duplicate the same real payment, and merges each pair into one entry"
              className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60">
              {fixingDuplicates ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitMerge className="h-4 w-4" />}
              Fix Duplicate Payments
            </button>
            <button onClick={() => setShowModal(true)}
              className="flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600">
              <Plus className="h-4 w-4" /> New
            </button>
          </div>
        </div>
      </div>

      <div className="px-6 py-6">
        {/* Summary */}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Total',         value: visiblePayments.length,                                             color: '#2563eb', bg: '#dbeafe' },
            { label: 'Collected',     value: fmtRs(totalPaid),                                           color: '#16a34a', bg: '#dcfce7' },
            { label: 'Pending',       value: fmtRs(totalPending),                                        color: '#d97706', bg: '#fef3c7' },
            { label: 'Refunded',      value: visiblePayments.filter(p => p.payment_status === 'refunded').length, color: '#7c3aed', bg: '#ede9fe' },
          ].map(c => (
            <div key={c.label} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-gray-500">{c.label}</p>
              <p className="mt-1.5 text-xl font-bold" style={{ color: c.color }}>{c.value}</p>
            </div>
          ))}
        </div>

        {/* Month-wise breakdown — spec: "month wise bifurcation for payment
            received so I can check monthly payment easily". Always shows
            every month regardless of the month filter below; clicking a
            row (or Clear) sets/resets it. */}
        {monthlySummary.length > 0 && (
          <div className="mb-5 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 px-4 py-2.5">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Monthly Breakdown</p>
              {monthFilter !== 'all' && (
                <button onClick={() => setMonthFilter('all')} className="text-xs font-semibold text-orange-500 hover:text-orange-600">
                  Clear month filter
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-xs font-semibold text-gray-500">
                    <th className="px-4 py-2">Month</th>
                    <th className="px-4 py-2">Transactions</th>
                    <th className="px-4 py-2">Collected</th>
                    <th className="px-4 py-2">Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {monthlySummary.map(m => (
                    <tr key={m.key}
                      onClick={() => setMonthFilter(monthFilter === m.key ? 'all' : m.key)}
                      className={`cursor-pointer transition-colors hover:bg-orange-50/40 ${monthFilter === m.key ? 'bg-orange-50' : ''}`}>
                      <td className="px-4 py-2.5 font-semibold text-gray-900">{m.label}</td>
                      <td className="px-4 py-2.5 text-gray-600">{m.count}</td>
                      <td className="px-4 py-2.5 font-semibold text-green-600">{fmtRs(m.collected)}</td>
                      <td className="px-4 py-2.5 font-semibold text-amber-600">{m.pending > 0 ? fmtRs(m.pending) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, phone, or payment ID…"
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-4 text-sm shadow-sm placeholder:text-gray-400 focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
          </div>
          <div className="relative">
            <select value={filter} onChange={e => setFilter(e.target.value)}
              className="appearance-none rounded-lg border border-gray-200 bg-white py-2 pl-3 pr-8 text-sm font-medium text-gray-700 shadow-sm focus:border-orange-400 focus:outline-none">
              <option value="all">All</option>
              {Object.entries(STATUS_CFG).map(([v, c]) => <option key={v} value={v}>{c.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          </div>
          <div className="relative">
            <select value={monthFilter} onChange={e => setMonthFilter(e.target.value)}
              className="appearance-none rounded-lg border border-gray-200 bg-white py-2 pl-3 pr-8 text-sm font-medium text-gray-700 shadow-sm focus:border-orange-400 focus:outline-none">
              <option value="all">All months</option>
              {monthlySummary.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          </div>
          <button onClick={fetchPayments} className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 shadow-sm">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {/* Bulk "Log as Paid from confirmation date" bar — only appears once
            at least one eligible row is checked. See eligibleForBulk/
            runBulkLog above and app/api/admin/payments/bulk-log-from-
            confirmation/route.ts for the full explanation. */}
        {selectedForBulk.size > 0 && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50 px-4 py-3">
            <p className="text-sm font-semibold text-orange-800">
              {selectedForBulk.size} booking{selectedForBulk.size === 1 ? '' : 's'} selected
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setSelectedForBulk(new Set())} className="text-xs font-semibold text-orange-700 hover:underline">
                Clear selection
              </button>
              <button onClick={runBulkLog} disabled={bulkLogging}
                className="flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                {bulkLogging ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Log as Paid (from confirmation date)
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-sm text-gray-400">Loading payments…</div>
          ) : visiblePayments.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <CreditCard className="mb-3 h-10 w-10 text-gray-200" />
              <p className="text-sm text-gray-400">
                {monthFilter !== 'all' ? `No payments recorded for ${monthLabel(monthFilter)}.` : 'No payments recorded yet.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500">
                      <input
                        type="checkbox"
                        title="Select all eligible unlogged rows currently visible"
                        checked={visiblePayments.some(eligibleForBulk) && visiblePayments.filter(eligibleForBulk).every(p => p.booking_id && selectedForBulk.has(p.booking_id))}
                        onChange={e => {
                          const eligible = visiblePayments.filter(eligibleForBulk).map(p => p.booking_id!) as string[]
                          setSelectedForBulk(e.target.checked ? new Set(eligible) : new Set())
                        }}
                      />
                    </th>
                    {['Date', 'Payment#', 'Pickup Date', 'Customer Name', 'Invoice#', 'Mode', 'Amount', 'Unused Amount', 'Status', 'Actions'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {visiblePayments.slice(0, renderLimit).map(p => (
                    <tr key={p.id} className={`transition-colors hover:bg-orange-50/30 ${p.is_synthetic ? 'bg-blue-50/20' : ''}`}>
                      <td className="px-4 py-3">
                        {eligibleForBulk(p) && (
                          <input
                            type="checkbox"
                            checked={selectedForBulk.has(p.booking_id!)}
                            onChange={() => toggleBulk(p.booking_id!)}
                          />
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {editingDateId === p.id ? (
                          <div className="flex items-center gap-1">
                            <input type="date" value={editingDateValue} onChange={e => setEditingDateValue(e.target.value)}
                              className="rounded border border-gray-200 px-1.5 py-0.5 text-xs" autoFocus />
                            <button onClick={() => saveEditDate(p.id)} disabled={savingDate}
                              className="rounded bg-green-50 p-1 text-green-600 hover:bg-green-100 disabled:opacity-40" title="Save date">
                              <Check className="h-3 w-3" />
                            </button>
                            <button onClick={() => setEditingDateId(null)} disabled={savingDate}
                              className="rounded bg-gray-50 p-1 text-gray-400 hover:bg-gray-100" title="Cancel">
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            {fmtDate(p.created_at)}
                            {/* Edit affordance only for real payments — a synthetic row has no
                                payments.id to PATCH a date onto (see openLogPaymentModal instead).
                                Always visible (not hover-only) — a hover-reveal icon here was easy
                                to miss entirely, per founder feedback 2026-09-07. */}
                            {!p.is_synthetic && (
                              <button onClick={() => startEditDate(p)} title="Correct payment date"
                                className="text-gray-400 hover:text-orange-500">
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-orange-600">
                        {/* Synthetic (booking-derived, no payment logged yet) rows have no
                            real payments.id, so there's no receipt to fetch — clicking opens
                            the same Log Payment flow as the Actions column's button instead
                            of a 404. Real rows open the actual Payment Receipt panel. */}
                        <button onClick={() => p.is_synthetic ? openLogPaymentModal(p) : setViewingPaymentId(p.id)}
                          className="inline-flex items-center gap-1.5 hover:underline">
                          <FileText className="h-3 w-3 shrink-0" /> {p.payment_id}
                        </button>
                        {!!(p.proof_files?.length || p.attachments?.length) && (
                          <span title="Payment proof attached" className="ml-1.5 inline-flex align-middle">
                            <Paperclip className="h-3 w-3 text-gray-400" />
                          </span>
                        )}
                        {p.is_synthetic && (
                          <span className="ml-1.5 inline-flex items-center rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            From Booking
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-gray-700">
                        {p.pickup_date ? fmtDate(p.pickup_date + 'T00:00:00') : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-900">{formatCustomerName(p.title, p.customer_name) || p.customer_name}</p>
                        <p className="text-xs text-gray-400">{p.customer_phone}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {p.invoice_number
                          ? <span className="font-mono font-bold text-orange-600">{p.invoice_number}</span>
                          : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{METHOD_LABELS[p.payment_method] ?? p.payment_method}</td>
                      <td className="px-4 py-3 font-bold text-gray-900">{fmtRs(p.amount)}</td>
                      <td className="px-4 py-3 text-xs">
                        {(p.unused_amount ?? 0) > 0
                          ? <span className="font-semibold text-amber-600">{fmtRs(p.unused_amount ?? 0)}</span>
                          : <span className="text-gray-400">₹0</span>}
                      </td>
                      <td className="px-4 py-3"><Badge status={p.payment_status} /></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button onClick={() => setEditingPayment(p)} title="Edit name, amount, mode, date, reference"
                            className="rounded-lg bg-gray-50 p-1.5 text-gray-500 hover:bg-orange-50 hover:text-orange-600">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {p.is_synthetic ? (
                            <button onClick={() => openLogPaymentModal(p)}
                              className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100">
                              Log Payment
                            </button>
                          ) : (
                            <>
                              {p.payment_status === 'pending' && (
                                <button onClick={() => verifyPayment(p.id)} disabled={updating === p.id}
                                  className="rounded-lg bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-600 hover:bg-green-100 disabled:opacity-40">
                                  {updating === p.id ? '…' : 'Verify'}
                                </button>
                              )}
                              {p.payment_status === 'paid' && can('ISSUE_REFUND', role) && (
                                <button onClick={() => refundPayment(p.id)} disabled={updating === p.id}
                                  className="rounded-lg bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-600 hover:bg-purple-100 disabled:opacity-40">
                                  Refund
                                </button>
                              )}
                              {p.payment_status === 'refunded' && (!p.refund_amount || p.refund_amount <= 0) && can('ISSUE_REFUND', role) && (
                                <button onClick={() => fixRefundAmount(p)} disabled={updating === p.id}
                                  title="This row is marked Refunded but has no refund amount recorded — won't show on the Dashboard's Refunds card until fixed"
                                  className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-40">
                                  Fix Amount
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visiblePayments.length > renderLimit && (
                <div className="flex items-center justify-center gap-3 border-t border-gray-100 py-3 text-sm">
                  <span className="text-gray-500">Showing {renderLimit} of {visiblePayments.length}</span>
                  <button onClick={() => setRenderLimit(n => n + 100)} className="rounded-lg bg-orange-500 px-3 py-1.5 font-semibold text-white hover:bg-orange-600">Show 100 more</button>
                  <button onClick={() => setRenderLimit(visiblePayments.length)} className="rounded-lg border border-gray-200 px-3 py-1.5 font-semibold text-gray-600 hover:bg-gray-50">Show all</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
