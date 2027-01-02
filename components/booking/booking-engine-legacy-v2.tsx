'use client'

// BAGDROP — redesigned booking journey, the live form at /book.
// Seven airline-style screens instead of the live form's four, collecting exactly the same fields
// with the same services, validation rules, pricing (calculatePrice), OTP endpoints and
// POST /api/bookings payload. The live step files are not imported or changed.

import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import Image from 'next/image'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, BriefcaseBusiness, CalendarDays, ClipboardCheck, Clock, Luggage, MapPin, MessageCircle, Route as RouteIcon, Send, ShieldCheck, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { calculatePrice } from '@/lib/pricing'
import { flightFixups, t2ArrivalTimeMissing } from '@/lib/t2-arrival'
import { useBagsDelivered } from '@/components/inner/bags-delivered'
import { adjustPickup } from '@/lib/pickup-adjust'
import { istToday, pickupIsAhead } from '@/lib/pickup-window'
import { SERVICE_TYPES, SITE } from '@/lib/constants'
import { INITIAL_BOOKING_STATE, isStep1Valid, isStep2Valid, isStep3Valid, isStep4Valid, minDeliveryDate } from '@/lib/booking-types'
import type { BookingState } from '@/lib/booking-types'
import { VerifyModal } from './v2/verify-modal'
import { cityLabel } from './v2/shared'
import { ServiceStep, RouteStep } from './v2/service-route'
import { ScheduleStep, AddressStep } from './v2/schedule-address'
import { BagsStep } from './v2/bags-step'
import { DetailsStep } from './v2/details-step'
import { ReviewStep, SidePass } from './v2/boarding-pass'

const STEPS: { label: string; icon: React.ElementType; ok: (s: BookingState) => boolean }[] = [
  { label: 'Service', icon: BriefcaseBusiness, ok: s => !!s.serviceId },
  { label: 'Route', icon: RouteIcon, ok: isStep1Valid },
  { label: 'Schedule', icon: CalendarDays, ok: s => !!(s.date && s.timeSlotId && pickupIsAhead(s.date, s.timeSlotId)) && (!s.deliveryDate || s.deliveryDate >= minDeliveryDate(s.date, s.fromCity, s.toCity)) },
  { label: 'Bags', icon: Luggage, ok: isStep2Valid },
  { label: 'Address', icon: MapPin, ok: s => isStep3Valid(s) && !t2ArrivalTimeMissing(s) },
  { label: 'Details', icon: UserRound, ok: isStep4Valid },
  { label: 'Review', icon: ClipboardCheck, ok: () => true },
]
const LAST = STEPS.length

type Action = { type: 'RESTORE'; booking: BookingState; step: number } | { type: 'PATCH'; payload: Partial<BookingState> } | { type: 'GO'; step: number; editing?: boolean }
/** The pickup the customer chose, kept while the form has moved it to after a T2 landing. Correcting the flight time restores it. */
type Wanted = Pick<BookingState, 'date' | 'timeSlotId' | 'deliveryDate'>
interface EngineState { step: number; dir: number; editing: boolean; booking: BookingState; wanted: Wanted | null }

function settlePickup(state: EngineState): EngineState {
  const asked: BookingState = { ...state.booking, ...state.wanted }
  const moved = adjustPickup(asked)
  if (!moved) return { ...state, booking: asked, wanted: null }
  return { ...state, booking: moved, wanted: { date: asked.date, timeSlotId: asked.timeSlotId, deliveryDate: asked.deliveryDate } }
}

function reducer(state: EngineState, a: Action): EngineState {
  if (a.type === 'RESTORE') return { step: a.step, dir: 1, editing: false, booking: a.booking, wanted: null }
  if (a.type === 'PATCH') {
    const booking = { ...state.booking, ...a.payload }
    const fixed = { ...booking, ...flightFixups({ ...state.booking, date: booking.date }, booking) }
    // A new pickup chosen by the customer replaces the remembered one (checked when they leave the screen).
    if (['date', 'timeSlotId', 'deliveryDate'].some(k => k in a.payload)) return { ...state, booking: fixed, wanted: null }
    return settlePickup({ ...state, booking: fixed })
  }
  const step = Math.min(LAST, Math.max(1, a.step))
  state = settlePickup(state)
  return { ...state, step, dir: step >= state.step ? 1 : -1, editing: a.editing ?? (step !== LAST && state.editing) }
}

// A half-filled form survives a reload of this tab (phones often reload it after a trip to WhatsApp).
// Kept in this browser tab only, gone when the tab closes, and cleared once the booking is sent.
const DRAFT = 'bagdrop_booking_draft'

