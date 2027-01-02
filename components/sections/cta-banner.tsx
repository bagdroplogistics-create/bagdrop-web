'use client'

// The view opens up: an aircraft window grows into the whole sky while the page scrolls, and a plane crosses it.

import { useRef } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion'
import { ArrowRight, Plane } from 'lucide-react'
import { Button } from '@/components/ui/button'

const SKY = 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1920&q=80&auto=format&fit=crop'
const external = (href: string) => (href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})

interface Props {
  title?: string; body?: string; note?: string; image?: string
  main?: { label: string; href: string }; second?: { label: string; href: string }
  /** Colour of the section above, seen around the window */
  behind?: string
}

export function CtaBanner({
  title = 'Ready to travel light?', body = 'Your next trip starts the moment you stop carrying your bags. Book in under 2 minutes.',
  note = 'Operating in Mumbai, Delhi, Ahmedabad and Goa', image = SKY,
  main = { label: 'Book Delivery', href: '/book' }, second = { label: 'Explore Services', href: '/services' }, behind = '#F3F5F9',
}: Props = {}) {
  const ref = useRef<HTMLElement>(null)
  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] })
  const clipPath = useTransform(scrollYProgress, v => {
    const k = still ? 0 : Math.max(0, 1 - Math.max(0, v - 0.1) / 0.75)
    return `inset(${k * 9}% ${k * 34}% ${k * 9}% ${k * 34}% round ${k * 400}px)`
  })
  const zoom = useTransform(scrollYProgress, [0, 1], still ? [1, 1] : [1.3, 1])
  const x = useTransform(scrollYProgress, [0.35, 1], still ? ['74vw', '74vw'] : ['-22vw', '74vw'])
  const y = useTransform(scrollYProgress, [0.35, 1], still ? [40, 40] : [76, 36])
  return (
    <section ref={ref} className="overflow-hidden" style={{ backgroundColor: behind }} aria-label="Book now">
      <motion.div className="relative flex min-h-[480px] sm:min-h-[600px] items-center overflow-hidden bg-[#172638] lg:min-h-[560px]" style={{ clipPath }}>
        <motion.div className="absolute inset-0 bg-cover bg-center" style={{ scale: zoom, backgroundImage: `url('${image}')` }} aria-hidden="true" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(13,24,38,0.72),rgba(13,24,38,0.6)_50%,rgba(13,24,38,0.82))]" aria-hidden="true" />
        <motion.div className="absolute left-0 top-0 flex items-center" style={{ x, y }} aria-hidden="true">
          <span className="h-[3px] w-[16vw] bg-[linear-gradient(to_right,transparent,rgba(255,255,255,0.85))]" />
          <Plane className="h-11 w-11 rotate-45 fill-white text-white" strokeWidth={1} />
        </motion.div>
        <div className="section-container relative w-full py-24 text-center">
          <h2 className="font-display font-extrabold [text-wrap:balance] leading-[1.06] tracking-[-0.035em] text-white [font-size:clamp(2rem,9vw,2.25rem)] sm:[font-size:clamp(2.5rem,4.4vw,3.5rem)]">{title}</h2>
          <p className="mx-auto mt-5 max-w-xl text-[17px] sm:text-lg leading-relaxed text-white/95">{body}</p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <Button variant="primary" size="xl" className="max-sm:h-12 max-sm:px-6 max-sm:text-base lg:h-[52px] lg:px-7 lg:text-[17px] group" asChild><Link href={main.href} {...external(main.href)}>{main.label}<ArrowRight className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1" /></Link></Button>
            <Button size="xl" className="max-sm:h-12 max-sm:px-6 max-sm:text-base lg:h-[52px] lg:px-7 lg:text-[17px] border border-white/60 bg-white/10 text-white hover:border-white hover:bg-white/20" asChild><Link href={second.href} {...external(second.href)}>{second.label}</Link></Button>
          </div>
          {note && <p className="mt-8 text-sm sm:text-base text-white/85">{note}</p>}
        </div>
      </motion.div>
    </section>
  )
}
