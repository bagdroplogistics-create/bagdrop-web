'use client'

// BAGDROP — PM audit fix (2026-09-28), Issue #5: /track was a static
// "coming soon" placeholder even though app/api/track/route.ts already
// exposes a working, PII-stripped lookup (tracking_id, status, first name,
// route, dates, bag count, status_history) reading straight from the same
// bookings table Ops already updates. This client component wires that
// existing API up to a real self-serve lookup UI, closing the gap between
// the "Digital Baggage Infrastructure — always in the loop" brand promise
// and what a visitor to this exact page actually saw.
//
// Deliberately NOT touching app/api/track/route.ts's contract (id-only,
// no phone param) — the mobile app already calls it exactly this way
// (mobile-app/src/lib/api.ts's trackBooking()), so changing the contract
// would risk breaking a shipped app. Same-origin lookup by tracking ID
// alone, with the response already stripped to first-name-only, matches
// the risk level of a airline/courier "track by AWB number" flow.

import * as React from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowRight, Check, Loader2, Luggage, MessageCircle, Plane, Search } from 'lucide-react'
import { H2, PageHero } from '@/components/inner/page-hero'

interface TrackedBooking {
  trackingId: string
  status: string
  customerName: string
  serviceLabel: string
  fromCity: string
  toCity: string
  pickupDate: string | null
  timeSlot: string | null
  totalBags: number
  statusHistory: { status?: string; to?: string; timestamp?: string; note?: string }[] | null
  createdAt: string
  updatedAt: string
}

// Customer-facing labels only — deliberately a smaller, friendlier vocabulary
// than the internal admin/ops status list (lib/booking-status.ts's
// STATUS_ORDER), since a customer doesn't need to see internal steps like
// "Invoice Generated" or "Indemnity Bond Signed".
const CUSTOMER_STEPS: { key: string; label: string }[] = [
  { key: 'confirmed',        label: 'Booking Confirmed' },
  { key: 'pickup_scheduled', label: 'Pickup Scheduled' },
  { key: 'picked_up',        label: 'Bags Picked Up' },
  { key: 'in_transit',       label: 'In Transit' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered',        label: 'Delivered' },
]

const STATUS_DISPLAY: Record<string, string> = {
  inquiry:               'Inquiry Received',
  quote_created:         'Quote Being Prepared',
  quote_sent:            'Quote Sent',
  accepted:               'Quote Accepted',
  payment_pending:       'Payment Pending',
  payment_received:      'Payment Received',
  payment_approved:      'Payment Confirmed',
  confirmed:             'Booking Confirmed',
  indemnity_bond_sent:   'Booking Confirmed',
  indemnity_bond_signed: 'Booking Confirmed',
  invoice_generated:     'Booking Confirmed',
  invoice_sent:          'Booking Confirmed',
  pickup_scheduled:      'Pickup Scheduled',
  picked_up:             'Bags Picked Up',
  in_transit:            'In Transit',
  out_for_delivery:      'Out for Delivery',
  driver_details_shared: 'Out for Delivery',
  delivered:             'Delivered',
  trip_created:          'Delivered',
  completed:             'Delivered',
}

function currentStepIndex(status: string): number {
  // Map any raw status onto the nearest customer-facing milestone so the
  // progress bar always has something sensible to highlight, even for the
  // internal-only statuses (indemnity/invoice steps) that sit between
  // "Confirmed" and "Pickup Scheduled" in the real fulfillment pipeline.
  const displayLabel = STATUS_DISPLAY[status] ?? status
  const idx = CUSTOMER_STEPS.findIndex(s => s.label === displayLabel)
  return idx === -1 ? 0 : idx
}

function fmtDate(d: string | null): string {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  } catch { return d }
}