function readDraft(): { booking: BookingState; step: number } | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null')
    if (!d?.booking?.serviceId) return null
    const booking: BookingState = { ...INITIAL_BOOKING_STATE, ...d.booking }
    if (booking.date && booking.date < istToday()) { booking.date = ''; booking.deliveryDate = '' }
    const broken = STEPS.findIndex(s => !s.ok(booking))
    return { booking, step: Math.min(Number(d.step) || 1, broken === -1 ? LAST : broken + 1) }
  } catch { return null }
}

/** Opens WhatsApp with where the customer is stuck. Never includes their name, number or address. */
function helpLink(b: BookingState, label: string): string {
  const service = SERVICE_TYPES.find(s => s.id === b.serviceId)?.label
  const route = b.fromCity && b.toCity ? `${cityLabel(b.fromCity)} to ${cityLabel(b.toCity)}` : ''
  const about = [service, route].filter(Boolean).join(', ')
  return `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(`Hi! I need help with my booking on the Bagdrop website. I'm on the ${label} step${about ? ` (${about})` : ''}.`)}`
}

// Same three claims as the live page header. They drift a few pixels, slowly and out of step with
// each other; the drift is off when the visitor prefers reduced motion (MotionConfig below).
const TRUST = [
  { label: 'Marine Insurance Add-on',  icon: ShieldCheck, tone: 'text-emerald-700', place: 'xl:mr-16' },
  { label: '24–72 Hour Delivery', icon: Clock,       tone: 'text-brand-dark',  place: '' },
  { label: '12,000+ Bags Delivered',   icon: Luggage,     tone: 'text-sky-700',     place: 'xl:mr-28' },
]
function TrustBadges() {
  const bags = useBagsDelivered() // goes up by one every day, as on the home page
  return (
    <ul className="mt-5 flex flex-wrap gap-2 xl:mt-0 xl:shrink-0 xl:flex-col xl:items-end xl:gap-3" role="list">
      {TRUST.map(({ label, icon: Icon, tone, place }, i) => (
        <motion.li key={label} className={place} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.12, duration: 0.45, ease: 'easeOut' }}>
          <motion.span animate={{ y: [0, -6, 0] }} transition={{ duration: 4.5 + i * 0.7, delay: i * 0.5, repeat: Infinity, ease: 'easeInOut' }}
            className="flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold max-sm:gap-1.5 max-sm:px-2.5 max-sm:py-1.5 max-sm:text-xs text-[#172638] shadow-[0_8px_24px_rgba(13,27,42,0.28)] xl:px-4 xl:py-2.5 xl:text-sm">
            <Icon className={cn('h-4 w-4 shrink-0 xl:h-[18px] xl:w-[18px]', tone)} strokeWidth={2} />{label.replace('12,000+', bags)}
          </motion.span>
        </motion.li>
      ))}
    </ul>
  )
}

// Forward slides in from the right, back slides in from the left.
const SLIDE = {
  enter:  (d: number) => ({ opacity: 0, x: 56 * d }),
  centre: { opacity: 1, x: 0 },
  exit:   (d: number) => ({ opacity: 0, x: -56 * d }),
}

