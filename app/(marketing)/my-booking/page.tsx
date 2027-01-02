'use client'
// Customer dashboard — Phase 2: sign in (existing OTP), own bookings, quotation accept/decline,
// progress tracker, alcohol warning, help. Payment / documents arrive in the next phases.
import { useCallback, useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, Check, CheckCircle2, ChevronRight, ExternalLink, Luggage, MessageCircle, Plane, ShieldCheck } from 'lucide-react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { arrivalTimeLabel, isMumbaiT2Arrival } from '@/lib/t2-arrival'
import { SITE } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { toE164 } from '@/lib/phone-format'
import { Button } from '@/components/ui/button'
import { PhoneInput } from '@/components/ui/phone-input'
import { ProhibitedList } from '@/components/booking/prohibited-list'
import { PROHIBITED_ITEMS_FULL_VERSION } from '@/lib/prohibited-items'

type Booking = {
  id: string; tracking_id: string; status: string; customer_name: string; service_label: string | null
  from_city: string | null; to_city: string | null; pickup_address: string | null; drop_address: string | null
  pickup_date: string | null; delivery_date: string | null; total_bags: number | null; created_at: string
  payment_status?: string | null
  service_type?: string | null; flight_number?: string | null; flight_datetime?: string | null
}
type Doc = { status: string; id_type: string | null; rejection_reason: string | null; original_name: string | null; uploaded_at: string }
type Quote = { quote_number: string | null; status: string; base_price: number; cgst: number; sgst: number; total_amount: number; valid_until: string | null; notes: string | null; expired: boolean }

const ORDER = ['inquiry','quote_created','quote_sent','accepted','payment_pending','payment_received','payment_approved','confirmed','indemnity_bond_sent','indemnity_bond_signed']
const rank = (s: string) => Math.max(0, ORDER.indexOf(s))
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')

// 11 steps from the brief. Document steps (ID proof) switch on in the next phase.
function steps(b: Booking, docs: { signed_bond: Doc | null; id_proof: Doc | null }) {
  const r = rank(b.status)
  const confirmedPlus = r >= rank('confirmed')
  return [
    { t: 'Inquiry Submitted', done: true },
    { t: 'Under Admin Review', done: r >= rank('quote_created') },
    { t: 'Quotation Sent', done: r >= rank('quote_sent') },
    { t: 'Awaiting Customer Approval', done: r >= rank('accepted') },
    { t: 'Payment Pending', done: r >= rank('payment_pending') },
    { t: 'Payment Received / Verified', done: r >= rank('payment_approved') },
    { t: 'Indemnity Bond Pending', done: r >= rank('indemnity_bond_sent') },
    { t: 'Signed Indemnity Bond Received', done: r >= rank('indemnity_bond_signed') || !!docs.signed_bond },
    { t: 'Identity Proof Pending', done: !!docs.signed_bond || !!docs.id_proof },
    { t: 'Identity Proof Received and Verified', done: docs.id_proof?.status === 'verified' },
    { t: 'Booking Confirmed', done: confirmedPlus && b.status !== 'inquiry' },
  ]
}

