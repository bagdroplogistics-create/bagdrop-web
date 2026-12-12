'use client'

// ─────────────────────────────────────────────────────────────────────────
// Y2K Wedding — Return Bag One-Way Booking (Udaipur → Mumbai)
//
// STANDALONE and INDEPENDENT of the onward Y2K booking wizard
// (app/y2k/page.tsx + BookingWizard.tsx), which is now closed. This page:
//   - does not read, import, or modify anything from app/y2k/*
//   - never requires or checks for a prior onward booking
//   - posts to its own API route, app/api/y2k/return-bag/route.ts (not
//     app/api/y2k/inquiry/route.ts)
//   - shows no price anywhere — pricing/payment for this service is not
//     yet configured; every submission is reviewed manually by the admin
//     team, never auto-confirmed or marked paid.
//
// Design language (colours, type, prohibited-items block) matches the
// approved Y2K page for brand consistency, but is otherwise a plain
// single-step form — no multi-step wizard is needed for one guest's
// return-leg details.
// ─────────────────────────────────────────────────────────────────────────

import { useEffect, useRef, useState } from 'react'
import {
  PROHIBITED_ITEMS_VERSION, PROHIBITED_ITEMS_HEADING, PROHIBITED_ITEMS,
  PROHIBITED_DISCLAIMER_TITLE, PROHIBITED_DISCLAIMER_TEXT, PROHIBITED_ACK_TEXT,
} from '@/lib/prohibited-items'
import ProhibitedIcon from '../y2k/ProhibitedIcons'

const RETURN_DATE_LABEL = '19 December 2026'

const Y = {
  cream:       '#F4EEE4',
  creamCard:   '#FBF8F2',
  darkGreen:   '#2A3329',
  darkerGreen: '#24291F',
  darkBrown:   '#4A3B29',
  gold:        '#C8A96E',
  goldLight:   '#E8CE9A',
  goldMuted:   '#6B5A3E',
  eyebrow:     '#B08D57',
  textDark:    '#2B2620',
  textBody:    '#5A5145',
  border:      '#E0D5C2',
  muted:       '#A99C87',
  error:       '#C0392B',
}
const FONT_DISPLAY = "'Cormorant Garamond', var(--font-cormorant), serif"
const FONT_BODY    = "'Inter', sans-serif"

type FormState = {
  name: string
  phone: string
  whatsapp: string
  email: string
  hasOnwardBooking: '' | 'yes' | 'no'
  onwardBookingId: string
  pickupAddress: string
  deliveryAddress: string
  deliveryCity: string
  expectedDeliveryTimeline: string
  totalBags: string
  bagDetails: string
  ackProhibited: boolean
  terms: boolean
}

const fresh = (): FormState => ({
  name: '', phone: '', whatsapp: '', email: '',
  hasOnwardBooking: '', onwardBookingId: '',
  pickupAddress: '', deliveryAddress: '', deliveryCity: 'Mumbai',
  expectedDeliveryTimeline: '', totalBags: '', bagDetails: '',
  ackProhibited: false, terms: false,
})

const phoneOk = (p: string) => /^[6-9]\d{9}$/.test(p.replace(/\D/g, ''))

function errorsFor(f: FormState): Record<string, string> {
  const e: Record<string, string> = {}
  if (!f.name.trim()) e.name = 'Enter the guest’s full name.'
  if (!phoneOk(f.phone)) e.phone = 'Enter a valid 10-digit Indian mobile number.'
  if (f.whatsapp && !phoneOk(f.whatsapp)) e.whatsapp = '10-digit mobile number, or leave blank.'
  if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Check the email address, or leave it blank.'
  if (!f.hasOnwardBooking) e.hasOnwardBooking = 'Please select Yes or No.'
  if (!f.pickupAddress.trim() || f.pickupAddress.trim().length < 6) e.pickupAddress = 'Add the pickup location in Udaipur (hotel/room number helps).'
  if (!f.deliveryAddress.trim() || f.deliveryAddress.trim().length < 8) e.deliveryAddress = 'Add the full Mumbai delivery address.'
  const bags = Number(f.totalBags)
  if (!f.totalBags.trim() || !Number.isInteger(bags) || bags < 1 || bags > 50) e.totalBags = 'Enter a whole number of bags (1 or more).'
  if (!f.ackProhibited) e.ackProhibited = 'Please confirm you have read the prohibited-items list before submitting.'
  if (!f.terms) e.terms = 'Required to send your request.'
  return e
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <span style={{ fontFamily: FONT_BODY, fontSize: 11, fontWeight: 600, letterSpacing: '0.28em', textTransform: 'uppercase', color: Y.eyebrow }}>{children}</span>
}

