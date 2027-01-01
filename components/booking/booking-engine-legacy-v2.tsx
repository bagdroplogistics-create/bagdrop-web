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

      {/* New header: full-bleed photo background with the progress tracker on top */}
      <section className="relative overflow-hidden pt-[72px]">
        <div className="absolute inset-0" aria-hidden="true">
          <Image src="https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1920&q=85&auto=format&fit=crop"
            alt="" fill priority sizes="100vw" className="object-cover object-center" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0d1b2a]/70 via-[#0d1b2a]/60 to-[#0d1b2a]/85" />
        </div>
        <div className="relative z-10 mx-auto max-w-4xl px-4 pb-24 pt-10 text-center sm:px-6 sm:pt-14">
          <motion.div initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
            <span className="mb-3 inline-block rounded-full border border-brand/40 bg-brand/20 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-orange-300">Book a Delivery</span>
            <h1 className="font-display text-3xl font-black leading-tight text-white sm:text-5xl">
              Travel Light. <span className="text-brand">We Handle Your Bags.</span>
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-sm text-white/75 sm:text-base">Door-to-airport, airport-to-door, or intercity. Pick your service and book in under 2 minutes.</p>
          </motion.div>

          {/* Progress tracker */}
          <ol className="mx-auto mt-8 flex max-w-xl items-center" aria-label="Booking progress">
            {STEPS.map((s, i) => {
              const done = s.n < step, cur = s.n === step, Icon = s.icon
              return (
                <li key={s.n} className="flex flex-1 items-center last:flex-none" aria-current={cur ? 'step' : undefined}>
                  <div className="flex flex-col items-center gap-1.5">
                    <span className={cn('flex h-10 w-10 items-center justify-center rounded-full border text-sm font-bold backdrop-blur transition-colors',
                      done ? 'border-brand bg-brand text-white' : cur ? 'border-white bg-white text-[#172638] ring-4 ring-brand/40' : 'border-white/30 bg-white/10 text-white/70')}>
                      {done ? <Check className="h-4 w-4" strokeWidth={3} /> : <Icon className="h-4 w-4" />}
                    </span>
                    <span className={cn('text-xs font-medium', cur ? 'text-white' : 'text-white/60')}>{s.label}</span>
                  </div>
                  {i < STEPS.length - 1 && (
                    <span className="mx-2 mb-5 h-0.5 flex-1 overflow-hidden rounded bg-white/20">
                      <motion.span className="block h-full bg-brand" initial={false} animate={{ width: done ? '100%' : '0%' }} transition={{ duration: reduce ? 0 : 0.4 }} />
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      </section>

      <p className="sr-only" aria-live="polite">Step {step} of 4: {STEPS[step - 1].label}</p>

      {/* Form card overlapping the header */}
      <div className="relative z-10 mx-auto -mt-14 max-w-3xl px-4 pb-16 sm:px-6 lg:px-8">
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
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_12px_40px_rgba(13,27,42,0.15)] sm:p-8">
          <AnimatePresence mode="wait">
            {step === 1 && <StepRoute key="step-route" state={booking} onChange={patch} onNext={next} />}
            {step === 2 && <StepBags key="step-bags" state={booking} onChange={patch} onNext={next} onBack={back} />}
            {step === 3 && <StepSchedule key="step-schedule" state={booking} onChange={patch} onNext={next} onBack={back} showDeliveryTimeline />}
            {step === 4 && <StepReview key="step-review" state={booking} onChange={patch} onBack={back} onBook={handleBookingSubmit} />}
          </AnimatePresence>
        </div>
      </div>
    </>
  )
}
