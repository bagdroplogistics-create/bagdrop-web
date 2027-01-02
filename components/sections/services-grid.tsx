'use client'

// A row of aircraft windows. Their shades slide up as the section arrives; pointing at, tapping or
// tabbing to a window opens it wide with the service's details.

import { useRef, useState } from 'react'
import Link from 'next/link'
import { motion, useInView } from 'framer-motion'
import { Briefcase, GraduationCap, Heart, Home, Package, PlaneLanding } from 'lucide-react'
import { cn } from '@/lib/utils'

const SERVICES = [
  { id: 'airport-delivery',     Icon: PlaneLanding,  label: 'Airport Delivery',     tag: 'Most popular', pos: 'center 40%',
    description: 'Land and walk out empty-handed. We collect your bags at arrivals and deliver them to your hotel or home.',
    photo: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1000&h=1000&q=75&auto=format&fit=crop' },
  { id: 'door-to-door',         Icon: Home,          label: 'Door-to-Door',         tag: null, pos: 'center 50%',
    description: 'Send luggage between any two addresses across Gujarat, Maharashtra, and Goa. No airport, no hassle.',
    photo: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=1000&h=1000&q=75&auto=format&fit=crop' },
  { id: 'destination-weddings', Icon: Heart,         label: 'Destination Weddings', tag: 'High value', pos: 'center 25%',
    description: 'White-glove handling for lehengas, sherwanis, and gifts. We arrive early so your big day starts perfectly.',
    photo: 'https://images.unsplash.com/photo-1519225421980-715cb0215aed?w=1000&h=1000&q=75&auto=format&fit=crop&crop=top' },
  { id: 'student-relocation',   Icon: GraduationCap, label: 'Student Relocation',   tag: null, pos: 'center 40%',
    description: 'Moving abroad or to a new city? Skip the excess fee. We ship everything you own, affordably.',
    photo: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=1000&h=1000&q=75&auto=format&fit=crop' },
  { id: 'corporate-travel',     Icon: Briefcase,     label: 'Corporate Travel',     tag: null, pos: 'center center',
    description: 'Volume rates, GST invoicing, and a dedicated account manager. Business-class logistics for your team.',
    photo: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=1000&h=1000&q=75&auto=format&fit=crop' },
  { id: 'excess-baggage',       Icon: Package,       label: 'Excess Baggage',       tag: 'Save money', pos: 'center center',
    description: 'Ship it for less than the airline charges. Most customers save 40–60% on excess baggage fees.',
    photo: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=1000&h=1000&q=75&auto=format&fit=crop' },
] as const

export function ServicesGrid() {
  const [open, setOpen] = useState(0)
  const ref = useRef<HTMLUListElement>(null)
  const seen = useInView(ref, { once: true, margin: '-120px' })
  return (
    <section className="bg-white py-20 lg:py-28" aria-labelledby="services-heading">
      <div className="section-container">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <h2 id="services-heading" className="max-w-xl font-display text-4xl font-bold leading-[1.08] tracking-[-0.025em] [text-wrap:balance] text-[#172638] lg:text-5xl">Every journey. Every bag. Handled.</h2>
          <p className="text-lg text-[#40526A]">Six ways to travel without the weight.</p>
        </div>

        <ul ref={ref} className="mt-10 flex flex-col gap-3 lg:mt-12 lg:h-[500px] lg:flex-row" role="list">
          {SERVICES.map((s, i) => {
            const on = i === open
            return (
              <li key={s.id} onMouseEnter={() => setOpen(i)}
                className={cn('group relative min-w-0 overflow-hidden bg-[#172638] transition-[flex-grow,height,border-radius] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:h-full lg:basis-0',
                  on ? 'h-[380px] rounded-[40px] lg:flex-grow-[4.6]' : 'h-[84px] rounded-[42px] lg:flex-grow lg:rounded-[64px]')}>
                <div className={cn('absolute inset-0 bg-cover transition-transform duration-1000 ease-out', on ? 'scale-100' : 'scale-110')} style={{ backgroundImage: `url('${s.photo}')`, backgroundPosition: s.pos }} aria-hidden="true" />
                <div className={cn('absolute inset-0 transition-colors duration-500', on ? 'bg-[linear-gradient(to_top,rgba(13,24,38,0.94)_8%,rgba(13,24,38,0.55)_48%,rgba(13,24,38,0.05)_80%)]' : 'bg-[linear-gradient(to_top,rgba(13,24,38,0.9),rgba(13,24,38,0.35)_60%)]')} aria-hidden="true" />

                {/* Closed window */}
                <button type="button" onClick={() => setOpen(i)} onFocus={() => setOpen(i)} aria-expanded={on} aria-controls={`svc-${s.id}`}
                  className={cn('absolute inset-0 flex items-center gap-4 px-7 text-left text-white transition-opacity duration-300 focus-visible:outline focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-brand lg:flex-col lg:justify-end lg:px-3 lg:pb-10 lg:text-center', on && 'pointer-events-none opacity-0')}>
                  <s.Icon className="h-7 w-7 shrink-0" strokeWidth={1.75} />
                  <span className="font-display text-lg font-semibold leading-tight lg:min-h-[2.5em] lg:text-base">{s.label}</span>
                </button>

                {/* Open window */}
                <div id={`svc-${s.id}`} className={cn('absolute inset-x-0 bottom-0 p-7 text-white transition-opacity lg:w-[500px] lg:p-10', on ? 'opacity-100 delay-300 duration-500' : 'pointer-events-none invisible opacity-0 duration-150')}>
                  {s.tag && <span className="mb-3 inline-block rounded-full bg-brand px-3 py-1 text-sm font-semibold text-[#172638]">{s.tag}</span>}
                  <h3 className="flex items-center gap-3 font-display text-3xl font-bold !text-white lg:text-4xl"><s.Icon className="h-8 w-8 shrink-0 text-brand" strokeWidth={1.75} />{s.label}</h3>
                  <p className="mt-3 max-w-md text-base leading-relaxed text-white/90">{s.description}</p>
                  <Link href={`/${s.id}`} aria-label={`Learn more about ${s.label}`} className="mt-5 inline-flex h-11 items-center rounded-lg bg-white px-5 text-[15px] font-semibold text-[#172638] transition-colors hover:bg-brand">Learn more</Link>
                </div>

                {/* Window shade */}
                <motion.div className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(#FFFFFF,#DDE4EC)]" initial={{ y: '0%' }} animate={{ y: seen ? '-102%' : '0%' }} transition={{ duration: 0.95, delay: 0.1 + i * 0.11, ease: [0.65, 0, 0.35, 1] }} aria-hidden="true">
                  <span className="absolute bottom-3 left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-[#9AA9BA]" />
                </motion.div>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
