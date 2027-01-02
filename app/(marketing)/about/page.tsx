import type { Metadata } from 'next'
import Image from 'next/image'
import { Plane, Shield, Zap, Heart } from 'lucide-react'
import { H2, PageHero } from '@/components/inner/page-hero'
import { Reveal } from '@/components/inner/reveal'
import { BagsDelivered } from '@/components/inner/bags-delivered'
import { TrustBar } from '@/components/sections/trust-bar'
import { CtaBanner } from '@/components/sections/cta-banner'

export const metadata: Metadata = {
  alternates: { canonical: 'https://www.bagdrop.co/about' },
  title: 'About Bagdrop — India\'s Premium Baggage Infrastructure',
  description: 'We\'re building India\'s digital baggage infrastructure layer — so travelers can move freely without carrying their bags.',
}

const VALUES = [
  { icon: Plane,  title: 'Aviation-first',  desc: 'We think like an airport, not a courier. Every process is designed around the traveller\'s journey.' },
  { icon: Shield, title: 'Trust above all', desc: 'Your bags are insured, tracked, and treated with the same care you expect from a premium airline.' },
  { icon: Zap,    title: '2–5 Working Day Delivery', desc: 'Delivery to all locations takes a minimum of 2–5 working days, counted from the date we receive your bags. Book early and plan around it.' },
  { icon: Heart,  title: 'Built for India', desc: 'From NRI families landing at BOM to students shipping to Pune — we\'re solving a uniquely Indian problem.' },
]

const MILESTONES = [
  { year: '2025', event: 'Bagdrop Founded' },
  { year: '2025', event: 'Pick up Services Launched from Mumbai T2' },
  { year: '2025', event: 'Expanded Operations — Mumbai · Delhi · Goa · Gujarat · Rajasthan · Hyderabad · Bangalore' },
  { year: '2025–2026', event: '12,000+ Bags Delivered' },
  { year: '2026', event: 'National Rollout Across 15 Cities' },
]

const NUMBERS = [
  { label: 'Bags Delivered', value: '12,000+' },
  { label: 'Cities Covered', value: '50+' },
  { label: 'Pickup Notice',   value: '24 hrs' },
  { label: 'Customer Rating', value: '4.9 / 5' },
]

