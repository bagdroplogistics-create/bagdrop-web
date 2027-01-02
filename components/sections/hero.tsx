'use client'

// Home slider. Three luggage tags hang from the header, one per slide: they show which slide is on,
// how long it stays, and switch slides when clicked. Photos change with a sideways wipe.

import { useBagsDelivered } from '@/components/inner/bags-delivered'
import * as React from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Heart, Home, Pause, Plane, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const SLIDES = [
  {
    id: 'airport', Icon: Plane,
    image: '/images/web-slider.jpg',
    badge: 'Airport Delivery',
    headline1: 'Travel Light.',
    headline2: 'Arrive Stress-Free.',
    body: 'We pick up your bags from home and deliver them straight to the airport — or vice versa. No queues. No trolleys. No hassle.',
    cta1: { label: 'Book Airport Delivery', href: '/book' },
    cta2: { label: 'Get a Quote', href: '/book' },
  },
  {
    id: 'wedding', Icon: Heart,
    image: '/images/wedding-slide.jpg',
    badge: 'Destination Weddings',
    headline1: 'Your Wedding Day.',
    headline2: 'Bag-Free.',
    body: 'Coordinating wedding luggage across cities is stressful enough. Let Bagdrop handle every piece — for you, your family, and your guests.',
    cta1: { label: 'Plan Wedding Logistics', href: '/destination-weddings' },
    cta2: { label: 'Get a Quote', href: '/book' },
  },
  {
    id: 'door-to-door', Icon: Home,
    image: '/images/door-delivery.jpg',
    badge: 'Door-to-Door Delivery',
    headline1: 'Your Bags.',
    headline2: 'Any Two Doors.',
    body: 'Send luggage between any two addresses across Gujarat, Maharashtra, and Goa. No airport, no hassle.',
    cta1: { label: 'Book Door-to-Door', href: '/book' },
    cta2: { label: 'Learn More', href: '/door-to-door' },
  },
]

const TRUST = ['24–72 hour delivery', 'Marine insurance add-on']
const HOLD = 6500
const CORD = [64, 20, 44] // resting cord length of each tag, px

/** Fills while the slide is showing. Restarts with the slide, stands still while paused. */
function Timer({ run, className }: { run: boolean; className?: string }) {
  return (
    <span className={cn('block h-1 overflow-hidden rounded-full', className)} aria-hidden="true">
      <span className="hero-timer block h-full origin-left rounded-full bg-current" style={{ animationDuration: `${HOLD}ms`, animationPlayState: run ? 'running' : 'paused' }} />
    </span>
  )
}

