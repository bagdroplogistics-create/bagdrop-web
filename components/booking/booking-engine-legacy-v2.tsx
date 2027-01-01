'use client'

// BAGDROP — redesigned booking journey (preview via ?v2=1).
// Seven airline-style screens instead of the live form's four, collecting exactly the same fields
// with the same services, validation rules, pricing (calculatePrice), OTP endpoints and
// POST /api/bookings payload. The live step files are not imported or changed.

import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import Image from 'next/image'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Send } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { calculatePrice } from '@/lib/pricing'
import { INITIAL_BOOKING_STATE, isStep1Valid, isStep2Valid, isStep3Valid, isStep4Valid, minDeliveryDate } from '@/lib/booking-types'
import type { BookingState } from '@/lib/booking-types'
import { VerifyModal } from './v2/verify-modal'
import { ServiceStep, RouteStep } from './v2/service-route'
import { ScheduleStep, AddressStep } from './v2/schedule-address'
import { BagsStep } from './v2/bags-step'
import { DetailsStep } from './v2/details-step'
import { ReviewStep, SidePass } from './v2/boarding-pass'

const STEPS: { label: string; ok: (s: BookingState) => boolean }[] = [
  { label: 'Service',  ok: s => !!s.serviceId },
  { label: 'Route',    ok: isStep1Valid },
  { label: 'Schedule', ok: s => !!(s.date && s.timeSlotId) && (!s.deliveryDate || s.deliveryDate >= minDeliveryDate(s.date, s.fromCity, s.toCity)) },
  { label: 'Bags',     ok: isStep2Valid },
  { label: 'Address',  ok: isStep3Valid },
  { label: 'Details',  ok: isStep4Valid },
  { label: 'Review',   ok: () => true },
]
const LAST = STEPS.length

type Action = { type: 'PATCH'; payload: Partial<BookingState> } | { type: 'GO'; step: number; editing?: boolean }
interface EngineState { step: number; dir: number; editing: boolean; booking: BookingState }

function reducer(state: EngineState, a: Action): EngineState {
  if (a.type === 'PATCH') return { ...state, booking: { ...state.booking, ...a.payload } }
  const step = Math.min(LAST, Math.max(1, a.step))
  return { ...state, step, dir: step >= state.step ? 1 : -1, editing: a.editing ?? (step !== LAST && state.editing) }
}

// Forward slides in from the right, back slides in from the left.
const SLIDE = {
  enter:  (d: number) => ({ opacity: 0, x: 56 * d }),
  centre: { opacity: 1, x: 0 },
  exit:   (d: number) => ({ opacity: 0, x: -56 * d }),
}

