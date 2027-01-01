'use client'
// Customer dashboard — Phase 2: sign in (existing OTP), own bookings, quotation accept/decline,
// progress tracker, alcohol warning, help. Payment / documents arrive in the next phases.
import { useCallback, useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { arrivalTimeLabel, isMumbaiT2Arrival } from '@/lib/t2-arrival'
import { SITE } from '@/lib/constants'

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

const card: React.CSSProperties = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 14, padding: 18, marginBottom: 14 }
const btn = (bg: string): React.CSSProperties => ({ background: bg, color: '#fff', border: 0, borderRadius: 10, padding: '12px 18px', fontWeight: 700, cursor: 'pointer', fontSize: 15 })


function DocStatus({ d }: { d: Doc | null }) {
  if (!d) return <div style={{ fontSize: 13, color: '#b45309', margin: '4px 0' }}>Pending — not yet submitted</div>
  const m: Record<string, [string, string]> = {
    received: ['Received — awaiting admin review', '#b45309'], under_review: ['Under review', '#1d4ed8'],
    verified: ['✓ Verified', '#15803d'], rejected: ['Rejected', '#b91c1c'],
  }
  const [t, c] = m[d.status] ?? [d.status, '#374151']
  return <div style={{ fontSize: 13, color: c, margin: '4px 0', fontWeight: 700 }}>{t}{d.original_name ? ` · ${d.original_name}` : ''}{d.status === 'rejected' && d.rejection_reason ? ` — ${d.rejection_reason}. Please upload a replacement.` : ''}</div>
}