export default function AboutPage() {
  return (
    <div className="bg-white">
      <PageHero
        title={["We're building India's", 'digital baggage layer.']}
        lead={<>
          <p>Bagdrop was founded on one simple observation: the most stressful part of travel isn&apos;t the flight. It&apos;s the 30 kg of luggage you&apos;re dragging through a crowded terminal.</p>
          <p className="mt-3">We&apos;re building the infrastructure that makes that problem disappear — for airports, hotels, wedding planners, universities, and the millions of travelers who deserve to move freely.</p>
        </>}
        image="/images/mumbai-airport-night-tarmac.jpg" tag={{ label: 'Our Story', Icon: Plane }} crumb="About" overlap
      />
      <TrustBar metrics={NUMBERS} />

      {/* Mission */}
      <section className="bg-[#F3F5F9] pb-20 lg:pb-28" aria-labelledby="mission">
        <div className="section-container grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-20">
          <h2 id="mission" className="font-display text-[44px] font-extrabold leading-[1] tracking-[-0.04em] text-[#172638] sm:text-6xl lg:text-[64px]">Travel light.<br />Every time.</h2>
          <div className="space-y-5 text-base leading-relaxed text-[#33455C] sm:text-lg lg:text-[19px] sm:leading-relaxed">
            <p>Our mission is to eliminate luggage as a barrier to travel. Whether you&apos;re a first-time flyer, an NRI returning home, a bride shipping her trousseau, or a student moving abroad — Bagdrop exists to make your journey lighter.</p>
            <p>We&apos;re not a courier company. We&apos;re aviation infrastructure — the invisible layer that connects your home to the airport, and the airport to the world.</p>
          </div>
        </div>
      </section>

      {/* Values: four tags on one rail */}
      <section className="bg-[#172638] pb-20 pt-16 lg:pb-28 lg:pt-24" aria-labelledby="values">
        <div className="section-container">
          <h2 id="values" className={`${H2} !text-white`}>What we stand for</h2>
          <ul className="mt-10 grid gap-x-5 gap-y-8 border-t-4 border-white/30 sm:grid-cols-2 lg:grid-cols-4" role="list">
            {VALUES.map((v, i) => (
              <Reveal as="li" key={v.title} from="flip" order={i} className="flex flex-col">
                <span className="mx-auto h-8 w-[3px] bg-white/40 lg:h-12" aria-hidden="true" />
                <div className="relative flex-1 rounded-b-2xl rounded-t-[44px] bg-white px-6 pb-7 pt-14">
                  <i className="absolute left-1/2 top-4 h-5 w-5 -translate-x-1/2 rounded-full bg-[#172638] ring-4 ring-[#E3E9F0]" aria-hidden="true" />
                  <v.icon className="h-9 w-9 text-[#C74C00]" strokeWidth={1.75} />
                  <h3 className="mt-4 font-display text-xl font-bold leading-snug text-[#172638]">{v.title}</h3>
                  <p className="mt-2 text-base lg:text-[17px] leading-relaxed text-[#40526A]">{v.desc}</p>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {/* Journey so far, as a route with stops */}
      <section className="section-container grid items-center gap-12 py-16 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-20 lg:py-28" aria-labelledby="journey">
        <div>
          <h2 id="journey" className={H2}>How we got here</h2>
          <ol className="mt-10" role="list">
            {MILESTONES.map((m, i) => {
              const last = i === MILESTONES.length - 1
              return (
                <Reveal as="li" key={m.event} from="left" order={i} className="relative flex gap-5 pb-9 last:pb-0 sm:gap-7">
                  {!last && <span className="absolute bottom-0 left-[19px] top-5 w-0 border-l-[3px] border-dotted border-[#8A9BAF]" aria-hidden="true" />}
                  <span className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${last ? 'bg-brand text-[#172638]' : 'bg-white'}`} aria-hidden="true">{last ? <Plane className="h-5 w-5 rotate-[135deg] fill-current" strokeWidth={1} /> : <i className="h-[18px] w-[18px] rounded-full border-[5px] border-brand bg-white" />}</span>
                  <div className="pt-1.5"><p className="text-base lg:text-[17px] font-semibold text-[#B34400]">{m.year}</p><p className="mt-0.5 font-display text-lg font-bold leading-snug text-[#172638] sm:text-2xl">{m.event}</p></div>
                </Reveal>
              )
            })}
          </ol>
        </div>
        <Reveal from="right" className="mx-auto w-full max-w-[380px]">
          <figure>
            <div className="window-float relative aspect-[5/7] overflow-hidden rounded-[190px] border-[14px] border-[#E3E9F0] shadow-[0_24px_50px_rgba(13,27,42,0.18)]">
              <Image src="https://images.unsplash.com/photo-1556388158-158ea5ccacbd?auto=format&fit=crop&w=800&q=80" alt="Bagdrop — baggage handling operations at the airport" fill sizes="380px" className="object-cover" />
            </div>
            <figcaption className="mt-8 text-center text-base lg:text-[17px] text-[#40526A]"><b className="block font-display text-[28px] font-bold leading-tight text-[#172638]"><BagsDelivered /> Bags</b>delivered across India since 2025</figcaption>
          </figure>
        </Reveal>
      </section>

      <CtaBanner title="Join the journey" body="Whether you're a traveler, a hotel, an airport, or an investor — we'd love to talk." behind="#ffffff" note="" main={{ label: 'Book a Delivery', href: '/book' }} second={{ label: 'Get in Touch', href: '/contact' }} />
    </div>
  )
}