export default function Y2KReturnBagPage() {
  const [f, setF] = useState<FormState>(fresh)
  const [showErrors, setShowErrors] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formErr, setFormErr] = useState('')
  const [done, setDone] = useState<null | { code: string }>(null)
  const [isTestMode, setIsTestMode] = useState(false)
  const submissionIdRef = useRef('')
  const rootRef = useRef<HTMLDivElement>(null)

  if (!submissionIdRef.current) {
    submissionIdRef.current = (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
      ? crypto.randomUUID()
      : `y2kret-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setIsTestMode(params.get('test') === '1' || params.get('test') === 'true')
  }, [])

  const E = showErrors ? errorsFor(f) : {}
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF(prev => ({ ...prev, [k]: v }))
  const err = (k: string) => (E[k] ? <span style={{ display: 'block', marginTop: 5, fontSize: 12.5, color: Y.error }}>{E[k]}</span> : null)
  const badBorder = (k: string) => (E[k] ? Y.error : Y.border)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    const errs = errorsFor(f)
    if (Object.keys(errs).length) {
      setShowErrors(true)
      setTimeout(() => rootRef.current?.querySelector('[data-err="1"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0)
      return
    }
    setShowErrors(false); setBusy(true); setFormErr('')
    try {
      const res = await fetch('/api/y2k/return-bag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: f.name.trim(),
          phone: f.phone.replace(/\D/g, ''),
          whatsapp: f.whatsapp.replace(/\D/g, ''),
          email: f.email.trim(),
          hasOnwardBooking: f.hasOnwardBooking === 'yes',
          onwardBookingId: f.onwardBookingId.trim(),
          pickupAddress: f.pickupAddress.trim(),
          deliveryAddress: f.deliveryAddress.trim(),
          deliveryCity: f.deliveryCity.trim() || 'Mumbai',
          expectedDeliveryTimeline: f.expectedDeliveryTimeline.trim(),
          totalBags: Number(f.totalBags),
          bagDetails: f.bagDetails.trim(),
          submissionId: submissionIdRef.current,
          prohibitedAck: { accepted: true, version: PROHIBITED_ITEMS_VERSION },
          testMode: isTestMode,
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d?.error ?? 'Submission failed. Please try again.')
      setDone({ code: d.trackingId ?? '' })
      rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (ex) {
      setFormErr(ex instanceof Error ? ex.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const inputStyle = (k: string): React.CSSProperties => ({
    width: '100%', fontFamily: FONT_BODY, fontSize: 14.5, color: Y.textDark,
    background: '#fff', border: `1px solid ${badBorder(k)}`, borderRadius: 10,
    padding: '12px 14px', outline: 'none',
  })
  const labelStyle: React.CSSProperties = { display: 'block', fontFamily: FONT_BODY, fontSize: 12.5, fontWeight: 600, color: Y.darkBrown, marginBottom: 6, letterSpacing: '0.02em' }

  return (
    <div ref={rootRef} style={{ fontFamily: FONT_BODY, background: Y.cream, color: Y.textDark, minHeight: '100vh' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;1,400;1,500&family=Inter:wght@400;500;600;700&display=swap');
        * { box-sizing: border-box; }
        input::placeholder, textarea::placeholder { color: ${Y.muted}; }
        .y2kr-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
        @media (max-width: 640px) { .y2kr-grid { grid-template-columns: 1fr; } }
      `}} />

      {/* ── HERO ── */}
      <header style={{ background: Y.darkGreen, color: Y.cream, padding: 'clamp(56px,10vw,96px) clamp(20px,5vw,56px) clamp(40px,7vw,64px)', textAlign: 'center' }}>
        {isTestMode && (
          <div style={{ maxWidth: 640, margin: '0 auto 24px', background: '#FEF3C7', border: '1px solid #F59E0B', borderRadius: 12, padding: '10px 18px', fontFamily: FONT_BODY, fontSize: 13, fontWeight: 600, color: '#92400E' }}>
            🧪 TEST MODE — this submission will not send any real notification and uses a test tracking number.
          </div>
        )}
        <Eyebrow>Y2K Wedding · Return Journey</Eyebrow>
        <h1 style={{ fontFamily: FONT_DISPLAY, fontWeight: 400, fontSize: 'clamp(36px,6vw,58px)', margin: '16px 0 10px', color: Y.cream }}>
          Return Bag Service
        </h1>
        <p style={{ fontFamily: FONT_BODY, fontSize: 'clamp(14px,1.6vw,16px)', lineHeight: 1.7, color: 'rgba(244,238,228,0.85)', maxWidth: 560, margin: '0 auto' }}>
          Udaipur → Mumbai, one way. Open to <strong>every</strong> Y2K wedding guest —
          whether or not you booked the onward luggage pickup. An earlier booking is <strong>not required</strong>.
        </p>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14, marginTop: 28, background: 'rgba(244,238,228,0.08)', border: '1px solid rgba(232,206,154,0.35)', borderRadius: 999, padding: '10px 22px' }}>
          <span style={{ fontFamily: FONT_BODY, fontSize: 12.5, letterSpacing: '0.16em', textTransform: 'uppercase', color: Y.goldLight }}>Pickup from venue · {RETURN_DATE_LABEL}</span>
        </div>
      </header>

      {/* ── INFO STRIP ── */}
      <section style={{ background: Y.darkBrown, color: Y.cream, padding: '28px clamp(20px,5vw,56px)' }}>
        <div style={{ maxWidth: 920, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px,1fr))', gap: 18, textAlign: 'center' }}>
          {[
            ['Route', 'Taj Aravali, Udaipur → Mumbai'],
            ['Direction', 'One-way return only'],
            ['Eligibility', 'All guests — onward booking optional'],
            ['Pricing', 'Confirmed by our team, not shown here'],
          ].map(([l, v]) => (
            <div key={l}>
              <div style={{ fontFamily: FONT_BODY, fontSize: 10.5, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.65 }}>{l}</div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 18, marginTop: 4, color: Y.goldLight }}>{v}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── FORM ── */}
      <main style={{ padding: 'clamp(40px,7vw,72px) clamp(20px,5vw,56px) 80px' }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          {done ? (
            <div style={{ background: Y.creamCard, border: `1px solid ${Y.border}`, borderRadius: 20, padding: 'clamp(28px,5vw,44px)', textAlign: 'center' }}>
              <Eyebrow>Request received</Eyebrow>
              <h2 style={{ fontFamily: FONT_DISPLAY, fontWeight: 400, fontSize: 'clamp(28px,4vw,36px)', margin: '14px 0 10px', color: Y.textDark }}>Thank you, {f.name.trim().split(' ')[0]}.</h2>
              <p style={{ fontFamily: FONT_BODY, fontSize: 14.5, lineHeight: 1.75, color: Y.textBody, maxWidth: 480, margin: '0 auto' }}>
                We&apos;ve saved your return-bag request. <strong>This is not a confirmed booking</strong> — our team will
                review it and reach out on WhatsApp to confirm pickup details and pricing.
              </p>
              <div style={{ marginTop: 22, display: 'inline-block', background: '#fff', border: `1px solid ${Y.border}`, borderRadius: 14, padding: '16px 28px' }}>
                <div style={{ fontFamily: FONT_BODY, fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', color: Y.eyebrow }}>Your reference</div>
                <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: Y.darkBrown, marginTop: 4 }}>{done.code}</div>
              </div>
              <div style={{ marginTop: 24 }}>
                <button type="button" onClick={() => { setDone(null); setF(fresh()); submissionIdRef.current = '' }}
                  style={{ fontFamily: FONT_BODY, fontSize: 13, fontWeight: 600, color: Y.darkBrown, background: 'none', border: `1px solid ${Y.border}`, borderRadius: 999, padding: '10px 22px', cursor: 'pointer' }}>
                  Submit another request
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate style={{ background: Y.creamCard, border: `1px solid ${Y.border}`, borderRadius: 20, padding: 'clamp(24px,5vw,40px)' }}>
              <h2 style={{ fontFamily: FONT_DISPLAY, fontWeight: 400, fontSize: 'clamp(24px,3.4vw,30px)', margin: '0 0 6px', color: Y.textDark }}>Book your return pickup</h2>
              <p style={{ fontFamily: FONT_BODY, fontSize: 13.5, lineHeight: 1.7, color: Y.textBody, margin: '0 0 24px' }}>
                One request per guest. We&apos;ll confirm pickup timing and pricing with you directly.
              </p>

              <div className="y2kr-grid">
                <div data-err={E.name ? '1' : '0'}>
                  <label style={labelStyle}>Full name</label>
                  <input style={inputStyle('name')} value={f.name} placeholder="Full name" autoComplete="name" onChange={e => set('name', e.target.value)} />
                  {err('name')}
                </div>
                <div data-err={E.phone ? '1' : '0'}>
                  <label style={labelStyle}>Mobile number</label>
                  <input style={inputStyle('phone')} value={f.phone} placeholder="10-digit number" inputMode="numeric" maxLength={10} autoComplete="tel"
                    onChange={e => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} />
                  {err('phone')}
                </div>
                <div data-err={E.whatsapp ? '1' : '0'}>
                  <label style={labelStyle}>WhatsApp number <em style={{ fontWeight: 400, color: Y.muted }}>(if different)</em></label>
                  <input style={inputStyle('whatsapp')} value={f.whatsapp} placeholder="Leave blank if same as mobile" inputMode="numeric" maxLength={10}
                    onChange={e => set('whatsapp', e.target.value.replace(/\D/g, '').slice(0, 10))} />
                  {err('whatsapp')}
                </div>
                <div data-err={E.email ? '1' : '0'}>
                  <label style={labelStyle}>Email <em style={{ fontWeight: 400, color: Y.muted }}>(optional)</em></label>
                  <input style={inputStyle('email')} type="email" value={f.email} placeholder="your@email.com" autoComplete="email" onChange={e => set('email', e.target.value)} />
                  {err('email')}
                </div>
              </div>

              <div style={{ marginTop: 22 }} data-err={E.hasOnwardBooking ? '1' : '0'}>
                <label style={labelStyle}>Do you have an existing Y2K onward booking?</label>
                <div style={{ display: 'flex', gap: 18, marginTop: 6 }}>
                  {(['yes', 'no'] as const).map(v => (
                    <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 7, fontFamily: FONT_BODY, fontSize: 14, cursor: 'pointer' }}>
                      <input type="radio" name="hasOnward" checked={f.hasOnwardBooking === v} onChange={() => set('hasOnwardBooking', v)} />
                      <span>{v === 'yes' ? 'Yes' : 'No'}</span>
                    </label>
                  ))}
                </div>
                {err('hasOnwardBooking')}
              </div>

              {f.hasOnwardBooking === 'yes' && (
                <div style={{ marginTop: 16 }}>
                  <label style={labelStyle}>Existing onward booking ID <em style={{ fontWeight: 400, color: Y.muted }}>(optional — never blocks your request)</em></label>
                  <input style={inputStyle('onwardBookingId')} value={f.onwardBookingId} placeholder="e.g. BDA-2026-0123, if you have it" onChange={e => set('onwardBookingId', e.target.value)} />
                </div>
              )}

              <hr style={{ margin: '26px 0', border: 'none', borderTop: `1px solid ${Y.border}` }} />

              <div className="y2kr-grid">
                <div data-err={E.pickupAddress ? '1' : '0'} style={{ gridColumn: '1 / -1' }}>
                  <label style={labelStyle}>Pickup address / location in Udaipur</label>
                  <input style={inputStyle('pickupAddress')} value={f.pickupAddress} placeholder="Taj Aravali, Udaipur — room/suite number"
                    onChange={e => set('pickupAddress', e.target.value)} />
                  {err('pickupAddress')}
                </div>
                <div data-err={E.deliveryAddress ? '1' : '0'} style={{ gridColumn: '1 / -1' }}>
                  <label style={labelStyle}>Delivery address in Mumbai</label>
                  <input style={inputStyle('deliveryAddress')} value={f.deliveryAddress} placeholder="Flat / house no., building, street, area, pincode" autoComplete="street-address"
                    onChange={e => set('deliveryAddress', e.target.value)} />
                  {err('deliveryAddress')}
                </div>
                <div>
                  <label style={labelStyle}>Preferred pickup date</label>
                  <input style={{ ...inputStyle('pickupDate'), background: '#F3EEE3', color: Y.textBody }} value={RETURN_DATE_LABEL} readOnly disabled />
                  <span style={{ display: 'block', marginTop: 5, fontSize: 12, color: Y.muted }}>Bags are collected from the venue the day after the wedding ends.</span>
                </div>
                <div>
                  <label style={labelStyle}>Expected delivery timeline <em style={{ fontWeight: 400, color: Y.muted }}>(optional)</em></label>
                  <input style={inputStyle('expectedDeliveryTimeline')} value={f.expectedDeliveryTimeline} placeholder="e.g. within 2–3 days" onChange={e => set('expectedDeliveryTimeline', e.target.value)} />
                </div>
                <div data-err={E.totalBags ? '1' : '0'}>
                  <label style={labelStyle}>Total bag count</label>
                  <input style={inputStyle('totalBags')} value={f.totalBags} placeholder="e.g. 2" inputMode="numeric"
                    onChange={e => set('totalBags', e.target.value.replace(/\D/g, '').slice(0, 2))} />
                  {err('totalBags')}
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={labelStyle}>Bag details / special instructions <em style={{ fontWeight: 400, color: Y.muted }}>(optional)</em></label>
                  <textarea style={{ ...inputStyle('bagDetails'), minHeight: 72, resize: 'vertical' }} value={f.bagDetails} placeholder="Colours, brands, fragile items, anything that helps us identify your bags"
                    onChange={e => set('bagDetails', e.target.value)} />
                </div>
              </div>

              {/* ── Prohibited items (same policy as every BagDrop booking) ── */}
              <div style={{ marginTop: 28, border: '1px solid rgba(176,58,46,0.35)', borderRadius: 16, background: '#FFFBF9', padding: 'clamp(14px,3vw,20px)' }}>
                <p style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: '0.08em', color: '#B03A2E', margin: '0 0 12px', lineHeight: 1.4 }}>{PROHIBITED_ITEMS_HEADING}</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(84px, 1fr))', gap: '12px 8px' }}>
                  {PROHIBITED_ITEMS.map(it => (
                    <div key={it.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, minWidth: 0, textAlign: 'center' }}>
                      <ProhibitedIcon id={it.id} size={44} />
                      <span style={{ fontSize: 11, fontWeight: 600, lineHeight: 1.3, color: '#4B5563' }}>{it.label}</span>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 14, padding: '12px 14px', background: '#FDF1EF', borderLeft: '4px solid #B03A2E', borderRadius: 8 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: '#7A241B', margin: '0 0 6px' }}>{PROHIBITED_DISCLAIMER_TITLE}</p>
                  <p style={{ fontSize: 12.5, lineHeight: 1.65, color: Y.textBody, margin: 0 }}>{PROHIBITED_DISCLAIMER_TEXT}</p>
                </div>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 14, cursor: 'pointer' }} data-err={E.ackProhibited ? '1' : '0'}>
                  <input type="checkbox" checked={f.ackProhibited} onChange={e => set('ackProhibited', e.target.checked)} style={{ marginTop: 3 }} />
                  <span style={{ fontSize: 13, lineHeight: 1.6, color: Y.textDark }}>{PROHIBITED_ACK_TEXT}</span>
                </label>
                {err('ackProhibited')}
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 18, cursor: 'pointer' }} data-err={E.terms ? '1' : '0'}>
                <input type="checkbox" checked={f.terms} onChange={e => set('terms', e.target.checked)} style={{ marginTop: 3 }} />
                <span style={{ fontSize: 13, lineHeight: 1.6, color: Y.textDark }}>
                  I understand this is a request only — pricing and final pickup details will be confirmed by Bagdrop on WhatsApp, and nothing is confirmed or charged yet.
                </span>
              </label>
              {err('terms')}

              {formErr ? (
                <div style={{ marginTop: 18, background: '#FDF1EF', border: '1px solid rgba(176,58,46,0.3)', borderRadius: 10, padding: '12px 16px', fontSize: 13.5, color: '#7A241B' }}>{formErr}</div>
              ) : null}

              <button type="submit" disabled={busy}
                style={{ marginTop: 24, width: '100%', fontFamily: FONT_BODY, fontSize: 14.5, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#fff', background: busy ? Y.muted : Y.darkGreen, border: 'none', borderRadius: 999, padding: '15px 0', cursor: busy ? 'default' : 'pointer' }}>
                {busy ? 'Sending…' : 'Send return-bag request'}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer style={{ background: Y.darkerGreen, color: 'rgba(244,238,228,0.6)', padding: '28px clamp(20px,5vw,56px)', textAlign: 'center', fontFamily: FONT_BODY, fontSize: 12 }}>
        Luggage handled by Bagdrop — Bag. Box. Delivered. · Questions? WhatsApp us at info@bagdrop.co
      </footer>
    </div>
  )
}
