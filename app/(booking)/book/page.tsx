import type { Metadata } from 'next'
import { BookingHero }   from '@/components/booking/booking-hero'
import { BookingEngine } from '@/components/booking/booking-engine'

export const metadata: Metadata = {
  title: 'Book Luggage Delivery',
  description: 'Book premium door-to-door baggage delivery across India. Airport pickup, wedding logistics, student relocation and more.',
  robots: { index: false },
}

export default async function BookingPage({ searchParams }: { searchParams: Promise<{ v2?: string }> }) {
  const { v2 } = await searchParams
  // ?v2=1 preview: the redesigned engine draws its own header, so the old hero is skipped.
  return (
    <>
      {v2 !== '1' && <BookingHero />}
      <BookingEngine />
    </>
  )
}
