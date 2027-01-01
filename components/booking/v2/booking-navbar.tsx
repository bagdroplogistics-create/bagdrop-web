'use client'

// Redesigned booking pages (?v2=1) get the see-through header; every other page keeps the live one.

import { useSearchParams } from 'next/navigation'
import { Navbar } from '@/components/layout/navbar'

export function BookingNavbar() {
  return <Navbar tone={useSearchParams().get('v2') === '1' ? 'photo' : 'brand'} />
}
