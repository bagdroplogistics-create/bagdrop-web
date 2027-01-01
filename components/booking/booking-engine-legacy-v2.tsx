'use client'

// BAGDROP — redesigned booking WORKFLOW shell (preview via ?v2=1).
// This wraps the LIVE booking form unchanged: the same four steps (Route, Bags, Schedule, Review),
// the same step components and fields, the same validation, the same pricing (calculatePrice),
// the same OTP modal and the same POST /api/bookings payload. Only the header, progress bar,
// page frame and motion are new. Nothing here adds, removes or renames a booking field or service.

import { useReducer, useMemo, useState } from 'react'
import Image from 'next/image'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { Check, Luggage, Route as RouteIcon, CalendarDays, ClipboardCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { StepRoute }        from './step-route'
import { StepBags }         from './step-bags'
import { StepSchedule }     from './step-schedule'
import { StepReview }       from './step-review'
import { BookingOtpModal }  from './booking-otp-modal'
import { INITIAL_BOOKING_STATE } from '@/lib/booking-types'
import { BOOKING_LOCATIONS, SERVICE_TYPES } from '@/lib/constants'
import { calculatePrice } from '@/lib/pricing'
import type { BookingState } from '@/lib/booking-types'

type Action =
  | { type: 'PATCH'; payload: Partial<BookingState> }
  | { type: 'NEXT_STEP' }
  | { type: 'PREV_STEP' }

interface EngineState { step: number; booking: BookingState }
const INITIAL: EngineState = { step: 1, booking: INITIAL_BOOKING_STATE }

function reducer(state: EngineState, action: Action): EngineState {
  switch (action.type) {
    case 'PATCH':     return { ...state, booking: { ...state.booking, ...action.payload } }
    case 'NEXT_STEP': return { ...state, step: Math.min(state.step + 1, 4) }
    case 'PREV_STEP': return { ...state, step: Math.max(state.step - 1, 1) }
    default:          return state
  }
}

const STEPS = [
  { n: 1, label: 'Route',    icon: RouteIcon },
  { n: 2, label: 'Bags',     icon: Luggage },
  { n: 3, label: 'Schedule', icon: CalendarDays },
  { n: 4, label: 'Review',   icon: ClipboardCheck },
]

/** One-line recap of what the customer already chose (read from the same state, nothing new). */
function recap(n: number, b: BookingState): string | null {
  const city = (id: string | null) => BOOKING_LOCATIONS.find(c => c.id === id)?.label ?? id ?? ''
  if (n === 1) {
    const svc = SERVICE_TYPES.find(x => x.id === b.serviceId)?.label
    const r = b.fromCity && b.toCity ? `${city(b.fromCity)} → ${city(b.toCity)}` : ''
    return [svc, r].filter(Boolean).join(' · ') || null
  }
  if (n === 2) {
    const q = b.bags.reduce((a, x) => a + x.quantity, 0)
    return q ? `${q} bag${q !== 1 ? 's' : ''}` : null
  }
  if (n === 3) return [b.date, b.timeSlotId].filter(Boolean).join(' · ') || null
  return null
}

export function LegacyBookingEngineV2() {
  const router = useRouter()
  const reduce = useReducedMotion()
  const [{ step, booking }, dispatch] = useReducer(reducer, INITIAL)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [showOtpModal, setShowOtpModal] = useState(false)

  const pricing = useMemo(() => calculatePrice(booking), [booking])
  const patch = (payload: Partial<BookingState>) => dispatch({ type: 'PATCH', payload })
  const next = () => { dispatch({ type: 'NEXT_STEP' }); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }) }
  const back = () => { dispatch({ type: 'PREV_STEP' }); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }) }

  // Identical to the live form: Confirm opens the OTP modal, submit happens only after OTP verifies.
  function handleBookingSubmit() { setSubmitError(null); setShowOtpModal(true) }
  async function handleOtpVerified() {
    setShowOtpModal(false)
    setSubmitting(true)
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking, pricing }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Booking failed')
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('bagdrop_booking', JSON.stringify({ booking, trackingId: data.trackingId }))
      }
      router.push('/book/confirmation?id=' + data.trackingId)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Booking failed. Please try again.')
      setSubmitting(false)
    }
  }

  return (
    <>
      <AnimatePresence>
        {showOtpModal && (
          <BookingOtpModal phone={booking.phone} countryIso2={booking.countryIso2}
            onVerified={handleOtpVerified} onClose={() => setShowOtpModal(false)} />
        )}
      </AnimatePresence>

      {/* Header: photo background, title only. The progress tracker lives in the side panel below. */}
      <section className="relative overflow-hidden pt-[72px]">
        <div className="absolute inset-0" aria-hidden="true">
          <Image src="https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1920&q=85&auto=format&fit=crop"
            alt="" fill priority sizes="100vw" className="object-cover object-center" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0d1b2a]/70 via-[#0d1b2a]/60 to-[#0d1b2a]/85" />
        </div>
        <div className="relative z-10 mx-auto max-w-5xl px-4 pb-28 pt-8 sm:px-6 sm:pt-12">
          <motion.div initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
            <span className="mb-3 inline-block rounded-full border border-brand/40 bg-brand/20 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-orange-300">Book a Delivery</span>
            <h1 className="font-display text-3xl font-black leading-tight text-white sm:text-5xl">
              Travel Light. <span className="text-brand">We Handle Your Bags.</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm text-white/75 sm:text-base">Door-to-airport, airport-to-door, or intercity. Pick your service and book in under 2 minutes.</p>
          </motion.div>
        </div>
      </section>

      <p className="sr-only" aria-live="polite">Step {step} of 4: {STEPS[step - 1].label}</p>

      <div className="relative z-10 mx-auto -mt-20 max-w-5xl px-4 pb-16 sm:px-6">
        {(submitError || submitting) && (
          <div className="mb-4">
            {submitting && (
              <div className="flex items-center gap-3 rounded-xl border border-brand/20 bg-brand-light p-4 text-sm text-brand" role="status">
                <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-brand border-t-transparent" />
                Submitting your booking…
              </div>
            )}
            {submitError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{submitError}</div>}
          </div>
        )}

        <div className="grid overflow-hidden rounded-3xl bg-white shadow-[0_20px_60px_rgba(13,27,42,0.25)] lg:grid-cols-[280px_1fr]">
          {/* Side panel: vertical progress with a recap of each finished step */}
          <aside className="relative bg-gradient-to-b from-[#172638] to-[#263B50] p-5 text-white lg:p-7">
            <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-brand/20" aria-hidden="true" />
            {/* Phone: compact bar */}
            <div className="relative lg:hidden">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                <motion.div className="h-full bg-brand" initial={false} animate={{ width: `${(step / 4) * 100}%` }} transition={{ duration: reduce ? 0 : 0.4 }} />
              </div>
              <p className="mt-2 text-sm font-semibold">Step {step} of 4 · {STEPS[step - 1].label}</p>
            </div>
            {/* Desktop: vertical tracker */}
            <ol className="relative hidden lg:block" aria-label="Booking progress">
              {STEPS.map((s, i) => {
                const done = s.n < step, cur = s.n === step, Icon = s.icon
                const note = done ? recap(s.n, booking) : null
                return (
                  <li key={s.n} className="relative flex gap-4 pb-8 last:pb-0" aria-current={cur ? 'step' : undefined}>
                    {i < STEPS.length - 1 && (
                      <span className="absolute left-[19px] top-10 h-[calc(100%-2.5rem)] w-0.5 overflow-hidden rounded bg-white/15">
                        <motion.span className="block w-full bg-brand" initial={false} animate={{ height: done ? '100%' : '0%' }} transition={{ duration: reduce ? 0 : 0.4 }} />
                      </span>
                    )}
                    <span className={cn('relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors',
                      done ? 'border-brand bg-brand' : cur ? 'border-white bg-white text-[#172638] ring-4 ring-brand/40' : 'border-white/25 bg-white/10 text-white/60')}>
                      {done ? <Check className="h-4 w-4" strokeWidth={3} /> : <Icon className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 pt-1.5">
                      <span className={cn('block text-sm font-semibold', cur ? 'text-white' : done ? 'text-white/90' : 'text-white/50')}>{s.label}</span>
                      {note && <span className="mt-0.5 block text-xs leading-snug text-white/65">{note}</span>}
                    </span>
                  </li>
                )
              })}
            </ol>
          </aside>

          {/* Form area: the live step components, unchanged */}
          <div className="p-5 sm:p-8 lg:p-10">
            <AnimatePresence mode="wait">
              {step === 1 && <StepRoute key="step-route" state={booking} onChange={patch} onNext={next} />}
              {step === 2 && <StepBags key="step-bags" state={booking} onChange={patch} onNext={next} onBack={back} />}
              {step === 3 && <StepSchedule key="step-schedule" state={booking} onChange={patch} onNext={next} onBack={back} showDeliveryTimeline />}
              {step === 4 && <StepReview key="step-review" state={booking} onChange={patch} onBack={back} onBook={handleBookingSubmit} />}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </>
  )
}