export default function MyBookingPage() {
  const [token, setToken] = useState<string | null>(null)
  const [phone, setPhone] = useState(''); const [otp, setOtp] = useState(''); const [otpSent, setOtpSent] = useState(false)
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)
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
    if (r.ok) { setSel(d.booking); setQuote(d.quote); loadDocs(tid); loadRz(tid) } else setMsg(d.error ?? 'Could not load booking.')
  }

  useEffect(() => {
    if (!sel || !token) return
    const refresh = () => { if (document.visibilityState === 'visible') open(sel.tracking_id) }
    document.addEventListener('visibilitychange', refresh); window.addEventListener('focus', refresh)
    return () => { document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.tracking_id, token])

  const contact = () => '+91' + phone.replace(/\D/g, '').slice(-10)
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
  const respond = async (action: 'accept' | 'decline') => {
    if (!sel) return
    if (action === 'decline' && !confirm('Decline this quotation?')) return
    setBusy(true); setMsg('')
    const r = await fetch(`/api/customer/booking/${sel.tracking_id}/quote`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ action }) })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (!r.ok) setMsg(d.error ?? 'Could not save your response.')
    await open(sel.tracking_id); loadList()
  }

  const wrap: React.CSSProperties = { maxWidth: 760, margin: '0 auto', padding: '24px 16px 60px', fontFamily: 'inherit' }
  const input: React.CSSProperties = { width: '100%', padding: 12, border: '1px solid #d1d5db', borderRadius: 10, fontSize: 16, marginBottom: 10 }

  const Warning = () => (
    <div style={{ background: '#fef2f2', border: '2px solid #dc2626', borderRadius: 14, padding: 16, marginBottom: 14 }}>
      <div style={{ fontWeight: 800, color: '#b91c1c', fontSize: 16 }}>⚠️ STRICTLY PROHIBITED: ALCOHOL &amp; LIQUOR</div>
      <div style={{ color: '#7f1d1d', marginTop: 6, fontSize: 14, lineHeight: 1.5 }}>
        Carrying alcohol, liquor or alcoholic beverages in your luggage is <b>STRICTLY PROHIBITED</b> under Bagdrop&apos;s service policy.
        Please ensure your bags do not contain alcohol, liquor or alcoholic beverages before handing them over to Bagdrop.
        By proceeding with your booking and signing the indemnity bond, you acknowledge that you have read and understood this restriction.
      </div>
    </div>
  )

  if (!token) return (
    <main style={wrap}>
      <h1 style={{ fontSize: 26, fontWeight: 800 }}>My Booking</h1>
      <p style={{ color: '#6b7280', marginBottom: 16 }}>Sign in with the mobile number you used for your booking.</p>
      <div style={card}>
        <input style={input} inputMode="numeric" placeholder="10-digit mobile number" value={phone} onChange={e => setPhone(e.target.value)} disabled={otpSent} />
        {otpSent && <input style={input} inputMode="numeric" placeholder="Enter the 6-digit code" value={otp} onChange={e => setOtp(e.target.value)} />}
        {!otpSent
          ? <button style={btn('#ff6600')} disabled={busy || phone.replace(/\D/g, '').length < 10} onClick={sendOtp}>Send code</button>
          : <button style={btn('#ff6600')} disabled={busy || otp.length < 4} onClick={verify}>Verify &amp; open my bookings</button>}
        {msg && <p style={{ color: '#b91c1c', marginTop: 10 }}>{msg}</p>}
      </div>
    </main>
  )

  if (!sel) return (
    <main style={wrap}>
      <h1 style={{ fontSize: 26, fontWeight: 800 }}>My Bookings</h1>
      {list.length === 0 && <p style={{ color: '#6b7280' }}>No bookings found for this number.</p>}
      {list.map(b => (
        <div key={b.id} style={{ ...card, cursor: 'pointer' }} onClick={() => open(b.tracking_id)}>
          <div style={{ fontWeight: 700 }}>{b.tracking_id} · {b.from_city} → {b.to_city}</div>
          <div style={{ color: '#6b7280', fontSize: 14 }}>{b.total_bags} bag(s) · Status: {b.status.replace(/_/g, ' ')}</div>
        </div>
      ))}
      {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
    </main>
  )

  const waitingQuote = sel.status === 'quote_sent' && quote && quote.status !== 'rejected' && !quote.expired
  const accepted = rank(sel.status) >= rank('accepted')
  return (
    <main style={wrap}>
      <button style={{ ...btn('#6b7280'), marginBottom: 12 }} onClick={() => { setSel(null); setQuote(null); setMsg('') }}>← All bookings</button>
      <h1 style={{ fontSize: 24, fontWeight: 800 }}>Hello, {sel.customer_name}</h1>
      <p style={{ color: '#6b7280' }}>Reference <b>{sel.tracking_id}</b> · Status: <b>{sel.status === 'inquiry' ? 'Inquiry received (not yet a confirmed booking)' : sel.status.replace(/_/g, ' ')}</b></p>

      <Warning />

      <div style={card}>
        <b>Booking details</b>
        <div style={{ marginTop: 8, lineHeight: 1.7, fontSize: 14 }}>
          {sel.service_label}<br />Route: {sel.from_city} → {sel.to_city}<br />
          Pickup: {sel.pickup_address ?? '—'} {sel.pickup_date ? `(${sel.pickup_date})` : ''}<br />
          {isMumbaiT2Arrival(sel.from_city, sel.pickup_address, sel.service_type) && (
            <>
              Flight arrival at Mumbai T2: <b>{arrivalTimeLabel(sel.flight_datetime) ?? 'Not provided'}</b>{sel.flight_number ? ` (${sel.flight_number.trim().toUpperCase()})` : ''}{' · '}
              <a style={{ color: '#c2410c', fontWeight: 600, textDecoration: 'underline' }} target="_blank" rel="noopener noreferrer"
                href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(`Hi! My flight arrival time has changed for Bagdrop booking ${sel.tracking_id}. The new arrival time is: `)}`}>
                {sel.flight_datetime ? 'Time changed? Tell us' : 'Tell us your arrival time'}
              </a><br />
            </>
          )}
          Delivery: {sel.drop_address ?? '—'} {sel.delivery_date ? `(${sel.delivery_date})` : ''}<br />
          Bags: {sel.total_bags ?? '—'} · Submitted: {new Date(sel.created_at).toLocaleDateString('en-IN')}
        </div>
      </div>

      <div style={card}>
        <b>Quotation</b>
        {!quote && <p style={{ color: '#6b7280' }}>Our team is reviewing your inquiry. You will be notified when your quotation is ready.</p>}
        {quote && (
          <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.8 }}>
            {quote.quote_number && <div>Quotation: {quote.quote_number}</div>}
            <div>Charges: {inr(quote.base_price)} · GST: {inr(Number(quote.cgst) + Number(quote.sgst))}</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>Payable: {inr(quote.total_amount)}</div>
            {quote.valid_until && <div>Valid until: {new Date(quote.valid_until).toLocaleDateString('en-IN')}</div>}
            {quote.notes && <div style={{ color: '#6b7280' }}>Note from Bagdrop: {quote.notes}</div>}
            {quote.expired && <div style={{ color: '#b45309' }}>This quotation has expired — please contact Bagdrop.</div>}
            {quote.status === 'rejected' && <div style={{ color: '#b91c1c' }}>You declined this quotation.</div>}
            {accepted && <div style={{ color: '#15803d', fontWeight: 700 }}>✓ You accepted this quotation.</div>}
            {waitingQuote && (
              <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                <button style={btn('#16a34a')} disabled={busy} onClick={() => respond('accept')}>Accept quotation</button>
                <button style={btn('#dc2626')} disabled={busy} onClick={() => respond('decline')}>Decline</button>
              </div>
            )}
          </div>
        )}
        {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
      </div>

        {sel?.payment_status === 'paid' && (
        <div style={{ ...card, background: '#f0fdf4', border: '1px solid #86efac' }}>
          <b style={{ color: '#15803d' }}>✓ Payment received. Thank you.</b>
          <p style={{ fontSize: 13, color: '#374151', margin: '4px 0 0' }}>Your booking is confirmed once your signed indemnity bond and ID proof are received and verified.</p>
        </div>
      )}
        {rz?.enabled && sel && sel.payment_status !== 'paid' && rank(sel.status) >= rank('accepted') && (
        <div style={card}>
          <b>Option 2 — Pay online (card / net banking / UPI) via Razorpay</b>
          <p style={{ fontSize: 14, margin: '6px 0' }}>Quotation {inr(rz.quote ?? 0)} + online platform fee ({rz.pct}%) {inr(rz.fee ?? 0)} = <b>{inr(rz.total ?? 0)}</b>. The platform fee applies to online payment only; paying by UPI QR has no extra fee.</p>
          <button style={btn('#ea580c')} disabled={busy} onClick={payRz}>Pay {inr(rz.total ?? 0)} securely</button>
          <p style={{ fontSize: 12, color: '#6b7280' }}>Your booking is updated automatically once Razorpay confirms the payment.</p>
        </div>
      )}
      {accepted && quote && sel?.payment_status !== 'paid' && (
      <div style={card}>
          <b>Pay by UPI QR</b>
          <p style={{ fontSize: 14, color: '#374151' }}>Scan with any UPI app and pay exactly <b>{inr(quote.total_amount)}</b>. Check that the name shown is <b>Bagdrop Logistics Solutions Pvt. Ltd.</b> before paying.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bagdrop_upi_qr.png" alt="Bagdrop UPI QR" style={{ width: 240, maxWidth: '100%', display: 'block', margin: '0 auto' }} />
          <p style={{ fontSize: 13, color: '#6b7280' }}>Payment is confirmed only after our team verifies it against bank records. Keep your UTR/reference number; you can share it on WhatsApp +91 6357115711 with your reference {sel.tracking_id}.</p>
          <div style={{ marginTop: 10, background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 10, padding: 12 }}>
            <b style={{ fontSize: 14 }}>Paid by QR? Tell us your UTR</b>
            {utrDone ? <p style={{ color: '#15803d', fontSize: 14 }}>✓ Received. Our team will verify it against our bank records. Your booking is confirmed only after verification.</p> : (<>
              <input style={{ ...input, margin: '8px 0' }} placeholder="UTR / transaction reference" value={utr} onChange={e => setUtr(e.target.value)} />
              <input type="file" accept="image/jpeg,image/png,application/pdf" disabled={busy} onChange={e => setUtrFile(e.target.files?.[0])} />
              <p style={{ fontSize: 12, color: '#6b7280' }}>Optional: attach your payment screenshot (JPG/PNG/PDF, max 5 MB). Submitting does not confirm payment by itself.</p>
              <button type="button" disabled={busy || utr.trim().length < 8} onClick={() => sendUtr(utrFile)} style={{ marginTop: 6, background: '#ea580c', color: '#fff', border: 0, borderRadius: 8, padding: '10px 16px', fontWeight: 700, opacity: (busy || utr.trim().length < 8) ? 0.5 : 1 }}>Submit payment details</button>
              {utr.trim().length < 8 && <p style={{ fontSize: 12, color: '#6b7280' }}>Enter your UTR (at least 8 characters) to enable submit.</p>}
            </>)}
          </div>
        </div>
      )}


      {accepted && (
        <div style={card}>
          <b>READ, SIGN &amp; SUBMIT YOUR INDEMNITY BOND</b>
          <p style={{ fontSize: 14, color: '#374151' }}>Read the indemnity bond, sign it, and submit it here together with <b>one identity proof</b>. Your booking cannot be confirmed until Bagdrop receives and verifies both documents, and your payment.</p>
          <Warning />
          <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: 10, padding: 12, margin: '10px 0' }}>
            <b style={{ fontSize: 14 }}>Step 1 — Read &amp; sign the official bond online</b>
            <p style={{ fontSize: 13, margin: '6px 0' }}>Open the Bagdrop Indemnity Bond, read it fully, sign on screen and submit. It takes about 2 minutes.</p>
            <button style={{ background: '#ea580c', color: '#fff', border: 0, borderRadius: 8, padding: '10px 16px', fontWeight: 700, cursor: 'pointer' }} disabled={busy} onClick={openBond}>Read &amp; Sign Indemnity Bond</button>
            <p style={{ fontSize: 13, margin: '10px 0 0' }}>Prefer paper? <a href="/indemnity-bond-template.pdf" target="_blank" rel="noopener noreferrer" style={{ color: '#ea580c', fontWeight: 600 }}>Download the bond (PDF)</a>, print, sign, then upload the signed copy below. Or email/WhatsApp it to info@bagdrop.co / +91 6357115711 with <b>{sel.tracking_id}</b>.</p>
          </div>
          <div style={{ marginTop: 10 }}>
            <b style={{ fontSize: 14 }}>Step 2 — Signed bond status / upload a signed paper copy</b>
            <DocStatus d={docs.signed_bond} />
            {docs.signed_bond?.status !== 'verified' && <input type="file" accept="image/jpeg,image/png,application/pdf" disabled={busy} onChange={e => uploadDoc('signed_bond', e.target.files?.[0])} />}
          </div>
          {docs.id_proof && docs.id_proof.status !== 'rejected' ? (
          <div style={{ marginTop: 14, background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 10, padding: 12 }}>
            <b style={{ fontSize: 14 }}>Identity proof</b>
            <DocStatus d={docs.id_proof} />
          </div>
          ) : (
          <div style={{ marginTop: 14, background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 10, padding: 12 }}>
            <b style={{ fontSize: 14 }}>MANDATORY: UPLOAD ONE IDENTITY PROOF</b>
            <p style={{ fontSize: 13, margin: '6px 0' }}>Along with your signed indemnity bond, you must submit one valid identity proof from the accepted documents listed below. Your booking cannot be confirmed until Bagdrop receives and verifies both documents.</p>
            <select style={{ ...input, marginBottom: 8 }} value={idType} onChange={e => setIdType(e.target.value)}>
              <option value="">Select ONE document type…</option>
              <option value="voter_id">Voter ID Card</option><option value="aadhaar">Aadhaar Card</option>
              <option value="passport">Passport</option><option value="pan">PAN Card</option>
            </select>
            <DocStatus d={docs.id_proof} />
            {docs.id_proof?.status !== 'verified' && <input type="file" accept="image/jpeg,image/png,application/pdf" disabled={busy} onChange={e => uploadDoc('id_proof', e.target.files?.[0])} />}
            <p style={{ fontSize: 12, color: '#6b7280', marginTop: 6 }}>JPG, PNG or PDF, max 5 MB. For Aadhaar, please upload a copy with the first 8 digits masked. Your document is stored privately and seen only by the Bagdrop team.</p>
          </div>
          )}
          {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
        </div>
      )}

      <div style={card}>
        <b>Progress</b>
        <ol style={{ listStyle: 'none', padding: 0, margin: '10px 0 0' }}>
          {steps(sel, docs).map(s => (
            <li key={s.t} style={{ padding: '6px 0', color: s.done ? '#15803d' : '#9ca3af', fontWeight: s.done ? 700 : 400 }}>{s.done ? '✓' : '○'} {s.t}</li>
          ))}
        </ol>
      </div>

      <div style={card}>
        <b>Need help?</b>
        <div style={{ fontSize: 14, marginTop: 6 }}>Email info@bagdrop.co · WhatsApp +91 6357115711 (mention {sel.tracking_id})</div>
      </div>
    </main>
  )
}
