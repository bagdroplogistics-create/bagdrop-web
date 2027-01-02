import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import {
  PlaneLanding, Home, Heart, GraduationCap, Briefcase, Package, ArrowRight, Luggage,
} from 'lucide-react'
import { SERVICE_TYPES } from '@/lib/constants'
import { PageHero } from '@/components/inner/page-hero'
import { Reveal } from '@/components/inner/reveal'
import { CtaBanner } from '@/components/sections/cta-banner'

export const metadata: Metadata = {
  title: 'Our Services — Door-to-Door Baggage Delivery Across India',
  description: 'Explore all Bagdrop services: airport delivery, door-to-door, destination weddings, corporate travel, student relocation, and excess baggage shipping.',
  alternates: {
    canonical: 'https://www.bagdrop.co/services',
  },
}

const ICONS: Record<string, typeof PlaneLanding> = {
  'plane-landing':   PlaneLanding,
  'package':         Package,
  'home':            Home,
  'heart':           Heart,
  'briefcase':       Briefcase,
  'graduation-cap':  GraduationCap,
}

const LONG_DESCRIPTIONS: Record<string, string> = {
  'airport-delivery':      'Land and walk out empty-handed. We collect your bags at arrivals and deliver them to your hotel or home — or pick up from your door before your flight.',
  'excess-baggage':        'Ship it for less than the airline charges. Most customers save 40–60% on excess baggage fees, door-to-door across India.',
  'door-to-door':          'Send luggage between any two addresses across Gujarat, Maharashtra, and Goa. No airport, no hassle.',
  'destination-weddings':  'White-glove handling for lehengas, sherwanis, and gifts. We arrive early so your big day starts perfectly.',
  'corporate-travel':      'Volume rates, GST invoicing, and a dedicated account manager. Business-class logistics for your whole team.',
  'student-relocation':    'Moving abroad or to a new city for college? Skip the excess fee — we ship everything you own, affordably.',
}

const PHOTOS: Record<string, [src: string, position: string]> = {
  'airport-delivery':     ['/images/web-slider.jpg', '70% center'],
  'excess-baggage':       ['/images/excess-bags.jpg', 'center'],
  'door-to-door':         ['/images/door-delivery.jpg', 'center'],
  'destination-weddings': ['/images/wedding-slide.jpg', 'center'],
  'corporate-travel':     ['/images/corporate-airport.jpg', 'center'],
  'student-relocation':   ['/images/student-slide.jpg', 'center'],
}

export default function ServicesIndexPage() {
  return (
    <div className="bg-white">
      <PageHero title={['Every journey.', 'Every bag. Handled.']} lead="Six ways to travel without the weight — pick the one that fits your trip." image="/images/mumbai-airport-night-tarmac.jpg" tag={{ label: 'Our Services', Icon: Luggage }} crumb="Services" />

      {/* Each service through its own aircraft window, left and right of the aisle */}
      <ul className="section-container space-y-14 py-16 sm:space-y-20 lg:space-y-0 lg:py-24" role="list">
        {SERVICE_TYPES.map((service, i) => {
          const Icon = ICONS[service.icon] ?? Luggage
          const [src, pos] = PHOTOS[service.id]
          const flip = i % 2 === 1
          return (
            <li key={service.id}>
              <Link href={service.href} className="group grid items-center gap-7 rounded-3xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-brand lg:grid-cols-2 lg:gap-20 lg:py-10">
                <Reveal from={flip ? 'right' : 'left'} className={flip ? 'lg:order-2' : ''}>
                  <span className="relative block h-[240px] overflow-hidden rounded-[120px] border-[10px] border-[#E3E9F0] shadow-[0_20px_44px_rgba(13,27,42,0.16)] sm:h-[340px] sm:rounded-[170px] sm:border-[14px]">
                    <Image src={src} alt="" fill sizes="(max-width: 1024px) 100vw, 600px" className="object-cover transition-transform duration-700 group-hover:scale-105" style={{ objectPosition: pos }} />
                  </span>
                </Reveal>
                <div>
                  <h2 className="flex items-center gap-3 font-display text-[28px] font-bold leading-[1.1] tracking-[-0.025em] text-[#172638] sm:gap-4 sm:text-4xl lg:text-[40px]"><Icon className="h-8 w-8 shrink-0 text-[#C74C00] sm:h-10 sm:w-10" strokeWidth={1.75} />{service.label}</h2>
                  <p className="mt-4 max-w-[52ch] text-base leading-relaxed text-[#40526A] sm:text-lg">{LONG_DESCRIPTIONS[service.id] ?? service.description}</p>
                  <span className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-[#172638] px-6 text-base lg:text-[17px] font-semibold text-white transition-colors group-hover:bg-brand group-hover:text-[#172638]">Learn more<ArrowRight className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1" /></span>
                </div>
              </Link>
            </li>
          )
        })}
      </ul>

      <CtaBanner title="Not sure which service fits?" body="Tell us your route and we'll recommend the right one." behind="#ffffff" note="" main={{ label: 'Book Now', href: '/book' }} second={{ label: 'WhatsApp Us', href: 'https://wa.me/916357115711' }} />
    </div>
  )
}
