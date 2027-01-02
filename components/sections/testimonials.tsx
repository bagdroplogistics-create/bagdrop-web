'use client'

// Baggage claim: customer photos ride the belt as suitcases. The belt stops when the visitor points at it,
// tabs to it, or presses Pause; with reduced motion it stands still and can be swiped.

import { useState } from 'react'
import Image from 'next/image'
import { Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'

const HAPPY_CLIENTS = [
  {
    // ASSUMPTION: bag count (5) read off the photo.
    name:    'Hiral Shah Ratnani',
    bags:    5,
    route:   'Vadodara to Mumbai',
    image:   '/images/testimonials/hiral-shah-ratnani.jpg',
    initials: 'HS',
  },
  {
    name:    'Mr. Brijesh Patel',
    bags:    6,
    route:   'Vadodara to Mumbai',
    image:   '/images/testimonials/brijesh-patel.jpg',
    initials: 'BP',
  },
  {
    name:    'Mr. Suyash Vaishnav',
    bags:    3,
    route:   'Vadodara to Mumbai',
    image:   '/images/testimonials/suyash-vaishnav.jpg',
    initials: 'SV',
  },
  {
    name:    'Ms. Shimoli Joshi',
    bags:    2,
    route:   'Vadodara to Mumbai',
    image:   '/images/testimonials/shimoli-joshi.jpg',
    initials: 'SJ',
  },
  {
    name:    'Mr. Nimesh Shah',
    bags:    3,
    route:   'Vadodara to Mumbai',
    image:   '/images/testimonials/nimesh-shah.jpg',
    initials: 'NS',
  },
]

function Stars({ className }: { className: string }) {
  return (
    <span className="flex gap-0.5" role="img" aria-label="5 out of 5 stars">
      {Array.from({ length: 5 }, (_, i) => <svg key={i} className={className} viewBox="0 0 20 20" aria-hidden="true"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" /></svg>)}
    </span>
  )
}

/** A clear hard-shell trolley: telescopic handle, thin see-through edge, moulded ribs, zip and spinner wheels. */
function Suitcase({ client }: { client: (typeof HAPPY_CLIENTS)[number] }) {
  return (
    <figure className="w-[250px] shrink-0">
      <span className="mx-auto block w-[76px]" aria-hidden="true">
        <i className="block h-2.5 rounded-full bg-[#26374C]" />
        <i className="mx-auto block h-8 w-[56px] border-x-[3px] border-[#A9B5C2]" />
      </span>
      <div className="relative rounded-[30px] border border-[#172638]/20 bg-white/60 p-2 shadow-[0_10px_24px_rgba(13,27,42,0.12),inset_0_0_0_3px_rgba(255,255,255,0.75)]">
        {/* Side handle */}
        <i className="absolute -right-[7px] top-1/2 h-14 w-[7px] -translate-y-1/2 rounded-r-lg border border-l-0 border-[#172638]/25 bg-[#DDE4EC]" aria-hidden="true" />
        <div className="relative h-64 overflow-hidden rounded-[23px] bg-[#DDE4EC]">
          <Image src={client.image} alt={`${client.name}, Bagdrop customer, ${client.route} delivery (${client.bags} bags)`} fill className="object-cover object-top" sizes="250px" />
        </div>
        {/* Zip */}
        <span className="mt-2 flex items-center" aria-hidden="true"><i className="h-[3px] flex-1 bg-[repeating-linear-gradient(90deg,#8A9BAF_0_2px,transparent_2px_4px)]" /><i className="mx-1 h-2 w-4 rounded-full bg-brand" /><i className="h-[3px] w-10 bg-[repeating-linear-gradient(90deg,#8A9BAF_0_2px,transparent_2px_4px)]" /></span>
        <figcaption className="rounded-b-[23px] bg-[repeating-linear-gradient(90deg,transparent_0_25px,rgba(23,38,56,0.07)_25px_27px)] px-3 pb-4 pt-2.5">
          <Stars className="h-4 w-4 fill-brand" />
          <p className="mt-2 font-display text-lg font-bold leading-tight text-[#172638]">{client.name}</p>
          <p className="mt-1 text-sm lg:text-[15px] text-[#33455C]"><b className="text-[#172638]">{client.bags} {client.bags === 1 ? 'Bag' : 'Bags'}</b> Delivered</p>
          <p className="text-sm lg:text-[15px] text-[#40526A]">{client.route}</p>
        </figcaption>
      </div>
      <span className="flex justify-between px-9" aria-hidden="true">
        {[0, 1].map(w => <i key={w} className="flex flex-col items-center"><i className="h-1.5 w-3 bg-[#A9B5C2]" /><i className="h-4 w-4 rounded-full border-[3px] border-[#26374C] bg-[#A9B5C2]" /></i>)}
      </span>
    </figure>
  )
}

export function Testimonials() {
  const [stopped, setStopped] = useState(false)
  return (
    <section className="overflow-hidden bg-[#F3F5F9] pt-20 lg:pt-28" aria-labelledby="testimonials-heading">
      <div className="section-container flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 id="testimonials-heading" className="max-w-3xl font-display text-[30px] font-bold sm:text-4xl leading-[1.08] tracking-[-0.025em] [text-wrap:balance] text-[#172638] lg:text-[40px]">Real customers. Real deliveries.</h2>
          <p className="mt-4 text-base sm:text-lg text-[#40526A]">Every bag delivered. Every client smiling.</p>
        </div>
        <button type="button" onClick={() => setStopped(s => !s)} className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#8A9BAF] bg-white px-4 text-[15px] lg:text-base font-semibold text-[#172638] transition-colors hover:border-[#172638] motion-reduce:hidden">
          {stopped ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{stopped ? 'Start the belt' : 'Pause the belt'}
        </button>
      </div>

      <div className="belt mt-10 overflow-x-hidden motion-reduce:overflow-x-auto" role="region" aria-label="Customer photos" tabIndex={0}>
        <div className={cn('belt-track w-max', stopped && '[animation-play-state:paused]')}>
          <div className="flex">
            {[0, 1, 2, 3].map(set => (
              <div key={set} className={cn('flex gap-10 pr-10', set > 0 && 'motion-reduce:hidden')} aria-hidden={set > 0 || undefined}>
                {HAPPY_CLIENTS.map(c => <Suitcase key={c.name} client={c} />)}
              </div>
            ))}
          </div>
          <div className="belt-slats h-14" aria-hidden="true" />
        </div>
      </div>
    </section>
  )
}
