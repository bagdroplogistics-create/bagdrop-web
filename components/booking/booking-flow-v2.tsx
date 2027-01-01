'use client'

// BAGDROP — premium booking experience (v2). PRESENTATION ONLY.
// Same state (BookingState), same validators, same price estimate (flowQuote), same OTP component
// (FlowOtp), same POST /api/bookings call and submit lock as booking-flow.tsx. Only the shell,
// progress, transitions, service cards, route visual and review step are new.
// Enabled with ?v2=1 until the owner approves making it the default (see booking-engine.tsx).

import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, ArrowRight, Check, Lock, ShieldCheck, Pencil, MapPin, Plane, PlaneTakeoff, PlaneLanding,
  Hotel, Building2, Home, TrainFront, Ship, Heart, Luggage, type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PhoneInput } from '@/components/ui/phone-input'
import { cn } from '@/lib/utils'
import { TITLE_OPTIONS } from '@/lib/constants'
import { INITIAL_BOOKING_STATE, isStep4Valid } from '@/lib/booking-types'
import type { BookingState, ServiceId } from '@/lib/booking-types'
import { flowUseCases, useCaseById } from '@/lib/use-cases'
import {
  FLOW_CITIES, FLOW_AIRPORTS, FLOW_SLOTS, MODE_COPY, MIN_PIECES, flowQuote, slotLabel, zoneForCityId,
} from '@/lib/flow-pricing'
import { FlowOtp } from './flow-otp'
import { WeddingInquiry } from './wedding-inquiry'
import { FlowWhere, FlowWhen, FlowBags, defaultsFor, whereValid, whenValid, bagsValid } from './flow-steps'

