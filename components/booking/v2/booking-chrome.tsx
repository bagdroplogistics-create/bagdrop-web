'use client'

// Redesigned booking pages (?v2=1) get the see-through header and compact footer;
// every other page keeps the live ones.

import { useSearchParams } from 'next/navigation'
import { Navbar } from '@/components/layout/navbar'
import { Footer } from '@/components/layout/footer'
import { FooterMinimal } from '@/components/layout/footer-minimal'

const useV2 = () => useSearchParams().get('v2') === '1'

export function BookingNavbar() {
  return <Navbar tone={useV2() ? 'photo' : 'brand'} />
}
export function BookingFooter() {
  return useV2() ? <FooterMinimal /> : <Footer />
}
