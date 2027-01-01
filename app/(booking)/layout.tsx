import { Suspense } from 'react'
import { Navbar } from '@/components/layout/navbar'
import { BookingFooter, BookingNavbar } from '@/components/booking/v2/booking-chrome'
import { Footer } from '@/components/layout/footer'

export default function BookingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <Suspense fallback={<Navbar />}><BookingNavbar /></Suspense>
      <main>{children}</main>
      <Suspense fallback={<Footer />}><BookingFooter /></Suspense>
    </>
  )
}
