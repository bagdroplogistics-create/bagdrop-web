'use client'

// The booking form and its success screen get the see-through header and compact footer;
// every other page keeps the standard ones.

import { usePathname, useSearchParams } from 'next/navigation'
import { Navbar } from '@/components/layout/navbar'
import { Footer } from '@/components/layout/footer'
import { FooterMinimal } from '@/components/layout/footer-minimal'

function useV2(): boolean {
  const path = usePathname()
  const params = useSearchParams()
  if (path === '/book') return params.get('classic') !== '1'
  return path === '/book/confirmation' && params.get('v2') === '1'
}

export function BookingNavbar() {
  return <Navbar tone={useV2() ? 'photo' : 'brand'} />
}
export function BookingFooter() {
  return useV2() ? <FooterMinimal /> : <Footer />
}
