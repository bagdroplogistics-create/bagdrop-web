'use client'

// Success screen for the redesigned journey. Same message, steps and links as the live confirmation page.

import Link from 'next/link'
import { motion, MotionConfig } from 'framer-motion'
import { ArrowRight, MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BookingState } from '@/lib/booking-types'
import { RouteLine, cityLabel, longDate } from './shared'
import { Tick } from './verify-modal'

const NEXT = [
  ['Request Review', 'our team will review your baggage delivery request and the details you submitted.'],
  ['Availability & Quote', 'we’ll check the requested service and route and provide the applicable quotation.'],
  ['Customer Approval', 'you can review the quotation and let us know if you’d like to proceed.'],
  ['Booking Confirmation', 'your booking is only confirmed once you approve the quotation and complete the required confirmation/payment process.'],
]
const rise = (delay: number) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.35, ease: 'easeOut' as const } })

export function SuccessScreen({ trackingId, booking }: { trackingId: string; booking: BookingState | null }) {
  const bags = booking?.bags?.reduce((n, b) => n + b.quantity, 0) ?? 0
  const email = booking?.email?.trim()
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F4F6F9] pb-20">
        <div className="bg-[#172638] px-4 pb-32 pt-[112px] text-center sm:pt-32">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 280, damping: 20 }} className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Tick className="h-8 w-8" />
          </motion.div>
          <h1 className="mt-5 text-balance font-display text-2xl font-bold text-white sm:text-4xl">Booking Request Received</h1>
        </div>

        <div className="section-container -mt-20 grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
         <div className="min-w-0 space-y-6">
          <motion.section {...rise(0.1)} aria-label="Booking request" className="relative rounded-3xl bg-white shadow-[0_20px_50px_rgba(13,27,42,0.18)]">
            {trackingId && (
              <div className="p-6 text-center sm:p-8">
                <p className="text-sm text-slate-600">Request ID</p>
                <p className="mt-1 font-mono text-xl font-bold tracking-wider text-brand-dark sm:text-3xl">{trackingId}</p>
              </div>
            )}
            {booking && (
              <div className="relative rounded-b-3xl bg-[#172638] p-6 text-white sm:px-8">
                <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-[#F4F6F9]" aria-hidden="true" />
                <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-[#F4F6F9]" aria-hidden="true" />
                <div className="grid gap-1 sm:grid-cols-2 sm:gap-4">
                  <p className="break-words font-display text-lg font-bold sm:text-xl">{cityLabel(booking.fromCity)}</p>
                  <p className="break-words text-right font-display text-lg font-bold sm:text-xl">{cityLabel(booking.toCity)}</p>
                </div>
                <div className="my-2"><RouteLine /></div>
                <div className="flex justify-between gap-4 text-sm font-semibold text-white/90">
                  <p>{longDate(booking.date)}</p>
                  <p>{bags} bag{bags !== 1 ? 's' : ''}</p>
                </div>
              </div>
            )}
          </motion.section>

          <motion.div {...rise(0.2)} className="space-y-3 text-[15px] leading-relaxed text-slate-700">
            <p>
              Our team has received your booking request and will review the details shortly. We&apos;ll be in touch regarding availability, pricing, and next steps.
              {email && <> A request acknowledgement has been sent to <strong className="break-words text-[#172638]">{email}</strong>.</>}
            </p>
            <p className="font-semibold text-[#172638]">Please note: submitting this form does not confirm your booking. Your booking is confirmed only after you approve the quotation and complete the required confirmation/payment process.</p>
          </motion.div>

         </div>
         <div className="min-w-0 space-y-6">
          <motion.section {...rise(0.3)} className="rounded-3xl bg-white p-6 shadow-[0_20px_50px_rgba(13,27,42,0.18)] sm:p-8">
            <h2 className="font-display text-lg font-bold text-[#172638]">What happens next?</h2>
            <ol className="mt-5">
              {NEXT.map(([t, d], i) => (
                <li key={t} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < NEXT.length - 1 && <span className="absolute bottom-0 left-[15px] top-8 border-l-2 border-dashed border-slate-300" aria-hidden="true" />}
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#172638] text-sm font-bold text-white">{i + 1}</span>
                  <p className="pt-1 text-[15px] leading-relaxed text-slate-700"><strong className="text-[#172638]">{t}</strong> — {d}</p>
                </li>
              ))}
            </ol>
          </motion.section>

          <motion.div {...rise(0.4)} className="grid gap-3 sm:grid-cols-2">
            <Button size="lg" asChild className="h-12 px-4 text-[15px]">
              <a href={`https://wa.me/916357115711?text=${encodeURIComponent(`Hi! My Bagdrop request ID is ${trackingId}. I'd like to follow up on my booking request.`)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-5 w-5" /> WhatsApp Us</a>
            </Button>
            <Button size="lg" variant="secondary" asChild className="h-12 bg-white px-4 text-[15px]">
              <Link href="/my-booking">View my booking &amp; documents <ArrowRight className="h-4 w-4 shrink-0" /></Link>
            </Button>
            <Link href="/" className="flex h-11 items-center justify-center text-sm font-semibold text-slate-700 underline underline-offset-4 hover:text-brand-dark sm:col-span-2">Back to Home</Link>
          </motion.div>
         </div>
        </div>
      </div>
    </MotionConfig>
  )
}
