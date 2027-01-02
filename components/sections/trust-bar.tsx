'use client'

// Airport departure board: every character flips through a few others before it settles.
// The final numbers are in the HTML from the start, for search engines and screen readers.

import * as React from 'react'
import { useBagsDelivered } from '@/components/inner/bags-delivered'
import { useInView, useReducedMotion } from 'framer-motion'

const METRICS = [
  { value: '12,000+', label: 'Bags Delivered' },
  { value: '50+',     label: 'Cities Covered' },
  { value: '24',      label: 'Hours Advance Booking' },
  { value: '4.9/5',   label: 'Customer Rating' },
] as const

const ROLL = '0123456789'

function Flap({ char, delay, go }: { char: string; delay: number; go: boolean }) {
  const [shown, setShown] = React.useState({ c: char, n: 0 })
  React.useEffect(() => {
    if (!go) return
    const steps = /\d/.test(char) ? 7 : 3
    let n = 0, tick: ReturnType<typeof setInterval>
    const start = setTimeout(() => {
      tick = setInterval(() => {
        n++
        setShown({ c: n >= steps ? char : ROLL[(Number(char) || 0) + 10 - steps + n] ?? ROLL[(n * 3) % 10], n })
        if (n >= steps) clearInterval(tick)
      }, 95)
    }, delay)
    return () => { clearTimeout(start); clearInterval(tick) }
  }, [go, char, delay])
  if (char === ' ') return <span className="w-[0.2em]" />
  const thin = /[.,]/.test(char)
  return (
    <span className={`relative inline-flex h-[1.5em] items-center justify-center overflow-hidden rounded-[5px] bg-[#172638] ${thin ? 'w-[0.5em]' : 'w-[0.92em]'}`}>
      <span key={shown.n} className={shown.n ? 'flap-in' : undefined}>{shown.c}</span>
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/25" />
    </span>
  )
}

export function TrustBar({ metrics = METRICS }: { metrics?: readonly { value: string; label: string }[] } = {}) {
  const ref = React.useRef<HTMLDListElement>(null)
  const seen = useInView(ref, { once: true, margin: '-40px' })
  const still = useReducedMotion()
  const bags = useBagsDelivered()
  const list = metrics.map(m => (m.label === 'Bags Delivered' ? { ...m, value: bags } : m))
  let order = 0
  return (
    <section className="relative z-20 bg-[#F3F5F9]" aria-label="Bagdrop in numbers">
      <div className="section-container">
        <dl ref={ref} className="relative -top-14 grid grid-cols-2 gap-x-6 gap-y-8 rounded-2xl bg-white px-5 py-8 shadow-[0_24px_60px_rgba(13,27,42,0.18)] sm:px-10 lg:flex lg:justify-between lg:py-9">
          {list.map(m => (
            <div key={m.label} className="flex flex-col-reverse justify-end gap-3">
              <dt className="max-w-[11rem] text-sm lg:text-[15px] font-medium text-[#40526A]">{m.label}</dt>
              <dd className="font-display font-bold tabular-nums text-white [font-size:clamp(1.45rem,3.3vw,2.5rem)]">
                <span className="sr-only">{m.value}</span>
                <span className="flex gap-[3px]" aria-hidden="true">{[...m.value].map((c, i) => <Flap key={`${m.value}${i}`} char={c} delay={order++ * 70} go={seen && !still} />)}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
