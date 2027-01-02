'use client'

// The booking form and its success screen get the see-through header;
// the other booking pages get the solid navy one.

import { usePathname, useSearchParams } from 'next/navigation'
import { Navbar } from '@/components/layout/navbar'

function useV2(): boolean {
  const path = usePathname()
  const params = useSearchParams()
  if (path === '/book') return params.get('classic') !== '1'
  return path === '/book/confirmation' && params.get('v2') === '1'
}

export function BookingNavbar() {
  return <Navbar tone={useV2() ? 'photo' : 'solid'} />
}
