// Boarding passes that stack up as the visitor scrolls, over the airport at night.
// Plain CSS (position: sticky), so it works without any script.

import Image from 'next/image'
import { Clock, Radio, ShieldCheck, TrendingDown } from 'lucide-react'

const REASONS = [
  { Icon: TrendingDown, stat: '60%', statLabel: 'cheaper than airline excess fees', title: 'Skip the airline fees',
    description: 'Bagdrop ships your extra bags for significantly less than airline excess fees — and picks them up from your door.' },
  { Icon: Radio, stat: '100%', statLabel: 'WhatsApp & email updates', title: 'Always in the loop',
    description: 'You get WhatsApp and email updates at every stage — pickup confirmed, in transit, and delivered. Bag tracking coming soon.' },
  { Icon: ShieldCheck, stat: 'Add-on', statLabel: 'marine insurance, when you book', title: 'Marine insurance, if you want it',
    description: 'Add marine insurance to your booking in one tap, with cover up to ₹50,000 as per the insurance policy.' },
  { Icon: Clock, stat: '24–72', statLabel: 'hours, typical delivery time', title: 'Planned around your flight',
    description: 'We schedule pickup and delivery around your flight, so your bags reach you within 24–72 hours.' },
] as const

export function WhyBagdrop() {
  return (
    <section className="relative bg-[#172638]" aria-labelledby="why-bagdrop-heading">
      <div className="absolute inset-0" aria-hidden="true">
        <div className="sticky top-0 h-screen max-h-full overflow-hidden">
          <Image src="/images/mumbai-airport-night-tarmac.jpg" alt="" fill sizes="100vw" className="object-cover opacity-45" />
          <div className="absolute inset-0 bg-[linear-gradient(rgba(23,38,56,0.9),rgba(23,38,56,0.45)_60%,rgba(23,38,56,0.9))]" />
        </div>
      </div>

      <div className="section-container relative py-20 lg:grid lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)] lg:gap-16 lg:py-28">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <h2 id="why-bagdrop-heading" className="font-display text-[30px] font-bold sm:text-4xl leading-[1.08] tracking-[-0.025em] [text-wrap:balance] text-white lg:text-[40px]">The smarter way to travel</h2>
          <p className="mt-4 max-w-md text-base leading-relaxed sm:text-lg text-white/85">Not a courier. Not a taxi. A purpose-built travel infrastructure that makes heavy bags someone else&apos;s problem.</p>
        </div>

        <ul className="mt-12 space-y-5 sm:space-y-8 lg:mt-0 lg:space-y-[18vh]" role="list">
          {REASONS.map((r, i) => (
            <li key={r.title} className="drop-shadow-[0_14px_26px_rgba(0,0,0,0.4)] sm:sticky sm:top-[calc(6rem+var(--i)*1.4rem)]" style={{ '--i': i } as React.CSSProperties}>
              <article className="pass grid overflow-hidden rounded-2xl bg-white sm:grid-cols-[220px_minmax(0,1fr)]">
                <div className="flex flex-col justify-center bg-brand p-6 text-[#172638] sm:p-7">
                  <p className="whitespace-nowrap font-display text-[44px] sm:text-[42px] font-extrabold leading-none tracking-[-0.04em]">{r.stat}</p>
                  <p className="mt-2 text-[15px] lg:text-base font-medium leading-snug">{r.statLabel}</p>
                </div>
                <div className="flex flex-col justify-center border-t-2 border-dashed border-[#B9C4D0] p-6 sm:min-h-[250px] sm:border-l-2 sm:border-t-0 sm:p-9">
                  <h3 className="flex items-center gap-3 font-display text-xl font-bold sm:text-[22px] text-[#172638]"><r.Icon className="h-7 w-7 shrink-0 text-[#C74C00]" strokeWidth={1.75} />{r.title}</h3>
                  <p className="mt-3 text-base lg:text-[17px] leading-relaxed text-[#33455C]">{r.description}</p>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </div>

      {/* Runway lights */}
      <div className="relative flex justify-between overflow-hidden px-2 pb-5" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => <span key={i} className="runway-light h-1.5 w-1.5 shrink-0 rounded-full bg-brand" style={{ animationDelay: `${i * 0.07}s` }} />)}
      </div>
    </section>
  )
}