export default function TrackClient() {
  const [id, setId]             = React.useState('')
  const [loading, setLoading]   = React.useState(false)
  const [error, setError]       = React.useState('')
  const [result, setResult]     = React.useState<TrackedBooking | null>(null)
  const [searched, setSearched] = React.useState(false)

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = id.trim()
    if (!trimmed) return
    setLoading(true)
    setError('')
    setResult(null)
    setSearched(true)
    try {
      const res = await fetch(`/api/track?id=${encodeURIComponent(trimmed)}`)
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setResult(data as TrackedBooking)
      } else {
        setError(data?.error || 'Tracking ID not found. Please check and try again.')
      }
    } catch {
      setError('Network error — please try again or WhatsApp us.')
    } finally {
      setLoading(false)
    }
  }

  const step = result ? currentStepIndex(result.status) : 0

  return (
    <div className="bg-[#F3F5F9]">
      <PageHero title={['Track your bags']} lead="Enter your Booking ID to see live status — pickup, transit, and delivery." image="/images/mumbai-airport-night-tarmac.jpg" tag={{ label: 'Bag Tracking', Icon: Luggage }} crumb="Track" overlap />

      <div className="section-container relative -mt-16 pb-16 sm:-mt-24 lg:pb-24">
        <div className="mx-auto max-w-[880px]">
          <form onSubmit={handleSearch} className="rounded-2xl bg-white p-5 shadow-[0_24px_60px_rgba(13,27,42,0.18)] sm:p-8">
            <label htmlFor="track-id" className="block text-base lg:text-[17px] font-semibold text-[#172638]">Booking ID</label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <input
                id="track-id"
                type="text"
                value={id}
                onChange={e => setId(e.target.value)}
                placeholder="e.g. BDA-2026-0123"
                autoCapitalize="characters" autoComplete="off" spellCheck={false}
                className="h-14 min-w-0 flex-1 rounded-xl border border-[#BFCAD6] bg-white px-4 font-display text-lg font-semibold text-[#172638] placeholder:font-normal placeholder:text-[#6B7B8F] focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
              />
              <button
                type="submit"
                disabled={loading || !id.trim()}
                className="flex h-14 items-center justify-center gap-2 rounded-xl bg-brand px-8 text-lg font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
                Track
              </button>
            </div>
          </form>

          <div aria-live="polite">
            {/* Result */}
            {result && (
              <div className="mt-6 overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_rgba(13,27,42,0.08)]">
                <div className="bg-[#172638] px-5 py-6 text-white sm:px-8">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-base lg:text-[17px] text-white/90">{result.trackingId}</p>
                    <span className="rounded-full bg-brand px-4 py-1.5 text-[15px] lg:text-base font-bold text-[#172638]">{STATUS_DISPLAY[result.status] ?? result.status.replace(/_/g, ' ')}</span>
                  </div>
                  <p className="mt-4 flex items-center gap-3 font-display text-[22px] font-bold leading-tight sm:gap-5 sm:text-4xl lg:text-[32px]">{result.fromCity}<span className="sr-only"> to </span><Plane className="h-6 w-6 shrink-0 rotate-45 fill-brand text-brand sm:h-8 sm:w-8" strokeWidth={1} aria-hidden="true" />{result.toCity}</p>
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-5 px-5 py-6 sm:grid-cols-4 sm:px-8">
                  {[['Customer', result.customerName], ['Service', result.serviceLabel], ['Bags', result.totalBags], ['Pickup Date', fmtDate(result.pickupDate)]].map(([k, v]) => (
                    <div key={k}><dt className="text-[15px] lg:text-base text-[#40526A]">{k}</dt><dd className="mt-0.5 text-base lg:text-[17px] font-semibold text-[#172638]">{v}</dd></div>
                  ))}
                </dl>

                {/* Progress: down the page on a phone, across on a computer */}
                <ol className="border-t-2 border-dashed border-[#BFCAD6] px-5 py-7 sm:flex sm:px-8 sm:py-9" role="list">
                  {CUSTOMER_STEPS.map((s, i) => {
                    const active = i <= step
                    return (
                      <li key={s.key} aria-current={i === step ? 'step' : undefined} className="relative flex items-center gap-4 pb-6 last:pb-0 sm:flex-1 sm:flex-col sm:gap-2.5 sm:pb-0 sm:text-center">
                        {i > 0 && <span className={`absolute bottom-[calc(100%-4px)] left-[17px] h-[26px] w-0.5 sm:bottom-auto sm:left-[calc(-50%+18px)] sm:top-[17px] sm:h-0.5 sm:w-[calc(100%-36px)] ${active ? 'bg-brand' : 'bg-[#D5DDE6]'}`} aria-hidden="true" />}
                        <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[15px] lg:text-base font-bold ${active ? 'bg-brand text-[#172638]' : 'bg-[#E3E9F0] text-[#40526A]'}`}>{active ? <Check className="h-5 w-5" strokeWidth={3} /> : i + 1}</span>
                        <span className={`text-base leading-tight sm:px-1 sm:text-[15px] ${active ? 'font-semibold text-[#172638]' : 'text-[#40526A]'}`}>{s.label}</span>
                      </li>
                    )
                  })}
                </ol>

                <p className="border-t border-[#D5DDE6] px-5 py-5 text-base lg:text-[17px] text-[#40526A] sm:px-8">
                  Questions about this delivery?{' '}
                  <a href="https://wa.me/916357115711" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#B34400] underline underline-offset-4">WhatsApp us</a>
                </p>
              </div>
            )}

            {searched && !result && !loading && error && (
              <div className="mt-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5">
                <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
                <div>
                  <p className="text-base lg:text-[17px] font-semibold text-red-800">{error}</p>
                  <p className="mt-1 text-[15px] lg:text-base leading-relaxed text-red-700">Double-check your Booking ID (e.g. BDA-2026-0123), or WhatsApp us and we&apos;ll look it up for you.</p>
                </div>
              </div>
            )}
          </div>

          {/* Still true with or without the lookup above */}
          <section className="mt-16 grid gap-6 lg:mt-24 lg:grid-cols-2 lg:gap-16" aria-labelledby="loop">
            <h2 id="loop" className={H2}>We keep you in the loop</h2>
            <div>
              <p className="text-base leading-relaxed text-[#40526A] sm:text-lg">Alongside this page, you also get WhatsApp and email updates at every stage — pickup confirmed, in transit, and delivered.</p>
              <div className="mt-6 flex flex-col gap-3 whitespace-nowrap sm:flex-row sm:flex-wrap">
                <a href="https://wa.me/916357115711" target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#172638] px-5 text-base lg:text-[17px] font-semibold text-white hover:bg-[#24384F]"><MessageCircle className="h-5 w-5" />WhatsApp for updates</a>
                <Link href="/book" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#8A9BAF] bg-white px-5 text-base lg:text-[17px] font-semibold text-[#172638] hover:border-[#172638]">Book a delivery<ArrowRight className="h-5 w-5" /></Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