export function LegacyBookingEngineV2() {
  const router = useRouter()
  const [{ step, dir, editing, booking, wanted }, dispatch] = useReducer(reducer, { step: 1, dir: 1, editing: false, booking: INITIAL_BOOKING_STATE, wanted: null })
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [showOtpModal, setShowOtpModal] = useState(false)
  const submitLock = useRef(false)

  const pricing = useMemo(() => calculatePrice(booking), [booking])
  const patch = (payload: Partial<BookingState>) => dispatch({ type: 'PATCH', payload })
  // Only a T2 flight detail is missing on this screen: keep Continue active so a tap explains why.
  const t2Blocks = STEPS[step - 1].label === 'Address' && isStep3Valid(booking) && t2ArrivalTimeMissing(booking)
  const valid = STEPS[step - 1].ok(booking) || t2Blocks
  const [showT2Error, setShowT2Error] = useState(false)

  useEffect(() => {
    const d = readDraft()
    if (d) dispatch({ type: 'RESTORE', ...d })
  }, [])
  useEffect(() => {
    if (booking === INITIAL_BOOKING_STATE || submitLock.current) return
    try { sessionStorage.setItem(DRAFT, JSON.stringify({ booking, step })) } catch { /* storage blocked: the form still works */ }
  }, [booking, step])

  function next() {
    if (t2Blocks) { setShowT2Error(true); const el = document.getElementById(booking.flightDateTime ? 't2-arrival-time' : 't2-arrival-date'); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center' }); return }
    if (!editing) return dispatch({ type: 'GO', step: step + 1 })
    // After an edit from Review, go straight back there unless the edit left something to fix.
    const broken = STEPS.findIndex(s => !s.ok(booking))
    dispatch({ type: 'GO', step: broken === -1 ? LAST : broken + 1 })
  }

  // On every step change bring the form (not the photo header) to the top and move focus to it.
  const card = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const el = card.current
    if (!el) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 88, behavior: calm ? 'auto' : 'smooth' })
    el.focus({ preventScroll: true })
  }, [step])

  // Same as the live form: Submit opens the OTP modal; the booking is sent only after OTP verifies.
  // The modal stays open while sending (progress animation) and closes only if sending fails.
  function handleBookingSubmit() {
    if (submitLock.current) return
    // Something stopped being valid meanwhile (e.g. the chosen pickup time has passed): take the customer there.
    const broken = STEPS.findIndex(s => !s.ok(booking))
    if (broken !== -1) return dispatch({ type: 'GO', step: broken + 1, editing: true })
    setSubmitError(null)
    setShowOtpModal(true)
  }
  async function handleOtpVerified() {
    if (submitLock.current) return
    submitLock.current = true
    setSubmitting(true)
    // Empty the saved form as soon as the inquiry is sent, so a refresh never shows a submitted booking again.
    try { sessionStorage.removeItem(DRAFT) } catch { /* storage blocked */ }
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking, pricing }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Booking failed')
      try { sessionStorage.setItem('bagdrop_booking', JSON.stringify({ booking, trackingId: data.trackingId })) } catch { /* storage blocked */ }
      router.push('/book/confirmation?id=' + data.trackingId + '&v2=1')
    } catch (err) {
      // Not sent: keep the customer's entries.
      try { sessionStorage.setItem(DRAFT, JSON.stringify({ booking, step })) } catch { /* storage blocked */ }
      setShowOtpModal(false)
      setSubmitError(err instanceof Error ? err.message : 'Booking failed. Please try again.')
      submitLock.current = false
      setSubmitting(false)
    }
  }

  const props = { state: booking, onChange: patch }
  const review = step === LAST

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {showOtpModal && (
          <VerifyModal phone={booking.phone} countryIso2={booking.countryIso2} onVerified={handleOtpVerified} onClose={() => setShowOtpModal(false)} />
        )}
      </AnimatePresence>

      <div className="bg-[#F4F6F9]">
        <section className="relative overflow-hidden pt-[72px]">
          <div className="absolute inset-0" aria-hidden="true">
            <Image src="https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1920&q=85&auto=format&fit=crop" alt="" fill priority sizes="100vw" className="object-cover object-center" />
            <div className="absolute inset-0 bg-[#0d1b2a]/60" />
          </div>
          <div className="section-container relative pb-28 pt-8 sm:pb-32 sm:pt-12 xl:flex xl:items-center xl:justify-between xl:gap-10">
            <div>
            <h1 className="text-balance font-display text-[28px] font-bold leading-tight text-white sm:text-[40px]">Travel Light. We Handle Your Bags.</h1>
            <p className="mt-2 max-w-xl text-[15px] text-white/90 sm:text-base">Door-to-airport, airport-to-door, or intercity — pick your service and book in under 2 minutes.</p>
            </div>
            <TrustBadges />
          </div>
        </section>

        {/* One wide boarding pass, as wide as the site container: progress on top, form on the left,
            the summary as a tear-off stub on the right. */}
        <div className="section-container relative z-10 -mt-20 pb-16">
          <div ref={card} tabIndex={-1} className="rounded-3xl bg-white shadow-[0_20px_50px_rgba(13,27,42,0.18)] !outline-none">
            <nav aria-label="Booking progress" className="border-b border-slate-200 px-5 pb-4 pt-4 sm:px-8 sm:pt-5">
              <ol className="flex gap-1.5 lg:gap-2.5">
                {STEPS.map((s, i) => {
                  const n = i + 1, Icon = s.icon
                  return (
                    <li key={s.label} className="flex-1" aria-current={n === step ? 'step' : undefined}>
                      <button type="button" disabled={n >= step || submitting} onClick={() => dispatch({ type: 'GO', step: n })} aria-label={`Step ${n}: ${s.label}`}
                        className="group block w-full rounded pt-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                        <span className={cn('mb-2.5 hidden items-center gap-2 text-sm sm:flex', n === step ? 'font-bold text-[#172638]' : n < step ? 'font-medium text-slate-700 group-hover:text-brand-dark' : 'text-slate-500')}>
                          <Icon className={cn('hidden h-[18px] w-[18px] shrink-0 md:block', n <= step && 'text-brand')} strokeWidth={1.75} />{s.label}
                        </span>
                        <span className="block h-1 overflow-hidden rounded-full bg-slate-200">
                          <motion.span className="block h-full rounded-full bg-brand" initial={false} animate={{ width: n <= step ? '100%' : '0%' }} transition={{ duration: 0.4, ease: 'easeOut' }} />
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
              <p className="mt-2 text-sm font-semibold text-[#172638] sm:hidden" aria-live="polite">Step {step} of {LAST}: {STEPS[step - 1].label}</p>
            </nav>

            <div className={cn('grid', !review && 'lg:grid-cols-[1fr_300px]')}>
            <div className="flex min-w-0 flex-col">
            <div className="relative flex-1 overflow-x-clip px-5 py-6 has-[[data-menu]]:z-30 sm:px-8 sm:py-8 lg:min-h-[420px]">
              <AnimatePresence mode="wait" initial={false} custom={dir}>
                <motion.div key={step} custom={dir} variants={SLIDE} initial="enter" animate="centre" exit="exit" transition={{ duration: 0.24, ease: 'easeOut' }}>
                  {step === 1 && <ServiceStep {...props} />}
                  {step === 2 && <RouteStep {...props} />}
                  {step === 3 && <ScheduleStep {...props} />}
                  {step === 4 && <BagsStep {...props} />}
                  {step === 5 && <AddressStep {...props} showT2Error={showT2Error} pickupMoved={!!wanted} />}
                  {step === 6 && <DetailsStep {...props} />}
                  {step === 7 && <ReviewStep state={booking} onEdit={n => dispatch({ type: 'GO', step: n, editing: true })} />}
                </motion.div>
              </AnimatePresence>
              {submitError && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm font-medium text-red-700">{submitError}</p>}
            </div>

            {/* Actions stay at the bottom of the screen so Continue is always in reach */}
            <div className="sticky bottom-0 z-20 flex items-center justify-between gap-2 rounded-b-3xl border-t sm:gap-3 border-slate-200 bg-white px-5 py-3.5 sm:px-8">
              {step > 1 ? (
                <Button type="button" variant="secondary" size="lg" disabled={submitting} onClick={() => dispatch({ type: 'GO', step: step - 1 })} className="shrink-0 px-5 text-[15px] max-sm:w-12 max-sm:px-0" aria-label="Back">
                  <ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Back</span>
                </Button>
              ) : null}
              <a href={helpLink(booking, STEPS[step - 1].label)} target="_blank" rel="noopener noreferrer" aria-label="Need help? WhatsApp us"
                className="mr-auto flex h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 text-sm font-semibold text-[#172638] transition-colors hover:border-[#0f7a5a] hover:bg-emerald-50 md:border-transparent md:px-3">
                <MessageCircle className="h-5 w-5 text-[#0f7a5a]" strokeWidth={2} /><span className="hidden md:inline">Need help? WhatsApp us</span>
              </a>
              {review ? (
                <div className="flex min-w-0 flex-1 items-center justify-end gap-5">
                  <p className="hidden text-sm text-slate-600 lg:block">Mobile verification required · No payment now</p>
                  <Button type="button" variant="primary" size="lg" loading={submitting} onClick={handleBookingSubmit} className="h-12 min-w-0 flex-1 whitespace-normal px-2 text-sm leading-tight sm:flex-none sm:px-7 sm:text-[15px]">
                    <Send className="hidden h-4 w-4 shrink-0 sm:block" /> Submit Booking Request
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="primary" size="lg" disabled={!valid} onClick={next} className="group h-12 flex-1 px-8 text-[15px] sm:min-w-[180px] sm:flex-none">
                  Continue <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Button>
              )}
            </div>
            {review && <p className="px-5 pb-4 text-center text-sm text-slate-600 lg:hidden">Mobile verification required · No payment now</p>}
            </div>
            {!review && (
              <aside className="relative hidden rounded-br-3xl bg-[#172638] lg:block">
                <span className="absolute inset-y-4 left-0 border-l-2 border-dashed border-white/70" aria-hidden="true" />
                <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-white" aria-hidden="true" />
                <span className="absolute -bottom-3 -left-3 z-30 h-6 w-6 rounded-full bg-[#F4F6F9]" aria-hidden="true" />
                <div className="sticky top-20"><SidePass state={booking} /></div>
              </aside>
            )}
            </div>
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}