const STEPS = ['Service', 'Route', 'Schedule', 'Baggage', 'Details', 'Verify', 'Review'] as const
const ICONS: Record<string, LucideIcon> = {
  d2a: PlaneTakeoff, a2d: PlaneLanding, h2a: Hotel, h2h: Building2, d2d: Home, rail: TrainFront, cruise: Ship, wed: Heart,
}
const inr = (n: number) => (n < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN')

const START: BookingState = {
  ...INITIAL_BOOKING_STATE,
  useCaseId: 'd2a', serviceId: 'airport-delivery',
  ...defaultsFor('d2a'),
  flowStd: MIN_PIECES, flowOdd: 0, flowSlot: '08:00', timeSlotId: '08:00 – 10:00',
  bags: [{ type: 'travel', quantity: MIN_PIECES }],
  residency: 'in',
}

interface Props { useCases: { id: string; label: string; tagline: string }[] }

export function BookingFlowV2({ useCases }: Props) {
  const router = useRouter()
  const reduce = useReducedMotion()
  const [step, setStep] = useState(1)
  const [dir, setDir] = useState(1)
  const [weddingForm, setWeddingForm] = useState(false)
  const [booking, setBooking] = useState<BookingState>(START)
  const [payerOther, setPayerOther] = useState(false)
  const [payerName, setPayerName] = useState('')
  const [payerContact, setPayerContact] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [unlocked, setUnlocked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const headingRef = useRef<HTMLDivElement>(null)
  const firstRender = useRef(true)

  const patch = (p: Partial<BookingState>) => setBooking(b => ({ ...b, ...p }))
  const go = (n: number) => { setDir(n >= step ? 1 : -1); setStep(n); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }) }
  useEffect(() => { // move focus to the new step for keyboard / screen-reader users
    if (firstRender.current) { firstRender.current = false; return }
    headingRef.current?.focus({ preventScroll: true })
  }, [step])

  const cases = useMemo(() => {
    if (!useCases.length) return flowUseCases({})
    return useCases.map(u => useCaseById(u.id)).filter((u): u is NonNullable<typeof u> => !!u)
  }, [useCases])
  const def = useCaseById(booking.useCaseId)
  const mode = def?.mode ?? 'road'
  const quote = useMemo(() => flowQuote({
    mode, uc: booking.useCaseId ?? '',
    zoneFrom: zoneForCityId(booking.fromCity), zoneTo: zoneForCityId(booking.toCity),
    std: booking.flowStd ?? MIN_PIECES, odd: booking.flowOdd ?? 0,
    slotFrom: booking.flowSlot ?? null, date: booking.date,
  }), [mode, booking])

  function pickUseCase(id: string) {
    const d = useCaseById(id)
    if (!d) return
    patch({ useCaseId: id, serviceId: d.service as ServiceId, ...defaultsFor(id), travelReference: '', flightNumber: '' })
  }

  // Synchronous in-flight lock (same as the live form): a fast double tap must never create two inquiries.
  const submitLock = useRef(false)
  async function submit(intl = false) {
    if (submitLock.current) return
    submitLock.current = true
    setSubmitting(true); setError(null)
    const payerNote = payerOther && payerName.trim()
      ? `[Payer] ${payerName.trim()}${payerContact.trim() ? ' (' + payerContact.trim() + ')' : ''}` : ''
    const extra = [
      booking.flowOdd ? `Oversize pieces: ${booking.flowOdd}` : '',
      booking.travelReference?.trim() ? `${MODE_COPY[mode].refLabel || 'Reference'}: ${booking.travelReference.trim()}` : '',
      intl ? '[Identity] International traveller: passport verification by our team required before pickup' : '',
    ]
    const toSend: BookingState = { ...booking, notes: [booking.notes.trim(), payerNote, ...extra].filter(Boolean).join(' | ') }
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          booking: toSend,
          pricing: quote ? { total: Math.round(quote.total), totalBags: quote.actual } : undefined,
          residency: intl ? 'intl' : 'in',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Booking failed')
      sessionStorage.setItem('bagdrop_booking', JSON.stringify({ booking: toSend, trackingId: data.trackingId }))
      router.push('/book/confirmation?id=' + data.trackingId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Booking failed. Please try again.')
      submitLock.current = false
      setSubmitting(false)
    }
  }

  if (weddingForm) return <div className="px-4 pb-10 pt-[96px] sm:px-6 lg:px-8"><WeddingInquiry onBack={() => setWeddingForm(false)} /></div>

  const labelOf = (id: string | null) =>
    FLOW_CITIES.find(c => c.id === id)?.label ?? FLOW_AIRPORTS.find(a => a.id === id)?.label ?? id ?? '—'
  const slotObj = FLOW_SLOTS.find(s => s.from === booking.flowSlot)
  const pieces = `${booking.flowStd ?? MIN_PIECES} bag${(booking.flowStd ?? MIN_PIECES) !== 1 ? 's' : ''}${booking.flowOdd ? ` + ${booking.flowOdd} oversize` : ''}`
  const intl = booking.residency === 'intl'
  const hasRoute = !!(booking.fromCity && booking.toCity)
  const slide = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
    : { initial: { opacity: 0, x: dir * 40 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: dir * -40 }, transition: { duration: 0.32, ease: 'easeOut' as const } }
  const card = 'space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_rgba(23,38,56,0.08)] sm:p-7'

  return (
    <div className="min-h-screen bg-[#F4F6F9]">
      {/* Hero band + progress */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#172638] via-[#1d3148] to-[#263B50] pb-16 pt-[88px] text-white">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand/20" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-brand/10" aria-hidden="true" />
        <div className="relative mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-orange-300"><Luggage className="h-4 w-4" /> Book a delivery</div>
          <h1 className="mt-2 font-display text-3xl font-black leading-tight sm:text-4xl">Travel Light. <span className="text-brand">We Handle Your Bags.</span></h1>
          <p className="mt-2 max-w-xl text-sm text-white/70">Door-to-airport, airport-to-door, or intercity. Choose your service and tell us about your journey.</p>

          {/* Desktop stepper */}
          <ol className="mt-7 hidden items-center sm:flex" aria-label="Booking progress">
            {STEPS.map((l, i) => {
              const n = i + 1, done = n < step, cur = n === step
              return (
                <li key={l} className="flex flex-1 items-center last:flex-none" aria-current={cur ? 'step' : undefined}>
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors',
                    done ? 'bg-brand text-white' : cur ? 'bg-white text-[#172638] ring-4 ring-brand/40' : 'bg-white/15 text-white/60')}>
                    {done ? <Check className="h-4 w-4" /> : n}
                  </span>
                  <span className={cn('ml-2 text-xs font-medium', cur ? 'text-white' : 'text-white/55')}>{l}</span>
                  {n < STEPS.length && <span className="mx-3 h-0.5 flex-1 overflow-hidden rounded bg-white/15"><motion.span className="block h-full bg-brand" initial={false} animate={{ width: done ? '100%' : '0%' }} transition={{ duration: reduce ? 0 : 0.4 }} /></span>}
                </li>
              )
            })}
          </ol>
          {/* Mobile progress */}
          <div className="mt-6 sm:hidden">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><motion.div className="h-full bg-brand" initial={false} animate={{ width: `${(step / STEPS.length) * 100}%` }} transition={{ duration: reduce ? 0 : 0.4 }} /></div>
            <p className="mt-2 text-xs font-medium text-white/80">Step {step} of {STEPS.length} · {STEPS[step - 1]}</p>
          </div>
        </div>
      </section>

      <p className="sr-only" aria-live="polite">Step {step} of {STEPS.length}: {STEPS[step - 1]}</p>

      <div className="relative z-10 mx-auto -mt-8 max-w-5xl px-4 pb-20 sm:px-6">
        {error && <div role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={step} {...slide} className={card}>
                <div ref={headingRef} tabIndex={-1} className="outline-none" />

                {step === 1 && (
                  <>
                    <Head title="How can Bagdrop help you travel lighter?" sub="Choose the baggage service that best suits your journey." />
                    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-4">
                      {cases.map(u => {
                        const sel = booking.useCaseId === u.id
                        const Icon = ICONS[u.id] ?? Luggage
                        return (
                          <motion.button key={u.id} type="button" onClick={() => pickUseCase(u.id)} aria-pressed={sel}
                            whileHover={reduce ? undefined : { y: -3 }} whileTap={reduce ? undefined : { scale: 0.98 }}
                            className={cn('relative rounded-2xl border-2 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                              sel ? 'border-brand bg-orange-50 shadow-md' : 'border-slate-200 bg-white hover:border-brand/40')}>
                            {sel && <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white"><Check className="h-3 w-3" /></span>}
                            <span className={cn('mb-3 flex h-10 w-10 items-center justify-center rounded-xl', sel ? 'bg-brand text-white' : 'bg-slate-100 text-[#263B50]')}><Icon className="h-5 w-5" /></span>
                            <p className={cn('text-[15px] font-semibold', sel ? 'text-brand' : 'text-[#172638]')}>{u.label}</p>
                            <p className="mt-0.5 text-sm text-slate-500">{u.tagline}</p>
                          </motion.button>
                        )
                      })}
                    </div>
                    <Bar><span /><Button variant="primary" size="lg" disabled={!booking.serviceId}
                      onClick={() => (booking.useCaseId === 'wed' ? setWeddingForm(true) : go(2))}>Continue <ArrowRight className="h-4 w-4" /></Button></Bar>
                  </>
                )}

                {step === 2 && (
                  <>
                    <Head title="Where are we collecting and delivering your bags?" sub="Pickup and delivery points for your journey." />
                    <RouteVisual from={hasRoute ? labelOf(booking.fromCity) : 'Pickup'} to={hasRoute ? labelOf(booking.toCity) : 'Delivery'} reduce={!!reduce} />
                    <FlowWhere state={booking} onChange={patch} />
                    <Nav onBack={() => go(1)} onNext={() => go(3)} nextOk={whereValid(booking)} />
                  </>
                )}

                {step === 3 && (
                  <>
                    <Head title="When should we collect your bags?" sub="Delivery takes 2–5 working days from the date we receive your bags." />
                    <Reveal reduce={!!reduce}><FlowWhen state={booking} onChange={patch} /></Reveal>
                    <Nav onBack={() => go(2)} onNext={() => go(4)} nextOk={whenValid(booking)} />
                  </>
                )}

                {step === 4 && (
                  <>
                    <Head title="Tell us a little about your luggage." sub="We weigh at pickup, so an approximate count is fine." />
                    <Reveal reduce={!!reduce}><FlowBags state={booking} onChange={patch} /></Reveal>
                    <Nav onBack={() => go(3)} onNext={() => go(5)} nextOk={bagsValid(booking)} />
                  </>
                )}

                {step === 5 && (
                  <>
                    <Head title="Who is travelling?" sub="Name exactly as on the ID you will verify with. The bags are released only to this name or the OTP they share." />
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-[110px_1fr]">
                        <div className="space-y-1.5">
                          <label htmlFor="f-title" className="block text-sm font-medium text-[#172638]">Title</label>
                          <select id="f-title" className="input-base" value={booking.title} onChange={e => patch({ title: e.target.value as BookingState['title'] })}>
                            {TITLE_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="f-name" className="block text-sm font-medium text-[#172638]">Traveller&apos;s full name <span className="text-brand">*</span></label>
                          <input id="f-name" className="input-base" placeholder="As on Aadhaar or passport" autoComplete="name" value={booking.name} onChange={e => patch({ name: e.target.value })} />
                          <p className="text-[11px] text-slate-500">Enter your full name as on your ID, for example “Monaliben Keyur Patel”. Identity verification happens after our team confirms your booking.</p>
                        </div>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label htmlFor="phone" className="block text-sm font-medium text-[#172638]">Mobile <span className="text-brand">*</span></label>
                          <PhoneInput id="phone" variant="public" countryIso2={booking.countryIso2 || 'IN'} nationalNumber={booking.phone}
                            onCountryChange={iso2 => patch({ countryIso2: iso2 })} onNumberChange={d => patch({ phone: d })} placeholder="98765 43210" required />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="f-email" className="block text-sm font-medium text-[#172638]">Email</label>
                          <input id="f-email" type="email" inputMode="email" className="input-base" placeholder="name@mail.com" autoComplete="email" value={booking.email} onChange={e => patch({ email: e.target.value })} />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="f-res" className="block text-sm font-medium text-[#172638]">Traveller is</label>
                        <select id="f-res" className="input-base" value={booking.residency ?? 'in'} onChange={e => patch({ residency: e.target.value as 'in' | 'intl' })}>
                          <option value="in">Indian resident · Aadhaar</option>
                          <option value="intl">International · passport</option>
                        </select>
                      </div>
                      <label className="flex items-start gap-3 text-sm text-slate-600">
                        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={payerOther} onChange={e => setPayerOther(e.target.checked)} />
                        <span>Someone else is paying (family abroad, company, planner)</span>
                      </label>
                      {payerOther && (
                        <div className="grid gap-4 sm:grid-cols-2">
                          <input className="input-base" placeholder="Payer name" value={payerName} onChange={e => setPayerName(e.target.value)} />
                          <input className="input-base" placeholder="Payer mobile or email" value={payerContact} onChange={e => setPayerContact(e.target.value)} />
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <label htmlFor="f-notes" className="block text-sm font-medium text-[#172638]">Anything we should know (optional)</label>
                        <input id="f-notes" className="input-base" placeholder="Gate code, call before arriving, fragile item inside" value={booking.notes} onChange={e => patch({ notes: e.target.value })} />
                      </div>
                    </div>
                    <Nav onBack={() => go(4)} onNext={() => go(6)} nextOk={isStep4Valid(booking)} nextLabel="Verify mobile" />
                  </>
                )}

                {step === 6 && (
                  <>
                    <Head title="Verify your mobile" sub="One code to your mobile unlocks your price." />
                    {unlocked ? (
                      <motion.div initial={reduce ? false : { scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-800" role="status">
                        <ShieldCheck className="h-5 w-5 shrink-0" />
                        <span>{quote ? 'Mobile verified. Your estimate is shown with your booking summary. Our team confirms the final amount.' : 'Mobile verified. We confirm the route and price for this city within the hour.'}</span>
                      </motion.div>
                    ) : (
                      <div className="flex flex-col items-start gap-3">
                        <p className="flex items-center gap-2 text-sm text-slate-600"><Lock className="h-4 w-4" /> Verify <b>{booking.phone || 'your mobile'}</b> to unlock your price.</p>
                        <FlowOtp phone={booking.phone} countryIso2={booking.countryIso2} disabled={!isStep4Valid(booking)}
                          onVerified={t => { setToken(t); setUnlocked(true) }} />
                      </div>
                    )}
                    <Nav onBack={() => go(5)} onNext={() => go(7)} nextOk={unlocked && !!token} nextLabel="Review booking" />
                  </>
                )}

                {step === 7 && (
                  <>
                    <Head title="Your journey, all set." sub="Check everything below. Submitting sends a booking request. It is not a confirmed booking and nothing is charged now." />
                    <RouteVisual from={labelOf(booking.fromCity)} to={labelOf(booking.toCity)} reduce={!!reduce} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Sum title="Service" onEdit={() => go(1)} rows={[['Service', def?.label ?? '—']]} />
                      <Sum title="Route" onEdit={() => go(2)} rows={[['From', labelOf(booking.fromCity)], ['To', labelOf(booking.toCity)]]} />
                      <Sum title="Schedule" onEdit={() => go(3)} rows={[['Travel', [booking.travelReference?.trim(), booking.date].filter(Boolean).join(' · ') || '—'], ['Pickup', slotObj ? slotLabel(slotObj) : '—']]} />
                      <Sum title="Baggage" onEdit={() => go(4)} rows={[['Pieces', pieces]]} />
                      <Sum title="Traveller" onEdit={() => go(5)} rows={[['Name', booking.name.trim() || '—'], ['Mobile', `${booking.phone} (verified)`], ['Email', booking.email.trim() || '—']]} />
                    </div>
                    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                    <Bar>
                      <Button variant="secondary" size="lg" onClick={() => go(6)} disabled={submitting}><ArrowLeft className="h-4 w-4" /> Back</Button>
                      <Button variant="primary" size="lg" className="flex-1 sm:flex-none" onClick={() => submit(intl)} disabled={!unlocked || !token || submitting}>
                        {submitting ? (<><span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> Submitting…</>) : 'Submit booking request'}
                      </Button>
                    </Bar>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Booking summary and price: same data and wording as the current form */}
          <aside className="order-first space-y-4 lg:order-last">
            <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 text-sm shadow-sm lg:sticky lg:top-24">
              <h3 className="font-display text-sm font-semibold text-[#172638]">Your booking</h3>
              <Row k="Service" v={def?.label ?? '—'} />
              <Row k="Route" v={hasRoute ? `${labelOf(booking.fromCity)} → ${labelOf(booking.toCity)}` : '—'} />
              <Row k="Travel" v={[booking.travelReference?.trim(), booking.date].filter(Boolean).join(' · ') || '—'} />
              <Row k="Pickup" v={slotObj ? slotLabel(slotObj) : '—'} />
              <div className="flex justify-between gap-2 text-sm"><span className="text-slate-500">Pieces</span><span className="text-right font-medium text-[#172638]"><Tick n={booking.flowStd ?? MIN_PIECES} reduce={!!reduce} /> bag{(booking.flowStd ?? MIN_PIECES) !== 1 ? 's' : ''}{booking.flowOdd ? ` + ${booking.flowOdd} oversize` : ''}</span></div>
              <Row k="Traveller" v={booking.name.trim() || '—'} />
              <div className="mt-2 rounded-2xl bg-[#172638] p-4 text-white">
                <p className="text-[11px] uppercase tracking-wide opacity-70">{unlocked ? 'Estimated price' : 'Price after one OTP'}</p>
                <div className={cn(!unlocked && 'pointer-events-none select-none blur-md')} aria-hidden={!unlocked}>
                  {quote ? (
                    <>
                      <p className="mt-1 text-3xl font-bold">{inr(quote.total)}</p>
                      <p className="mt-1 text-xs opacity-75">per piece {inr(quote.perPiece)} · {quote.actual} actual, {quote.billed} billed · incl. GST</p>
                      <div className="mt-2 space-y-1 text-xs opacity-85">
                        <Line k={`Rate ₹${quote.rate.toLocaleString('en-IN')} × ${quote.billed}`} v={inr(quote.base)} />
                        <Line k="Oversize" v={quote.oversize ? inr(quote.oversize) : '—'} />
                        <Line k={MODE_COPY[mode].handling} v={quote.handling ? inr(quote.handling) : '—'} />
                        <Line k="Slab" v={quote.slab ? inr(quote.slab) : '—'} />
                        <Line k="Peak and slot" v={quote.peak ? inr(quote.peak) : '—'} />
                        <Line k="GST 18%" v={inr(quote.gst)} />
                      </div>
                    </>
                  ) : (<p className="mt-1 text-sm">We confirm the route and price for this city within the hour.</p>)}
                </div>
              </div>
              <p className="text-[11px] text-slate-500">From ₹2,500 per bag · minimum 2 · estimate only, our team confirms the final amount before pickup. No payment now.</p>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-5 text-sm">
              <h3 className="mb-2 font-display text-sm font-semibold text-[#172638]">Good to know</h3>
              <ul className="space-y-2 text-slate-600">
                <li><b className="font-mono text-[11px] text-slate-500">Seal</b> · Each bag gets a numbered RFID seal and 4 photos at pickup. You get them on WhatsApp.</li>
                <li><b className="font-mono text-[11px] text-slate-500">Airport</b> · Bags are at the Bagdrop counter 4 hours before departure. Show your booking reference and ID at the counter.</li>
                <li><b className="font-mono text-[11px] text-slate-500">Weight</b> · We weigh at pickup. Over 32 kg becomes oversize with your approval before it leaves.</li>
                <li><b className="font-mono text-[11px] text-slate-500">Changes</b> · Free reschedule up to 6 hours before pickup. Flight delays re-plan automatically.</li>
                <li><b className="font-mono text-[11px] text-slate-500">Privacy</b> · Identity is checked by a licensed provider. We store a reference, not your ID.</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

function Head({ title, sub }: { title: string; sub: string }) {
  return <div><h2 className="font-display text-xl font-semibold text-[#172638] sm:text-2xl">{title}</h2><p className="mt-1 text-sm text-slate-500">{sub}</p></div>
}
/** Button row. Sticks to the bottom of the screen on phones so Continue is always in thumb reach. */
function Bar({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-5 -mb-5 mt-2 flex items-center justify-between gap-3 rounded-b-3xl border-t border-slate-100 bg-white/95 px-5 py-3 backdrop-blur sm:-mx-7 sm:-mb-7 sm:px-7 lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:pt-2"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>{children}</div>
  )
}
function Nav({ onBack, onNext, nextOk, nextLabel = 'Continue' }: { onBack: () => void; onNext: () => void; nextOk: boolean; nextLabel?: string }) {
  return (
    <Bar>
      <Button variant="secondary" size="lg" onClick={onBack}><ArrowLeft className="h-4 w-4" /> Back</Button>
      <Button variant="primary" size="lg" disabled={!nextOk} onClick={onNext}>{nextLabel} <ArrowRight className="h-4 w-4" /></Button>
    </Bar>
  )
}
function RouteVisual({ from, to, reduce }: { from: string; to: string; reduce: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3" role="img" aria-label={`Route from ${from} to ${to}`}>
      <div className="flex min-w-0 flex-col items-center gap-1 text-center"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#172638] text-white"><MapPin className="h-4 w-4" /></span><span className="max-w-[110px] truncate text-xs font-semibold text-[#172638]">{from}</span></div>
      <div className="relative h-8 flex-1">
        <motion.span className="absolute left-0 right-0 top-1/2 origin-left border-t-2 border-dashed border-brand" initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, ease: 'easeOut' }} />
        <motion.span className="absolute top-1/2 -translate-y-1/2 text-brand" initial={reduce ? false : { left: '0%', opacity: 0 }} animate={{ left: '45%', opacity: 1 }} transition={{ duration: 0.7, ease: 'easeOut' }}><Plane className="h-5 w-5" /></motion.span>
      </div>
      <div className="flex min-w-0 flex-col items-center gap-1 text-center"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white"><MapPin className="h-4 w-4" /></span><span className="max-w-[110px] truncate text-xs font-semibold text-[#172638]">{to}</span></div>
    </div>
  )
}
function Sum({ title, rows, onEdit }: { title: string; rows: [string, string][]; onEdit: () => void }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</h3>
        <button type="button" onClick={onEdit} className="flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><Pencil className="h-3 w-3" /> Edit</button>
      </div>
      <div className="space-y-1">{rows.map(([k, v]) => <Row key={k} k={k} v={v} />)}</div>
    </div>
  )
}
function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-2 text-sm"><span className="text-slate-500">{k}</span><span className="text-right font-medium text-[#172638]">{v}</span></div>
}
function Line({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-2"><span>{k}</span><span className="font-mono">{v}</span></div>
}

/** Fade + gentle expand on mount (calendar and baggage panels). Instant when reduced motion is on. */
function Reveal({ children, reduce }: { children: React.ReactNode; reduce: boolean }) {
  return <motion.div initial={reduce ? false : { opacity: 0, scale: 0.98, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.28, ease: 'easeOut' }}>{children}</motion.div>
}
/** Small number that pops when the bag count changes. */
function Tick({ n, reduce }: { n: number; reduce: boolean }) {
  return <AnimatePresence mode="popLayout" initial={false}><motion.span key={n} className="inline-block"
    initial={reduce ? false : { y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={reduce ? undefined : { y: 8, opacity: 0 }} transition={{ duration: 0.18 }}>{n}</motion.span></AnimatePresence>
}
