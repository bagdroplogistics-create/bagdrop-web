import type { Metadata } from 'next'
import { Cormorant_Garamond } from 'next/font/google'

// Standalone layout for the Y2K Wedding Return-Bag facility — deliberately
// separate from app/y2k/layout.tsx (the onward-booking layout). Sharing a
// layout would couple the two pages' metadata/fonts together; this route
// must stay fully independent so it can never be affected by a change made
// for the (now closed) onward booking page.
const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-cormorant',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Y2K Wedding — Return Bag Service',
  description: 'Udaipur to Mumbai one-way return luggage service for Y2K wedding guests. Open to all guests — an earlier onward booking is not required.',
  robots: { index: false, follow: false },
}

export default function Y2KReturnLayout({ children }: { children: React.ReactNode }) {
  return <div className={cormorant.variable}>{children}</div>
}
