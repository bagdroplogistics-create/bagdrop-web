// One layout for every city page. The words live in each city's own page file.

import Link from 'next/link'
import { ArrowRight, Building2, Heart, MapPin, Plane, PlaneLanding, PlaneTakeoff } from 'lucide-react'
import { ACTION_GLASS, ACTION_MAIN, H2, LEAD, PageHero } from '@/components/inner/page-hero'
import { Reveal } from '@/components/inner/reveal'
import { TrustBar } from '@/components/sections/trust-bar'
import { HowItWorks } from '@/components/sections/how-it-works'
import { FaqSection } from '@/components/sections/faq-section'
import { CtaBanner } from '@/components/sections/cta-banner'

interface Block<T> { heading: string; sub: string; items: T[] }
export interface CityPageProps {
  city: string; badge: string; title: string[]; lead: string; promise: string; image: string; imagePos?: string
  stats: { stat: string; label: string }[]
  services: Block<{ title: string; desc: string }>
  areas: Block<string> & { note: string }
  routes: Block<{ from: string; to: string; time: string }>
  how: { heading: string; sub: string; steps: { title: string; desc: string }[] }
  faqs: { q: string; a: string }[]; faqHeading: string
  cta: { title: string; body: string }
  wedding?: { title: string; body: string; link: string }
}

const iconFor = (from: string, to = '') => (/airport/i.test(from) ? PlaneLanding : /airport/i.test(to) ? PlaneTakeoff : /wedding/i.test(to) ? Heart : Building2)

