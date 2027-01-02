// BAGDROP — Homepage. One journey, section by section: luggage tags, departure board, take-off,
// aircraft windows, boarding passes, baggage belt, reviews, information desk, open sky.

import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: { absolute: 'Bagdrop | Airport Baggage & Luggage Delivery Service in India' },
  description:
    'Bagdrop offers fast, secure, and affordable excess baggage delivery across India. Door-to-door luggage pickup, airport transfers, and nationwide baggage shipping.',
  alternates: {
    canonical: 'https://www.bagdrop.co',
  },
  keywords: [
    'excess baggage delivery service India',
    'luggage delivery service India',
    'airport to doorstep baggage delivery',
    'door to door luggage delivery India',
    'baggage delivery Mumbai',
    'baggage delivery Delhi',
    'baggage delivery Ahmedabad',
    'send excess baggage India',
    'bagdrop',
  ],
}

// Section components — to be built in Phase 4
import { HomeMotion }        from '@/components/sections/home-motion'
import { HeroSection }       from '@/components/sections/hero'
import { TrustBar }          from '@/components/sections/trust-bar'
import { HowItWorks }        from '@/components/sections/how-it-works'
import { ServicesGrid }      from '@/components/sections/services-grid'
import { WhyBagdrop }        from '@/components/sections/why-bagdrop'
import { Testimonials }      from '@/components/sections/testimonials'
import { GoogleReviews }     from '@/components/sections/google-reviews'
import { FaqSection }        from '@/components/sections/faq-section'
import { CtaBanner }         from '@/components/sections/cta-banner'

export default function HomePage() {
  return (
    <HomeMotion>
      <HeroSection />
      <TrustBar />
      <HowItWorks />
      <ServicesGrid />
      <WhyBagdrop />
      <Testimonials />
      <GoogleReviews />
      <FaqSection />
      <CtaBanner />
    </HomeMotion>
  )
}
