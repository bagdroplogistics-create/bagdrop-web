'use client'

// Two columns of reviews glide past each other while the page scrolls.

import { useRef } from 'react'
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion'
import { ExternalLink } from 'lucide-react'

const REVIEWS = [
  {
    name: 'Kavitha Chandrasekaran',
    initials: 'KC',
    weeks: '2 days ago',
    text: 'Had a good experience with bag drop. Affordable price, they delivered the baggage on time.',
  },
  {
    name: 'Saurabh Bafna',
    initials: 'SB',
    weeks: '8 weeks ago',
    text: 'Have used Bagdrop three times and each experience has been seamless. The service is excellent, reliable, and takes all the stress out of travelling with heavy or bulky luggage. Anyone who travels with a lot of bags should definitely give them a try. Would 100% recommend!',
  },
  {
    name: 'Priya Shah',
    initials: 'PS',
    weeks: '17 weeks ago',
    text: 'We used Bagdrop services to transfer luggage to Mumbai. This has been an amazing service that we found online — our luggage got picked up from our doorstep in Goa and delivered to our Bombay house. Highly recommend this service.',
  },
  {
    name: 'Poonam Agrawal',
    initials: 'PA',
    weeks: '17 weeks ago',
    text: 'It was really a very good service. Everything was well planned from pickup of luggage till the dropping of bags at the international airport. Thank you Bagdrop Solutions. Really appreciate!',
  },
  {
    name: 'Saurabh Muley',
    initials: 'SM',
    weeks: '17 weeks ago',
    text: 'Excellent service for hassle-free baggage transport from one city to another. My bags were picked up on time, properly wrapped, and delivered on schedule. Would highly recommend for a smooth and hassle-free baggage transport experience.',
  },
  {
    name: 'Snehal Shah',
    initials: 'SS',
    weeks: '10 weeks ago',
    text: 'Really nice experience — on time for pickup as well as drop.',
  },
  {
    name: 'Praful Patel',
    initials: 'PP',
    weeks: '15 weeks ago',
    text: 'Excellent, satisfactory and most reliable service.',
  },
  {
    name: 'Aditya Gaikwad',
    initials: 'AG',
    weeks: '17 weeks ago',
    text: 'Reliable and on time delivery.',
  },
  {
    name: 'Bharat Patel',
    initials: 'BP',
    weeks: '14 weeks ago',
    text: 'Very perfect & in time.',
  },
]

function Stars({ className }: { className: string }) {
  return (
    <span className="flex gap-0.5" role="img" aria-label="5 out of 5 stars">
      {Array.from({ length: 5 }, (_, i) => <svg key={i} className={className} viewBox="0 0 20 20" aria-hidden="true"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" /></svg>)}
    </span>
  )
}

function GoogleLogo() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  )
}

type Review = (typeof REVIEWS)[number]
const LEFT = [1, 0, 3, 6, 8].map(i => REVIEWS[i])
const RIGHT = [5, 2, 7, 4].map(i => REVIEWS[i])

function Card({ r }: { r: Review }) {
  return (
    <li className="rounded-2xl border border-[#D5DDE6] bg-white p-6">
      <Stars className="h-[18px] w-[18px] fill-[#FBBC04]" />
      <blockquote className="mt-3 text-base lg:text-[17px] leading-relaxed text-[#26374C]">&ldquo;{r.text}&rdquo;</blockquote>
      <div className="mt-5 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#172638] text-sm lg:text-[15px] font-bold text-white" aria-hidden="true">{r.initials}</span>
        <div className="min-w-0 flex-1"><p className="font-semibold leading-tight text-[#172638]">{r.name}</p><p className="mt-0.5 text-sm lg:text-[15px] text-[#5A6B80]">{r.weeks}</p></div>
        <GoogleLogo />
      </div>
    </li>
  )
}

export function GoogleReviews() {
  const ref = useRef<HTMLDivElement>(null)
  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const up = useTransform(scrollYProgress, [0, 1], still ? [0, 0] : [110, -110])
  const down = useTransform(scrollYProgress, [0, 1], still ? [0, 0] : [-50, 90])
  return (
    <section className="overflow-hidden bg-white" aria-labelledby="google-reviews-heading">
      <div className="section-container grid gap-12 py-20 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.5fr)] lg:gap-16 lg:py-28">
        <div className="lg:self-center">
          <p className="flex items-center gap-4">
            <span className="font-display text-[56px] sm:text-6xl font-extrabold leading-none tracking-[-0.04em] text-[#172638]">5.0</span>
            <span><Stars className="h-6 w-6 fill-[#FBBC04]" /><span className="mt-1.5 flex items-center gap-2 text-sm lg:text-[15px] font-medium text-[#40526A]"><GoogleLogo />Google Reviews (13 reviews)</span></span>
          </p>
          <h2 id="google-reviews-heading" className="mt-8 font-display text-[30px] font-bold sm:text-4xl leading-[1.08] tracking-[-0.025em] [text-wrap:balance] text-[#172638] lg:text-[40px]">What our customers say</h2>
          <p className="mt-4 text-base leading-relaxed sm:text-lg text-[#40526A]">Every review is from a verified customer on Google.</p>
          <a href="https://www.google.com/search?q=Bagdrop+Logistics+Solutions" target="_blank" rel="noopener noreferrer"
            className="mt-7 inline-flex h-12 items-center gap-2.5 rounded-lg border border-[#8A9BAF] px-5 text-[15px] lg:text-base font-semibold text-[#172638] transition-colors hover:border-[#172638] hover:bg-[#F3F5F9]">See all reviews on Google<ExternalLink className="h-4 w-4" /></a>
        </div>
        {/* Computer and tablet: soft edges, two columns moving in opposite directions */}
        <div ref={ref} className="hidden max-h-[760px] gap-5 overflow-hidden [mask-image:linear-gradient(transparent,#000_9%,#000_91%,transparent)] sm:grid sm:grid-cols-2">
          <motion.ul className="space-y-5" style={{ y: up }} role="list">{LEFT.map(r => <Card key={r.name} r={r} />)}</motion.ul>
          <motion.ul className="space-y-5" style={{ y: down }} role="list">{RIGHT.map(r => <Card key={r.name} r={r} />)}</motion.ul>
        </div>
        {/* Phone: swipe */}
        <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 scrollbar-hide sm:hidden [&>li]:w-[84vw] [&>li]:shrink-0 [&>li]:snap-center" role="list">{REVIEWS.map(r => <Card key={r.name} r={r} />)}</ul>
      </div>
    </section>
  )
}
