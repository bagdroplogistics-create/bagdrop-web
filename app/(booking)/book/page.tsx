import type { Metadata } from 'next'
import { BookingHero }   from '@/components/booking/booking-hero'
import { BookingEngine } from '@/components/booking/booking-engine'
import { LegacyBookingEngineV2 } from '@/components/booking/booking-engine-legacy-v2'
import { identityGateEnabled } from '@/lib/booking-session'

export const metadata: Metadata = {
  title: 'Book Luggage Delivery',
  description: 'Book premium door-to-door baggage delivery across India. Airport pickup, wedding logistics, student relocation and more.',
  robots: { index: false },
}

export default async function BookingPage({ searchParams }: { searchParams: Promise<{ classic?: string }> }) {
  const { classic } = await searchParams
  // The redesigned journey is the live form (owner approved, 2027-01). /book?classic=1 still opens the
  // previous one, and the separate identity-check flow keeps its own screens when that setting is on.
  const gate = await identityGateEnabled().catch(() => false)
  if (classic !== '1' && !gate) return <LegacyBookingEngineV2 />
  return (
    <>
      <BookingHero />
      <BookingEngine />
    </>
  )
}
