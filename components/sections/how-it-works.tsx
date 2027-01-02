'use client'

// A take-off. The plane climbs along the route as the visitor scrolls; each step lights up when it passes.

import { useRef, useState } from 'react'
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion'
import { BookOpen, CheckCircle2, Luggage, MapPin, Plane, Truck } from 'lucide-react'
import { cn } from '@/lib/utils'

const STEPS = [
  { label: 'Book',     Icon: BookOpen,     description: 'Choose your route, bag type, and preferred pickup slot. Takes under 2 minutes.' },
  { label: 'Pickup',   Icon: Truck,        description: 'Our team arrives at your door at the confirmed slot — no waiting, no calls.' },
  { label: 'Updates',  Icon: MapPin,       description: 'Receive WhatsApp and email updates at every stage — pickup, in transit, and delivered.' },
  { label: 'Delivery', Icon: CheckCircle2, description: 'Your bags arrive at the destination. Before you do. Always insured.' },
] as const

const H = 300                                     // height of the climb, px
const climb = (x: number) => H - 24 - (H - 60) * Math.pow(x, 1.5)   // y at x (0–1)
const STOPS = [0.018, 0.268, 0.518, 0.768]
const ROUTE = Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${(i / 60) * 1000},${climb(i / 60).toFixed(1)}`).join('')

function Cloud({ className, style }: { className: string; style?: React.CSSProperties }) {
  return <svg viewBox="0 0 200 70" className={cn('pointer-events-none absolute fill-white', className)} style={style} aria-hidden="true"><path d="M30 66a26 26 0 0 1 2-52 40 40 0 0 1 72-4 30 30 0 0 1 48 20 19 19 0 0 1 14 36z" /></svg>
}

interface Props { heading?: string; sub?: string; steps?: { title: string; desc: string }[] }

/** Home page wording by default; service and city pages pass their own four steps. */
export function HowItWorks({ heading = 'Four steps to travel free', sub = 'From booking to delivery — the whole process is designed to be invisible.', steps }: Props = {}) {
  const list = steps ? steps.slice(0, 4).map((s, i) => ({ label: s.title, description: s.desc, Icon: STEPS[i].Icon })) : STEPS
  const ref = useRef<HTMLDivElement>(null)
  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.7'] })
  const raw = useTransform(scrollYProgress, v => (still ? 1 : v))
  const p = useSpring(raw, { stiffness: 70, damping: 22 })
  const [reached, setReached] = useState(0)
  useMotionValueEvent(p, 'change', v => setReached(STOPS.filter(s => v * 0.97 >= s).length))

  const left = useTransform(p, v => `${v * 97}%`)
  const top = useTransform(p, v => climb(v * 0.97))
  const tilt = useTransform(p, [0, 0.25, 1], [45, 38, 28])
  const drawn = useTransform(p, v => `inset(0 ${100 - v * 97}% 0 0)`)
  const down = useTransform(p, v => `${v * 100}%`)

  return (
    <section className="relative overflow-hidden bg-[linear-gradient(#F3F5F9,#D9E7F2)] pb-16 pt-6 lg:pb-20" aria-labelledby="how-it-works-heading">
      <Cloud className="cloud-drift top-16 w-64 opacity-80" />
      <Cloud className="cloud-drift top-72 w-44 opacity-70" style={{ animationDuration: '95s', animationDelay: '-50s' }} />
      <div className="section-container relative">
        <div className="max-w-2xl">
          <h2 id="how-it-works-heading" className="font-display text-[30px] font-bold sm:text-4xl leading-[1.08] tracking-[-0.025em] [text-wrap:balance] text-[#172638] lg:text-[40px]">{heading}</h2>
          <p className="mt-4 max-w-md text-base leading-relaxed sm:text-lg text-[#40526A]">{sub}</p>
        </div>

        <div ref={ref}>
          {/* Computer: the climb */}
          <div className="relative -mt-10 hidden lg:block">
            <div className="absolute inset-x-0 top-0" style={{ height: H }} aria-hidden="true">
              <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full"><path d={ROUTE} fill="none" stroke="#172638" strokeOpacity="0.35" strokeWidth="2.5" strokeDasharray="2 10" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
              <motion.svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" style={{ clipPath: drawn }}><path d={ROUTE} fill="none" stroke="#FF6300" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></motion.svg>
              <motion.div className="absolute z-10 -ml-7 -mt-7" style={{ left, top }}>
                <motion.div style={{ rotate: tilt }}><Plane className="h-14 w-14 fill-[#172638] text-[#172638]" strokeWidth={1} /></motion.div>
              </motion.div>
            </div>
            <ol className="grid grid-cols-4" role="list">
              {list.map((s, i) => {
                const on = i < reached
                return (
                  <li key={s.label} className="pr-8" style={{ paddingTop: climb(STOPS[i]) - 9, paddingLeft: '1.2%' }}>
                    <span className={cn('relative z-[5] block h-[18px] w-[18px] rounded-full border-[5px] transition-colors duration-500', on ? 'border-brand bg-white' : 'border-[#8A9BAF] bg-white')} aria-hidden="true" />
                    <div className={cn('mt-5 transition-opacity duration-500', on ? 'opacity-100' : 'opacity-60')}>
                      <s.Icon className={cn('h-8 w-8 transition-colors duration-500', on ? 'text-[#C74C00]' : 'text-[#40526A]')} strokeWidth={1.75} />
                      <h3 className="mt-3 font-display text-[22px] font-bold text-[#172638]">{s.label}</h3>
                      <p className="mt-2 text-[15px] lg:text-base leading-relaxed text-[#33455C]">{s.description}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>

          {/* Phone and tablet: the bag travels down the route */}
          <div className="relative mt-10 lg:hidden">
            <div className="absolute bottom-6 left-[21px] top-3 w-0.5 bg-[#172638]/20" aria-hidden="true">
              <motion.div className="absolute inset-x-0 top-0 w-0.5 bg-brand" style={{ height: down }} />
              <motion.div className="absolute -left-[21px] z-10 -mt-5 flex h-11 w-11 items-center justify-center rounded-full bg-brand text-[#172638] shadow-lg" style={{ top: down }}><Luggage className="h-5 w-5" /></motion.div>
            </div>
            <ol className="space-y-10 pl-16" role="list">
              {list.map(s => (
                <li key={s.label}>
                  <h3 className="flex items-center gap-2.5 font-display text-xl font-bold text-[#172638]"><s.Icon className="h-6 w-6 text-[#C74C00]" strokeWidth={1.75} />{s.label}</h3>
                  <p className="mt-1.5 text-base lg:text-[17px] leading-relaxed text-[#33455C]">{s.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  )
}