export function CityPage({ city, badge, title, lead, promise, image, imagePos, stats, services, areas, routes, how, faqs, faqHeading, cta, wedding }: CityPageProps) {
  const whatsapp = `https://wa.me/916357115711?text=${encodeURIComponent(`Hi! I need baggage delivery in ${city}.`)}`
  const four = services.items.length > 3
  return (
    <>
      <PageHero title={title} lead={<>{lead} <strong className="font-semibold text-white">{promise}</strong></>} image={image} imagePos={imagePos} tag={{ label: badge, Icon: MapPin }} crumb={city} overlap>
        <Link href="/book" className={ACTION_MAIN}>Book in {city}<ArrowRight className="h-5 w-5" /></Link>
        <Link href="/contact" className={ACTION_GLASS}>Get a Quote</Link>
      </PageHero>

      <TrustBar metrics={stats.map(s => ({ value: s.stat, label: s.label }))} />

      {/* Services as boarding passes: from, to, and what we do in between */}
      <section className="bg-[#F3F5F9] pb-16 lg:pb-24" aria-labelledby="city-services">
        <div className="section-container">
          <div className="max-w-2xl"><h2 id="city-services" className={H2}>{services.heading}</h2><p className={`mt-4 ${LEAD}`}>{services.sub}</p></div>
          <ul className={`mt-10 grid gap-5 ${four ? 'md:grid-cols-2' : 'lg:grid-cols-3'}`} role="list">
            {services.items.map((s, i) => {
              const [from, to] = s.title.split('→').map(x => x.trim())
              const Icon = iconFor(from, to)
              return (
                <Reveal as="li" key={s.title} from="flip" order={i % 3} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_rgba(13,27,42,0.08)]">
                  <h3 className="flex items-center gap-3 rounded-t-2xl bg-[#172638] px-5 py-5 font-display text-lg font-bold leading-tight text-white sm:px-6 sm:text-xl">
                    {to ? <><span className="min-w-0 flex-1">{from}</span><span className="sr-only"> to </span><Plane className="h-6 w-6 shrink-0 rotate-45 fill-brand text-brand" aria-hidden="true" strokeWidth={1} /><span className="min-w-0 flex-1 text-right">{to}</span></> : s.title}
                  </h3>
                  <div className="relative flex flex-1 gap-4 border-t-2 border-dashed border-[#BFCAD6] px-5 py-6 sm:px-6">
                    <i className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-[#F3F5F9]" /><i className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-[#F3F5F9]" />
                    <Icon className="mt-0.5 h-7 w-7 shrink-0 text-[#C74C00]" strokeWidth={1.75} aria-hidden="true" />
                    <p className="text-base lg:text-[17px] leading-relaxed text-[#40526A]">{s.desc}</p>
                  </div>
                </Reveal>
              )
            })}
          </ul>
        </div>
      </section>

      {/* Areas */}
      <section className="bg-white py-16 lg:py-24" aria-labelledby="city-areas">
        <div className="section-container grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)] lg:gap-20">
          <div>
            <h2 id="city-areas" className={H2}>{areas.heading}</h2>
            <p className={`mt-4 ${LEAD}`}>{areas.sub}</p>
            <p className="mt-6 text-base lg:text-[17px] leading-relaxed text-[#40526A]">Don&apos;t see your area? <Link href="/contact" className="font-semibold text-[#B34400] underline underline-offset-4 hover:text-[#172638]">Contact us</Link> {areas.note}</p>
          </div>
          <Reveal from="right">
            <ul className="flex flex-wrap gap-2.5 sm:gap-3" role="list">
              {areas.items.map(a => (
                <li key={a} className="flex items-center gap-2.5 rounded-r-lg rounded-l-full bg-[#EDF1F6] py-2.5 pl-3 pr-4 text-[15px] font-semibold text-[#172638] sm:text-base">
                  <i className="h-3 w-3 rounded-full bg-white ring-2 ring-brand" aria-hidden="true" />{a}
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </section>

      {/* Routes: the departure board */}
      <section className="bg-[#172638] py-16 text-white lg:py-24" aria-labelledby="city-routes">
        <div className="section-container">
          <div className="max-w-2xl"><h2 id="city-routes" className={`${H2} !text-white`}>{routes.heading}</h2><p className="mt-4 text-base text-white/85 sm:text-lg">{routes.sub}</p></div>
          <ul className="mt-8 border-t border-white/20 lg:mt-10" role="list">
            {routes.items.map((r, i) => (
              <Reveal as="li" key={r.from + r.to} from="flip" order={i % 5} className="border-b border-white/20">
                <Link href="/book" aria-label={`Book ${r.from} to ${r.to}, ${r.time}`} className="group grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-1 py-4 transition-colors hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand sm:grid-cols-[1.5fr_1fr_auto] sm:px-4">
                  <span className="flex items-center gap-3 font-display text-lg font-bold sm:gap-4 sm:text-2xl">{r.from}<Plane className="h-5 w-5 shrink-0 rotate-45 fill-brand text-brand transition-transform duration-300 group-hover:translate-x-1" strokeWidth={1} />{r.to}</span>
                  <span className="row-start-2 text-[15px] text-white/85 sm:row-start-1 sm:col-start-2 sm:text-base">{r.time}</span>
                  <span className="row-span-2 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-4 py-2.5 text-[15px] lg:text-base font-semibold transition-colors group-hover:bg-brand group-hover:text-[#172638] sm:row-span-1">Book<ArrowRight className="h-4 w-4" /></span>
                </Link>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {wedding && (
        <section className="bg-[#FFE6D6]" aria-labelledby="city-wedding">
          <div className="section-container flex flex-col gap-6 py-12 lg:flex-row lg:items-center lg:justify-between lg:gap-16 lg:py-16">
            <div className="flex gap-5"><Heart className="mt-1 hidden h-10 w-10 shrink-0 text-[#C74C00] sm:block" strokeWidth={1.5} aria-hidden="true" /><div>
              <h2 id="city-wedding" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-[#172638] sm:text-4xl lg:text-[32px]">{wedding.title}</h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#33455C] sm:text-lg">{wedding.body}</p>
            </div></div>
            <Link href="/destination-weddings" className="inline-flex h-12 shrink-0 items-center justify-center gap-2 self-start rounded-xl bg-[#172638] px-6 text-base lg:text-[17px] font-semibold text-white transition-colors hover:bg-[#24384F] lg:self-auto">{wedding.link}<ArrowRight className="h-5 w-5" /></Link>
          </div>
        </section>
      )}

      <div className="bg-[#F3F5F9] pt-10 lg:pt-16"><HowItWorks {...how} /></div>
      <FaqSection faqs={faqs} heading={faqHeading} white />
      <CtaBanner title={cta.title} body={cta.body} image={image} behind="#ffffff" note="" main={{ label: 'Book Now', href: '/book' }} second={{ label: 'WhatsApp Us', href: whatsapp }} />
    </>
  )
}