// Same look as the booking form (components/booking/v2): photo banner, white card, navy and orange.
const CARD = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_28px_rgba(13,27,42,0.07)] sm:p-7'
const H2 = 'font-display text-xl font-bold tracking-tight text-[#172638]'
const TEXT = 'text-[15px] leading-relaxed text-slate-700'
const NOTE = 'text-[13px] leading-relaxed text-slate-600'
const FIELD = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-4 text-base text-[#172638] placeholder:text-slate-500 transition-colors hover:border-slate-400 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15 disabled:bg-slate-50'
const FILE = 'mt-3 block w-full text-sm text-slate-700 file:mr-3 file:h-10 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#172638] file:px-4 file:text-sm file:font-semibold file:text-white hover:file:bg-[#26374C]'
const ERR = 'mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700'

const niceStatus = (v: string) => (v.charAt(0).toUpperCase() + v.slice(1)).replace(/_/g, ' ')
const niceDate = (v: string) => new Date(v.length === 10 ? v + 'T00:00:00' : v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

/** Photo banner + content that overlaps it. min-height keeps the footer at the bottom of a short page. */
function Shell({ title, sub, narrow, children }: { title: React.ReactNode; sub: React.ReactNode; narrow?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-h-[calc(100svh-18rem)] bg-[#F4F6F9]">
      <section className="relative overflow-hidden bg-[#172638] pt-[72px]">
        <div className="absolute inset-0" aria-hidden="true">
          <Image src="https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1920&q=85&auto=format&fit=crop" alt="" fill priority sizes="100vw" className="object-cover object-center" />
          <div className="absolute inset-0 bg-[#0d1b2a]/65" />
        </div>
        <div className={cn('section-container relative pb-28 pt-9 sm:pb-32 sm:pt-14', narrow && 'text-center')}>
          <h1 className="text-balance font-display text-[28px] font-bold leading-tight text-white sm:text-[40px]">{title}</h1>
          <div className="mt-2 text-[15px] text-white/90 sm:text-base">{sub}</div>
        </div>
      </section>
      <div className={cn('section-container relative z-10 -mt-20 pb-16', narrow && '!max-w-[600px]')}>{children}</div>
    </div>
  )
}

function DocStatus({ d }: { d: Doc | null }) {
  if (!d) return <p className="mt-1 text-sm font-medium text-amber-800">Pending — not yet submitted</p>
  const m: Record<string, [string, string]> = {
    received: ['Received — awaiting admin review', 'text-amber-800'], under_review: ['Under review', 'text-blue-800'],
    verified: ['Verified', 'text-emerald-800'], rejected: ['Rejected', 'text-red-700'],
  }
  const [t, c] = m[d.status] ?? [d.status, 'text-slate-700']
  return <p className={cn('mt-1 break-words text-sm font-semibold', c)}>{t}{d.original_name ? ` · ${d.original_name}` : ''}{d.status === 'rejected' && d.rejection_reason ? ` — ${d.rejection_reason}. Please upload a replacement.` : ''}</p>
}

export default function MyBookingPage() {
  const [token, setToken] = useState<string | null>(null)
  const [phone, setPhone] = useState(''); const [country, setCountry] = useState('IN'); const [otp, setOtp] = useState(''); const [otpSent, setOtpSent] = useState(false)
  const [ack, setAck] = useState(false); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)
  const [docs, setDocs] = useState<{ signed_bond: Doc | null; id_proof: Doc | null }>({ signed_bond: null, id_proof: null }); const [idType, setIdType] = useState(''); const [rz, setRz] = useState<{ enabled: boolean; quote?: number; pct?: number; fee?: number; total?: number } | null>(null); const [utr, setUtr] = useState(''); const [utrDone, setUtrDone] = useState(false); const [list, setList] = useState<Booking[]>([]); const [sel, setSel] = useState<Booking | null>(null); const [quote, setQuote] = useState<Quote | null>(null)

  useEffect(() => { supabaseBrowser.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null)) }, [])
  const auth = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token])

  const loadList = useCallback(async () => {
    if (!token) return
    const r = await fetch('/api/my-bookings', { headers: auth() })
    if (r.status === 401) { setToken(null); return }
    const d = await r.json(); setList(d.bookings ?? [])
  }, [token, auth])
  useEffect(() => { loadList() }, [loadList])

  const loadDocs = async (tid: string) => {
    const r = await fetch(`/api/customer/booking/${tid}/documents`, { headers: auth() })
    if (r.ok) setDocs(await r.json())
  }
  const uploadDoc = async (kind: 'signed_bond' | 'id_proof', file?: File) => {
    if (!sel || !file) return
    if (kind === 'id_proof' && !idType) { setMsg('Please select which identity document you are uploading.'); return }
    const f = new FormData(); f.append('kind', kind); f.append('file', file); if (kind === 'id_proof') f.append('id_type', idType)
    setBusy(true); setMsg('')
    const r = await fetch(`/api/customer/booking/${sel.tracking_id}/documents`, { method: 'POST', headers: auth(), body: f })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (!r.ok) setMsg(d.error ?? 'Upload failed.'); else setDocs({ signed_bond: d.signed_bond, id_proof: d.id_proof })
  }
  const openBond = async () => {
    if (!sel) return
    setBusy(true); setMsg('')
    const r = await fetch(`/api/customer/booking/${sel.tracking_id}/bond-link`, { method: 'POST', headers: auth() })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (r.ok && d.link) window.open(d.link, '_blank', 'noopener'); else setMsg(d.error ?? 'Could not open the bond.')
  }
  const loadRz = async (tid: string) => {
    const r = await fetch(`/api/customer/booking/${tid}/razorpay-link`, { headers: auth() })
    setRz(r.ok ? await r.json() : null)
  }
  const payRz = async () => {
    if (!sel) return
    setBusy(true); setMsg('')
    const r = await fetch(`/api/customer/booking/${sel.tracking_id}/razorpay-link`, { method: 'POST', headers: auth() })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (r.ok && d.url) window.location.href = d.url; else setMsg(d.error ?? 'Could not start payment.')
  }
  const [utrFile, setUtrFile] = useState<File | undefined>(undefined)
  const sendUtr = async (file?: File) => {
    if (!sel) return
    const f = new FormData(); f.append('utr', utr); if (file) f.append('file', file)
    setBusy(true); setMsg('')
    const r = await fetch(`/api/customer/booking/${sel.tracking_id}/payment-proof`, { method: 'POST', headers: auth(), body: f })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (r.ok) setUtrDone(true); else setMsg(d.error ?? 'Could not submit.')
  }
  const open = async (tid: string) => {
    const r = await fetch(`/api/customer/booking/${tid}`, { headers: auth() }); const d = await r.json()
    if (r.ok) { setSel(d.booking); setQuote(d.quote); setAck(!!d.prohibited_ack); loadDocs(tid); loadRz(tid) } else setMsg(d.error ?? 'Could not load booking.')
  }

  useEffect(() => {
    if (!sel || !token) return
    const refresh = () => { if (document.visibilityState === 'visible') open(sel.tracking_id) }
    document.addEventListener('visibilitychange', refresh); window.addEventListener('focus', refresh)
    return () => { document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.tracking_id, token])

  // Indian numbers: last 10 digits, as before. Other countries use their own dialling code, like the booking form.
  const contact = () => (country === 'IN' ? '+91' + phone.replace(/\D/g, '').slice(-10) : toE164(phone, country))
  const sendOtp = async () => {
    setBusy(true); setMsg('')
    const r = await fetch('/api/auth/send-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'phone', contact: contact() }) })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (r.ok) setOtpSent(true); else setMsg(d.error ?? 'Could not send the code.')
  }
  const verify = async () => {
    setBusy(true); setMsg('')
    const r = await fetch('/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'phone', contact: contact(), otp }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { setBusy(false); setMsg(d.error ?? 'Incorrect code.'); return }
    const { data: s, error } = await supabaseBrowser.auth.signInWithPassword({ email: d.authEmail, password: d.tempPassword })
    setBusy(false)
    if (error || !s.session) { setMsg('Sign-in failed. Please try again.'); return }
    setToken(s.session.access_token)
  }
  // Ticked once, saved straight away on the booking.
  const saveAck = async () => {
    if (!sel) return
    setBusy(true); setMsg(''); setAck(true)
    const r = await fetch(`/api/customer/booking/${sel.tracking_id}/prohibited-ack`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ version: PROHIBITED_ITEMS_FULL_VERSION }) }).catch(() => null)
    const d = await r?.json().catch(() => ({})); setBusy(false)
    if (!r?.ok) { setAck(false); setMsg(d?.error ?? 'Could not save your confirmation. Please try again.') }
  }
  const respond = async (action: 'accept' | 'decline') => {
    if (!sel) return
    if (action === 'decline' && !confirm('Decline this quotation?')) return
    setBusy(true); setMsg('')
    const r = await fetch(`/api/customer/booking/${sel.tracking_id}/quote`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ action, prohibited_ack: ack ? PROHIBITED_ITEMS_FULL_VERSION : undefined }) })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (!r.ok) setMsg(d.error ?? 'Could not save your response.')
    await open(sel.tracking_id); loadList()
  }

  const warning = <ProhibitedList checked={ack} busy={busy} onCheck={saveAck} />
  const error = msg ? <p role="alert" className={ERR}>{msg}</p> : null

  if (!token) return (
    <Shell narrow title="My Booking" sub="Sign in with the mobile number you used for your booking.">
      <form className={cn(CARD, 'rounded-3xl sm:p-9')} onSubmit={e => { e.preventDefault(); if (!busy) { if (otpSent) verify(); else sendOtp() } }}>
        {!otpSent ? (
          <>
            <label htmlFor="mb-phone" className="block text-sm font-semibold text-[#172638]">Mobile number</label>
            <div className="mt-2"><PhoneInput id="mb-phone" variant="public" countryIso2={country} nationalNumber={phone} onCountryChange={setCountry} onNumberChange={setPhone} placeholder={country === 'IN' ? '98765 43210' : undefined} required /></div>
            <p className={cn(NOTE, 'mt-2')}>We&apos;ll send a 6-digit code to this number.</p>
            <Button type="submit" variant="primary" size="lg" className="mt-5 h-12 w-full text-base" disabled={busy || phone.replace(/\D/g, '').length < (country === 'IN' ? 10 : 6)}>{busy ? 'Sending…' : 'Send code'}</Button>
          </>
        ) : (
          <>
            <label htmlFor="mb-otp" className="block text-sm font-semibold text-[#172638]">6-digit code</label>
            <input id="mb-otp" className={cn(FIELD, 'mt-2 h-14 text-center font-display text-2xl font-bold tracking-[0.35em]')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} />
            <p className={cn(NOTE, 'mt-2')}>Sent to <b className="text-[#172638]">{contact()}</b>. <button type="button" className="font-semibold text-[#B84500] underline" onClick={() => { setOtpSent(false); setOtp(''); setMsg('') }}>Change number</button></p>
            <Button type="submit" variant="primary" size="lg" className="mt-5 h-12 w-full text-base" disabled={busy || otp.length < 4}>{busy ? 'Checking…' : 'Verify & open my bookings'}</Button>
            <button type="button" disabled={busy} onClick={sendOtp} className="mt-3 h-11 w-full rounded-lg text-sm font-semibold text-[#172638] transition-colors hover:bg-slate-100 disabled:opacity-50">Send the code again</button>
          </>
        )}
        {error}
        <ul className="mt-7 space-y-2.5 border-t border-slate-200 pt-6" role="list">
          {['See your quotation and accept it', 'Pay and share your payment details', 'Sign your indemnity bond and upload your ID proof'].map(t => (
            <li key={t} className="flex items-start gap-2.5 text-[15px] text-slate-700"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand" strokeWidth={1.75} />{t}</li>
          ))}
        </ul>
      </form>
    </Shell>
  )

  if (!sel) return (
    <Shell title="My Bookings" sub="Choose a booking to see your quotation, payment and documents.">
      <ul className="space-y-4" role="list">
        {list.length === 0 && (
          <li className={cn(CARD, 'text-center')}>
            <Luggage className="mx-auto h-10 w-10 text-brand" strokeWidth={1.5} />
            <p className="mt-3 font-display text-lg font-bold text-[#172638]">No bookings found for this number.</p>
            <Button variant="primary" size="lg" className="mt-4" asChild><Link href="/book">Book now</Link></Button>
          </li>
        )}
        {list.map(b => (
          <li key={b.id}>
            <button type="button" onClick={() => open(b.tracking_id)} className={cn(CARD, 'group flex w-full items-center gap-4 text-left transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 sm:gap-6')}>
              <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#FFF0E6] text-brand sm:flex"><Luggage className="h-6 w-6" strokeWidth={1.75} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-bold leading-snug text-[#172638]">{b.from_city} to {b.to_city}</span>
                <span className="mt-1 block text-sm text-slate-600">{b.tracking_id}{b.pickup_date ? `, pickup ${niceDate(b.pickup_date)}` : ''}, {b.total_bags} bag(s)</span>
                <span className="mt-2.5 inline-block rounded-full bg-[#E8EDF3] px-3 py-1 text-[13px] font-semibold text-[#172638]">{niceStatus(b.status)}</span>
              </span>
              <ChevronRight className="h-6 w-6 shrink-0 text-slate-400 transition-transform group-hover:translate-x-1 group-hover:text-brand" />
            </button>
          </li>
        ))}
      </ul>
      {error}
    </Shell>
  )

  const TICK = <p className="mt-3 text-sm font-medium text-red-800">First read the <a href="#prohibited-items" className="font-semibold underline">list of items not allowed</a> and tick the box there.</p>
  const waitingQuote = sel.status === 'quote_sent' && quote && quote.status !== 'rejected' && !quote.expired
  const accepted = rank(sel.status) >= rank('accepted')
  const fact = (k: string, v: React.ReactNode) => <div><dt className="text-[13px] text-white/75">{k}</dt><dd className="mt-0.5 text-[15px] font-semibold text-white">{v}</dd></div>
  return (
    <Shell title={`Hello, ${sel.customer_name}`}
      sub={<>Reference <b>{sel.tracking_id}</b>. Status: <b>{sel.status === 'inquiry' ? 'Inquiry received (not yet a confirmed booking)' : niceStatus(sel.status)}</b></>}>
      {/* Booking details, as the boarding pass used on the booking form */}
      <section aria-label="Booking details" className="rounded-3xl bg-[#172638] p-6 shadow-[0_20px_50px_rgba(13,27,42,0.25)] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-white/85">{sel.service_label}</p>
          <button type="button" onClick={() => { setSel(null); setQuote(null); setMsg('') }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20"><ArrowLeft className="h-4 w-4" />All bookings</button>
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
          <p className="font-display text-2xl font-bold text-white sm:text-3xl">{sel.from_city}</p>
          <span className="flex items-center gap-2 sm:flex-1" aria-hidden="true"><i className="w-10 border-t-2 border-dashed border-brand sm:w-auto sm:flex-1" /><Plane className="h-5 w-5 rotate-45 fill-brand text-brand" /><i className="w-10 border-t-2 border-dashed border-brand sm:w-auto sm:flex-1" /></span>
          <p className="font-display text-2xl font-bold text-white sm:text-3xl">{sel.to_city}</p>
        </div>
        <dl className="mt-6 grid gap-x-8 gap-y-4 border-t border-white/20 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          {fact('Pickup', <>{sel.pickup_address ?? '—'}{sel.pickup_date && <span className="block font-normal text-white/85">{niceDate(sel.pickup_date)}</span>}</>)}
          {fact('Delivery', <>{sel.drop_address ?? '—'}{sel.delivery_date && <span className="block font-normal text-white/85">{niceDate(sel.delivery_date)}</span>}</>)}
          {isMumbaiT2Arrival(sel.from_city, sel.pickup_address, sel.service_type) && fact('Flight arrival at Mumbai T2', <>
            {arrivalTimeLabel(sel.flight_datetime) ?? 'Not provided'}{sel.flight_number ? ` (${sel.flight_number.trim().toUpperCase()})` : ''}
            <a className="mt-0.5 block font-semibold text-[#FF9A5C] underline" target="_blank" rel="noopener noreferrer"
              href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(`Hi! My flight arrival time has changed for Bagdrop booking ${sel.tracking_id}. The new arrival time is: `)}`}>
              {sel.flight_datetime ? 'Time changed? Tell us' : 'Tell us your arrival time'}
            </a>
          </>)}
          {fact('Bags', <>{sel.total_bags ?? '—'}<span className="block font-normal text-white/85">Submitted {niceDate(sel.created_at)}</span></>)}
        </dl>
      </section>

      <div className="mt-5">{warning}</div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <section className={CARD} aria-labelledby="mb-quote">
            <h2 id="mb-quote" className={H2}>Quotation</h2>
            {!quote && <p className={cn(TEXT, 'mt-2')}>Our team is reviewing your inquiry. You will be notified when your quotation is ready.</p>}
            {quote && (
              <div className="mt-3">
                <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
                  <div>
                    <p className="text-sm text-slate-600">Payable</p>
                    <p className="font-display text-4xl font-extrabold tracking-tight text-[#172638]">{inr(quote.total_amount)}</p>
                  </div>
                  <dl className="grid grid-cols-[auto_auto] gap-x-5 gap-y-1 text-sm text-slate-700">
                    {quote.quote_number && <><dt>Quotation</dt><dd className="text-right font-semibold text-[#172638]">{quote.quote_number}</dd></>}
                    <dt>Charges</dt><dd className="text-right font-semibold text-[#172638]">{inr(quote.base_price)}</dd>
                    <dt>GST</dt><dd className="text-right font-semibold text-[#172638]">{inr(Number(quote.cgst) + Number(quote.sgst))}</dd>
                    {quote.valid_until && <><dt>Valid until</dt><dd className="text-right font-semibold text-[#172638]">{niceDate(quote.valid_until)}</dd></>}
                  </dl>
                </div>
                {quote.notes && <p className={cn(TEXT, 'mt-3')}>Note from Bagdrop: {quote.notes}</p>}
                {quote.expired && <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">This quotation has expired — please contact Bagdrop.</p>}
                {quote.status === 'rejected' && <p className={ERR}>You declined this quotation.</p>}
                {accepted && <p className="mt-4 flex items-center gap-2 font-semibold text-emerald-800"><CheckCircle2 className="h-5 w-5" />You accepted this quotation.</p>}
                {waitingQuote && (
                  <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                    <Button variant="primary" size="lg" className="h-12 sm:px-8" disabled={busy || !ack} onClick={() => respond('accept')}>Accept quotation</Button>
                    <Button variant="secondary" size="lg" className="h-12 sm:px-8" disabled={busy} onClick={() => respond('decline')}>Decline</Button>
                  </div>
                )}
                {waitingQuote && !ack && TICK}
              </div>
            )}
            {error}
          </section>

          {sel.payment_status === 'paid' && (
            <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 sm:p-6">
              <p className="flex items-center gap-2 font-display text-lg font-bold text-emerald-900"><CheckCircle2 className="h-6 w-6" />Payment received. Thank you.</p>
              <p className="mt-1 text-[15px] leading-relaxed text-emerald-950">Your booking is confirmed once your signed indemnity bond and ID proof are received and verified.</p>
            </section>
          )}

          {accepted && quote && sel.payment_status !== 'paid' && (
            <section className={CARD} aria-labelledby="mb-upi">
              <h2 id="mb-upi" className={H2}>Pay by UPI QR</h2>
              <div className="mt-4 grid gap-6 sm:grid-cols-[220px_minmax(0,1fr)]">
                <div className="mx-auto w-full max-w-[220px] rounded-2xl border border-slate-200 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/bagdrop_upi_qr.png" alt="Bagdrop UPI QR" className="block w-full" />
                </div>
                <div className="space-y-3">
                  <p className={TEXT}>Scan with any UPI app and pay exactly <b className="text-[#172638]">{inr(quote.total_amount)}</b>. Check that the name shown is <b className="text-[#172638]">Bagdrop Logistics Solutions Pvt. Ltd.</b> before paying.</p>
                  <p className={NOTE}>Payment is confirmed only after our team verifies it against bank records. Keep your UTR/reference number; you can share it on WhatsApp +91 6357115711 with your reference {sel.tracking_id}.</p>
                </div>
              </div>
              <div className="mt-6 rounded-xl bg-[#F4F6F9] p-4 sm:p-5">
                <h3 className="font-semibold text-[#172638]">Paid by QR? Tell us your UTR</h3>
                {utrDone ? <p className="mt-2 text-[15px] font-medium text-emerald-800">Received. Our team will verify it against our bank records. Your booking is confirmed only after verification.</p> : (<>
                  <input className={cn(FIELD, 'mt-3')} aria-label="UTR / transaction reference" placeholder="UTR / transaction reference" value={utr} onChange={e => setUtr(e.target.value)} />
                  <input type="file" aria-label="Payment screenshot (optional)" accept="image/jpeg,image/png,application/pdf" disabled={busy} onChange={e => setUtrFile(e.target.files?.[0])} className={FILE} />
                  <p className={cn(NOTE, 'mt-2')}>Optional: attach your payment screenshot (JPG/PNG/PDF, max 5 MB). Submitting does not confirm payment by itself.</p>
                  <Button type="button" variant="primary" size="lg" className="mt-4 h-12 w-full sm:w-auto" disabled={busy || utr.trim().length < 8} onClick={() => sendUtr(utrFile)}>Submit payment details</Button>
                  {utr.trim().length < 8 && <p className={cn(NOTE, 'mt-2')}>Enter your UTR (at least 8 characters) to enable submit.</p>}
                </>)}
              </div>
            </section>
          )}

          {rz?.enabled && sel.payment_status !== 'paid' && accepted && (
            <section className={CARD} aria-labelledby="mb-rz">
              <h2 id="mb-rz" className={H2}>Option 2 — Pay online (card / net banking / UPI) via Razorpay</h2>
              <p className={cn(TEXT, 'mt-2')}>Quotation {inr(rz.quote ?? 0)} + online platform fee ({rz.pct}%) {inr(rz.fee ?? 0)} = <b className="text-[#172638]">{inr(rz.total ?? 0)}</b>. The platform fee applies to online payment only; paying by UPI QR has no extra fee.</p>
              <Button variant="primary" size="lg" className="mt-4 h-12 w-full sm:w-auto" disabled={busy} onClick={payRz}>Pay {inr(rz.total ?? 0)} securely</Button>
              <p className={cn(NOTE, 'mt-3')}>Your booking is updated automatically once Razorpay confirms the payment.</p>
            </section>
          )}

          {accepted && (
            <section className={CARD} aria-labelledby="mb-bond">
              <h2 id="mb-bond" className={H2}>Read, sign &amp; submit your indemnity bond</h2>
              <p className={cn(TEXT, 'mt-2')}>Read the indemnity bond, sign it, and submit it here together with <b className="text-[#172638]">one identity proof</b>. Your booking cannot be confirmed until Bagdrop receives and verifies both documents, and your payment.</p>
              <ol className="mt-6 space-y-6" role="list">
                <li>
                  <h3 className="font-semibold text-[#172638]">Step 1 — Read &amp; sign the official bond online</h3>
                  <p className={cn(TEXT, 'mt-1')}>Open the Bagdrop Indemnity Bond, read it fully, sign on screen and submit. It takes about 2 minutes.</p>
                  <Button variant="primary" size="lg" className="mt-3 h-12 w-full sm:w-auto" disabled={busy || !ack} onClick={openBond}>Read &amp; Sign Indemnity Bond<ExternalLink className="h-4 w-4" /></Button>
                  {!ack && TICK}
                  <p className={cn(NOTE, 'mt-3')}>Prefer paper? <a href="/indemnity-bond-template.pdf" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#B84500] underline">Download the bond (PDF)</a>, print, sign, then upload the signed copy below. Or email/WhatsApp it to info@bagdrop.co / +91 6357115711 with <b>{sel.tracking_id}</b>.</p>
                </li>
                <li className="border-t border-slate-200 pt-6">
                  <h3 className="font-semibold text-[#172638]">Step 2 — Signed bond status / upload a signed paper copy</h3>
                  <DocStatus d={docs.signed_bond} />
                  {docs.signed_bond?.status !== 'verified' && <input type="file" aria-label="Signed indemnity bond" accept="image/jpeg,image/png,application/pdf" disabled={busy} onChange={e => uploadDoc('signed_bond', e.target.files?.[0])} className={FILE} />}
                </li>
                <li className="border-t border-slate-200 pt-6">
                  {docs.id_proof && docs.id_proof.status !== 'rejected' ? (<>
                    <h3 className="font-semibold text-[#172638]">Identity proof</h3>
                    <DocStatus d={docs.id_proof} />
                  </>) : (<>
                    <h3 className="font-semibold text-[#172638]">Mandatory: upload one identity proof</h3>
                    <p className={cn(TEXT, 'mt-1')}>Along with your signed indemnity bond, you must submit one valid identity proof from the accepted documents listed below. Your booking cannot be confirmed until Bagdrop receives and verifies both documents.</p>
                    <select aria-label="Identity document type" className={cn(FIELD, 'mt-3 pr-10')} value={idType} onChange={e => setIdType(e.target.value)}>
                      <option value="">Select ONE document type…</option>
                      <option value="voter_id">Voter ID Card</option><option value="aadhaar">Aadhaar Card</option>
                      <option value="passport">Passport</option>
                    </select>
                    <p className={cn(NOTE, 'mt-2')}>PAN Card is not accepted as identity proof.</p>
                    <DocStatus d={docs.id_proof} />
                    <input type="file" aria-label="Identity proof" accept="image/jpeg,image/png,application/pdf" disabled={busy} onChange={e => uploadDoc('id_proof', e.target.files?.[0])} className={FILE} />
                    <p className={cn(NOTE, 'mt-3 flex items-start gap-2')}><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /><span>JPG, PNG or PDF, max 5 MB. For Aadhaar, please upload a copy with the first 8 digits masked. Your document is stored privately and seen only by the Bagdrop team.</span></p>
                  </>)}
                </li>
              </ol>
              {error}
            </section>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24">
          <section className={CARD} aria-labelledby="mb-progress">
            <h2 id="mb-progress" className={H2}>Progress</h2>
            <ol className="mt-4" role="list">
              {steps(sel, docs).map((st, n, all) => (
                <li key={st.t} className="relative flex gap-3 pb-4 last:pb-0">
                  {n < all.length - 1 && <span className={cn('absolute bottom-0 left-[11px] top-6 w-0.5', st.done ? 'bg-brand' : 'bg-slate-200')} aria-hidden="true" />}
                  <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', st.done ? 'bg-brand text-[#172638]' : 'border-2 border-slate-300 bg-white')}>{st.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
                  <span className={cn('pt-0.5 text-sm leading-snug', st.done ? 'font-semibold text-[#172638]' : 'text-slate-600')}>{st.t}<span className="sr-only">{st.done ? ' (done)' : ' (not yet)'}</span></span>
                </li>
              ))}
            </ol>
          </section>
          <section className={CARD} aria-labelledby="mb-help">
            <h2 id="mb-help" className={H2}>Need help?</h2>
            <p className={cn(TEXT, 'mt-1')}>Mention your reference {sel.tracking_id}.</p>
            <a href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(`Hi! I need help with my Bagdrop booking ${sel.tracking_id}.`)}`} target="_blank" rel="noopener noreferrer" className="mt-4 flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 text-sm font-semibold text-[#172638] transition-colors hover:border-[#0f7a5a] hover:bg-emerald-50"><MessageCircle className="h-5 w-5 text-[#0f7a5a]" />WhatsApp +91 6357115711</a>
            <a href="mailto:info@bagdrop.co" className="mt-3 block text-center text-sm font-semibold text-[#B84500] underline">info@bagdrop.co</a>
          </section>
        </aside>
      </div>
    </Shell>
  )
}
