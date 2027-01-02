import Link from 'next/link'
import Image from 'next/image'
import Script from 'next/script'
import { ArrowRight, Check } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { ACTION_GLASS, ACTION_MAIN, H2, PageHero } from '@/components/inner/page-hero'
import { Reveal } from '@/components/inner/reveal'
import { HowItWorks } from '@/components/sections/how-it-works'
import { FaqSection } from '@/components/sections/faq-section'
import { CtaBanner } from '@/components/sections/cta-banner'

interface Step  { number: string; title: string; desc: string }
interface Benefit { title: string; desc: string }
interface FAQ    { q: string; a: string }

export interface ServicePageProps {
  badge:       string
  headline:    string
  subheadline: string
  heroImage:   string
  heroImagePos?: string
  icon:        LucideIcon
  benefits:    Benefit[]
  steps:       Step[]
  faqs:        FAQ[]
  ctaHeadline: string
  ctaBody:     string
  bookHref?:   string
  /** URL slug, e.g. "excess-baggage". Enables breadcrumb nav + schema. */
  slug?:       string
}

export function ServicePage({
  badge, headline, subheadline, heroImage, heroImagePos = 'center', icon,
  benefits, steps, faqs, ctaHeadline, ctaBody, bookHref = '/book', slug,
}: ServicePageProps) {
  const pageUrl = slug ? `https://www.bagdrop.co/${slug}` : null

  const breadcrumbSchema = pageUrl ? {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    'itemListElement': [
      { '@type': 'ListItem', 'position': 1, 'name': 'Home',     'item': 'https://www.bagdrop.co' },
      { '@type': 'ListItem', 'position': 2, 'name': badge,      'item': pageUrl },
    ],
  } : null

  return (
    <div className="bg-white">

      {/* BreadcrumbList JSON-LD */}
      {breadcrumbSchema && (
        <Script
          id={`schema-breadcrumb-${slug}`}
          type="application/ld+json"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
        />
      )}

      {/* FAQPage JSON-LD — enables Google rich results (expandable Q&A in search) */}
      {faqs.length > 0 && (
        <Script
          id={`schema-faq-${slug ?? 'page'}`}
          type="application/ld+json"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              'mainEntity': faqs.map(faq => ({
                '@type': 'Question',
                'name': faq.q,
                'acceptedAnswer': { '@type': 'Answer', 'text': faq.a },
              })),
            }),
          }}
        />
      )}

      <PageHero title={[headline]} lead={subheadline} image={heroImage} imagePos={heroImagePos} tag={{ label: badge, Icon: icon }} crumb={badge} parent={{ label: 'Services', href: '/services' }}>
        <Link href={bookHref} className={ACTION_MAIN}>Book Now<ArrowRight className="h-5 w-5" /></Link>
        <Link href="/contact" className={ACTION_GLASS}>Get a Quote</Link>
      </PageHero>

      {/* Benefits: the service seen through an aircraft window, next to a plain checklist */}
      <section className="section-container grid gap-10 py-16 sm:py-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)] lg:gap-20 lg:py-28" aria-labelledby="benefits-heading">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2 id="benefits-heading" className={H2}>Built for this journey</h2>
          <Reveal from="left" className="mt-8 hidden lg:block">
            <div className="window-float relative mx-auto h-[400px] w-[280px] overflow-hidden rounded-[140px] border-[14px] border-[#E3E9F0] shadow-[inset_0_0_0_4px_#fff,0_24px_50px_rgba(13,27,42,0.18)]">
              <Image src={heroImage} alt="" fill sizes="280px" className="object-cover" style={{ objectPosition: heroImagePos }} />
            </div>
          </Reveal>
        </div>
        <ul className="divide-y divide-[#D5DDE6] border-y border-[#D5DDE6]" role="list">
          {benefits.map((b, i) => (
            <Reveal as="li" key={b.title} from="right" order={i % 3} className="group flex gap-4 py-6 sm:gap-6 sm:py-7">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFE6D6] text-[#172638] transition-colors duration-300 group-hover:bg-brand"><Check className="h-5 w-5" strokeWidth={2.5} /></span>
              <div>
                <h3 className="font-display text-xl font-bold text-[#172638] sm:text-[22px]">{b.title}</h3>
                <p className="mt-1.5 max-w-[60ch] text-base lg:text-[17px] leading-relaxed text-[#40526A]">{b.desc}</p>
              </div>
            </Reveal>
          ))}
        </ul>
      </section>

      <HowItWorks heading="How it works" steps={steps} />
      <FaqSection faqs={faqs} white />
      <CtaBanner title={ctaHeadline} body={ctaBody} image={heroImage} behind="#ffffff" note="" main={{ label: 'Book Now', href: bookHref }} second={{ label: 'Get a Quote', href: '/contact' }} />
    </div>
  )
}