export function HeroSection() {
  const bags = useBagsDelivered()
  const still = useReducedMotion()
  const [{ now, was }, setSlide] = React.useState<{ now: number; was: number | null }>({ now: 0, was: null })
  const [hover, setHover] = React.useState(false)
  const [stopped, setStopped] = React.useState(false)
  const run = !hover && !stopped && !still

  const show = React.useCallback((i: number) => setSlide(s => (s.now === i ? s : { now: i, was: s.now })), [])
  // The time already spent on a slide is kept through a pause, so the tag's timer and the change stay together.
  const left = React.useRef(HOLD)
  React.useEffect(() => { left.current = HOLD }, [now])
  React.useEffect(() => {
    if (!run) return
    const started = Date.now()
    const t = setTimeout(() => show((now + 1) % SLIDES.length), left.current)
    return () => { clearTimeout(t); left.current = Math.max(400, left.current - (Date.now() - started)) }
  }, [run, now, show])

  const slide = SLIDES[now]
  const first = was === null

  return (
    <section className="relative overflow-hidden bg-[#172638]" aria-label="Bagdrop services"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)} onBlur={() => setHover(false)}>

      {SLIDES.map((s, i) => (
        <motion.div key={s.id + (i === now ? '-on' : '')} className="absolute inset-0" aria-hidden="true"
          style={{ zIndex: i === now ? 2 : i === was ? 1 : 0, visibility: i === now || i === was ? 'visible' : 'hidden' }}
          initial={i === now && !first && !still ? { clipPath: 'inset(0% 0% 0% 100%)' } : false}
          animate={{ clipPath: 'inset(0% 0% 0% 0%)' }}
          transition={{ duration: 1.05, ease: [0.76, 0, 0.24, 1] }}>
          <div className={cn('absolute inset-0', i === now && 'hero-drift')}>
            <Image src={s.image} alt="" fill priority={i === 0} sizes="100vw" className="object-cover" style={{ objectPosition: s.id === 'door-to-door' ? 'center 8%' : 'center' }} />
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgba(13,24,38,0.9)_0%,rgba(13,24,38,0.72)_38%,rgba(13,24,38,0.25)_72%,rgba(13,24,38,0.15)_100%)]" />
        </motion.div>
      ))}

      <div className="section-container relative z-10 flex min-h-[680px] flex-col justify-center pb-44 pt-24 sm:min-h-[640px] xl:flex-row xl:items-center xl:justify-between xl:pb-28">
        <div className="max-w-[640px]" key={slide.id}>
          <h1 className="font-display font-extrabold leading-[1.06] tracking-[-0.03em] text-white [font-size:clamp(2rem,9vw,2.25rem)] sm:[font-size:clamp(2.5rem,4.4vw,3.75rem)]">
            {[slide.headline1, slide.headline2].map((line, i) => (
              <span key={line} className="block overflow-hidden pb-[0.12em]">
                <motion.span className="block" initial={first ? false : { y: '110%' }} animate={{ y: '0%' }} transition={{ duration: 0.75, delay: 0.3 + i * 0.1, ease: [0.22, 1, 0.36, 1] }}>{line}</motion.span>
              </span>
            ))}
          </h1>
          <motion.div initial={first ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: 0.65 }}>
            <p className="mt-3 max-w-lg text-base leading-relaxed sm:mt-4 sm:text-lg text-white/90">{slide.body}</p>
            <div className="mt-7 flex flex-wrap items-center gap-3 sm:gap-4">
              <Button variant="primary" size="xl" className="max-sm:h-12 max-sm:px-6 max-sm:text-base group" asChild>
                <Link href={slide.cta1.href}>{slide.cta1.label}<ArrowRight className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1" /></Link>
              </Button>
              <Button size="xl" className="max-sm:h-12 max-sm:px-6 max-sm:text-base border border-white/60 bg-white/10 text-white hover:border-white hover:bg-white/20" asChild>
                <Link href={slide.cta2.href}>{slide.cta2.label}</Link>
              </Button>
            </div>
          </motion.div>
          <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2" role="list">
            {[`${bags} bags delivered`, ...TRUST].map(t => <li key={t} className="flex items-center gap-1.5 text-sm lg:text-[15px] text-white/90"><CheckCircle2 className="h-4 w-4 text-brand" />{t}</li>)}
          </ul>
        </div>

        {/* Luggage tags, desktop */}
        <div className="absolute right-4 top-[72px] hidden gap-5 sm:right-6 xl:flex xl:px-2" role="group" aria-label="Choose a slide">
          {SLIDES.map((s, i) => {
            const on = i === now
            return (
              <div key={s.id} className="tag-sway origin-top" style={{ animationDuration: `${5.5 + i * 0.9}s`, animationDelay: `${i * -1.7}s` }}>
                <motion.span className="mx-auto block w-[3px] bg-white/70" aria-hidden="true" initial={false} animate={{ height: on ? 118 : CORD[i] }} transition={{ type: 'spring', stiffness: 130, damping: 13 }} />
                <button type="button" onClick={() => show(i)} aria-pressed={on}
                  className={cn('relative flex h-[232px] w-[138px] flex-col rounded-b-xl rounded-t-[42px] px-4 pb-4 pt-14 text-left shadow-[0_18px_40px_rgba(0,0,0,0.35)] transition-colors duration-500 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-white',
                    on ? 'bg-brand text-[#172638]' : 'bg-white text-[#172638] hover:bg-[#FFE6D6]')}>
                  <span className="absolute left-1/2 top-4 h-5 w-5 -translate-x-1/2 rounded-full bg-[#172638] ring-4 ring-black/10" aria-hidden="true" />
                  <s.Icon className="h-8 w-8" strokeWidth={1.75} />
                  <span className="mt-3 font-display text-base lg:text-[17px] font-bold tracking-[-0.01em] leading-tight">{s.badge.split(' ').map(w => <span key={w} className="block whitespace-nowrap">{w}</span>)}</span>
                  <span className="tag-bars mt-auto h-7 w-full opacity-80" aria-hidden="true" />
                  {on ? <Timer key={`t${now}`} run={run} className="mt-3 bg-[#172638]/25" /> : <span className="mt-3 block h-1" />}
                </button>
              </div>
            )
          })}
        </div>

        {/* Same switch on phones and tablets; tapping the current one pauses the slides */}
        <div className="absolute inset-x-4 bottom-[88px] grid grid-cols-3 gap-2 sm:inset-x-6 xl:hidden" role="group" aria-label="Choose a slide">
          {SLIDES.map((s, i) => (
            <button key={s.id} type="button" onClick={() => (i === now ? setStopped(v => !v) : (setStopped(false), show(i)))} aria-pressed={i === now} className={cn('flex min-h-[52px] flex-col justify-between rounded-lg px-2.5 py-2 text-left text-[13px] lg:text-sm font-semibold leading-tight transition-colors', i === now ? 'bg-brand text-[#172638]' : 'bg-white/15 text-white')}>
              {s.badge}{i === now ? <Timer key={`m${now}`} run={run} className="mt-1.5 bg-[#172638]/25" /> : <span className="mt-1.5 block h-1" />}
            </button>
          ))}
        </div>

        {!still && (
          <button type="button" onClick={() => setStopped(s => !s)} aria-label={stopped ? 'Play slides' : 'Pause slides'}
            className="absolute bottom-[104px] right-6 hidden h-11 w-11 items-center justify-center rounded-full bg-[#172638]/70 text-white transition-colors hover:bg-[#172638] xl:flex">
            {stopped ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>
        )}
      </div>
    </section>
  )
}