export function LegacyBookingEngineV2() {
  const router = useRouter()
  const [{ step, dir, editing, booking }, dispatch] = useReducer(reducer, { step: 1, dir: 1, editing: false, booking: INITIAL_BOOKING_STATE })
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [showOtpModal, setShowOtpModal] = useState(false)
  const submitLock = useRef(false)

  const pricing = useMemo(() => calculatePrice(booking), [booking])
  const patch = (payload: Partial<BookingState>) => dispatch({ type: 'PATCH', payload })
  const valid = STEPS[step - 1].ok(booking)

  function next() {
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
    if (!STEPS.every(s => s.ok(booking)) || submitLock.current) return
    setSubmitError(null)
    setShowOtpModal(true)
  }
  async function handleOtpVerified() {
    if (submitLock.current) return
    submitLock.current = true
    setSubmitting(true)
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking, pricing }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Booking failed')
      sessionStorage.setItem('bagdrop_booking', JSON.stringify({ booking, trackingId: data.trackingId }))
      router.push('/book/confirmation?id=' + data.trackingId + '&v2=1')
    } catch (err) {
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
          <div className="relative mx-auto max-w-6xl px-4 pb-28 pt-8 sm:px-6 sm:pb-32 sm:pt-12">
            <h1 className="text-balance font-display text-4xl font-black leading-[1.05] text-white lg:text-[56px]">Travel Light. We Handle Your Bags.</h1>
            <p className="mt-4 max-w-xl text-base text-white/90 sm:text-lg">Door-to-airport, airport-to-door, or intercity — pick your service and book in under 2 minutes.</p>
          </div>
        </section>

        <div className={cn('relative z-10 mx-auto -mt-20 grid max-w-6xl items-start gap-6 px-4 pb-16 sm:px-6', !review && 'lg:grid-cols-[1fr_340px]')}>
          <div ref={card} tabIndex={-1} className="min-w-0 rounded-3xl bg-white shadow-[0_20px_50px_rgba(13,27,42,0.18)] !outline-none">
            {/* Seven-part progress bar. Finished parts can be tapped to go back. */}
            <nav aria-label="Booking progress" className="border-b border-slate-200 px-5 pb-4 pt-5 sm:px-10 sm:pt-7">
              <ol className="flex gap-1.5">
                {STEPS.map((s, i) => {
                  const n = i + 1
                  return (
                    <li key={s.label} className="flex-1" aria-current={n === step ? 'step' : undefined}>
                      <button type="button" disabled={n >= step || submitting} onClick={() => dispatch({ type: 'GO', step: n })} aria-label={`Step ${n}: ${s.label}`}
                        className="group block w-full rounded pb-1 pt-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                        <span className="block h-1.5 overflow-hidden rounded-full bg-slate-200">
                          <motion.span className="block h-full rounded-full bg-brand" initial={false} animate={{ width: n <= step ? '100%' : '0%' }} transition={{ duration: 0.4, ease: 'easeOut' }} />
                        </span>
                        <span className={cn('mt-2 hidden text-sm sm:block', n === step ? 'font-bold text-[#172638]' : n < step ? 'font-medium text-slate-600 group-hover:text-brand' : 'text-slate-500')}>{s.label}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
              <p className="mt-1 text-sm font-semibold text-[#172638] sm:hidden" aria-live="polite">Step {step} of {LAST}: {STEPS[step - 1].label}</p>
            </nav>

            <div className="overflow-x-clip px-5 py-7 sm:px-10 sm:py-9">
              <AnimatePresence mode="wait" initial={false} custom={dir}>
                <motion.div key={step} custom={dir} variants={SLIDE} initial="enter" animate="centre" exit="exit" transition={{ duration: 0.24, ease: 'easeOut' }}>
                  {step === 1 && <ServiceStep {...props} />}
                  {step === 2 && <RouteStep {...props} />}
                  {step === 3 && <ScheduleStep {...props} />}
                  {step === 4 && <BagsStep {...props} />}
                  {step === 5 && <AddressStep {...props} />}
                  {step === 6 && <DetailsStep {...props} />}
                  {step === 7 && <ReviewStep state={booking} onEdit={n => dispatch({ type: 'GO', step: n, editing: true })} />}
                </motion.div>
              </AnimatePresence>
              {submitError && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm font-medium text-red-700">{submitError}</p>}
            </div>

            {/* Actions stay at the bottom of the screen so Continue is always in reach */}
            <div className="sticky bottom-0 z-20 flex items-center justify-between gap-3 rounded-b-3xl border-t border-slate-200 bg-white px-5 py-4 sm:px-10">
              {step > 1 ? (
                <Button type="button" variant="secondary" size="lg" disabled={submitting} onClick={() => dispatch({ type: 'GO', step: step - 1 })} className="px-5 text-base" aria-label="Back">
                  <ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Back</span>
                </Button>
              ) : <span className="hidden sm:block" />}
              {review ? (
                <div className="flex min-w-0 flex-1 items-center justify-end gap-5">
                  <p className="hidden text-sm text-slate-600 md:block">Mobile verification required · No payment now</p>
                  <Button type="button" variant="primary" size="lg" loading={submitting} onClick={handleBookingSubmit} className="h-14 min-w-0 flex-1 px-3 text-[15px] sm:flex-none sm:px-8 sm:text-base">
                    <Send className="hidden h-4 w-4 shrink-0 sm:block" /> Submit Booking Request
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="primary" size="lg" disabled={!valid} onClick={next} className="group h-14 flex-1 px-8 text-base sm:min-w-[200px] sm:flex-none">
                  Continue <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Button>
              )}
            </div>
            {review && <p className="px-5 pb-4 text-center text-sm text-slate-600 md:hidden">Mobile verification required · No payment now</p>}
          </div>

          {!review && <aside className="sticky top-24 hidden lg:block"><SidePass state={booking} /></aside>}
        </div>
      </div>
    </MotionConfig>
  )
}
