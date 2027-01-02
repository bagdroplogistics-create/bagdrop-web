import type { Metadata } from 'next'
import Script from 'next/script'
import { MessageCircle } from 'lucide-react'
import { PageHero } from '@/components/inner/page-hero'
import { SideIndex } from '@/components/inner/side-index'
import { Accordion } from '@/components/inner/accordion'
import { CtaBanner } from '@/components/sections/cta-banner'

export const metadata: Metadata = {
  title: 'FAQ — Excess Baggage Delivery Service Questions Answered',
  description: 'Common questions about Bagdrop\'s excess baggage & luggage delivery service — pricing, pickup, coverage, and how much you save vs airline fees.',
  alternates: {
    canonical: 'https://www.bagdrop.co/faq',
  },
}

const FAQS = [
  {
    category: 'Booking',
    items: [
      { q: 'How far in advance do I need to book?', a: 'We recommend at least 24 hours for airport pickups and intercity. Same-day may be available in select cities — check at checkout.' },
      { q: 'Can I change or cancel my booking?', a: 'Yes. Contact us on WhatsApp to change or cancel your booking. For a full refund, cancellations must be made at least 7 days before the scheduled pick-up time — for all destinations.' },
      { q: 'How do I book for multiple people or a group?', a: 'Use our Group / Wedding booking option. You can add up to 30 bags in a single booking. For larger volumes, contact us for a custom quote.' },
    ],
  },
  {
    category: 'Pickup & Delivery',
    items: [
      { q: 'What happens on the day of pickup?', a: 'Our executive will coordinate with you.' },
      { q: 'What if I\'m not home for pickup?', a: 'You can authorize someone else to hand over your bags. Contact us in advance so we can update the booking.' },
      { q: 'Do you deliver to hotels?', a: 'Absolutely. Hotels are one of our most common delivery addresses. We coordinate with the front desk to ensure seamless handover.' },
    ],
  },
  {
    category: 'Updates & Insurance',
    items: [
      { q: 'Can I track my bag?', a: 'You receive WhatsApp and email updates at every stage — pickup confirmed, in transit, and delivered. Live bag tracking will be available soon.' },
      { q: 'What if my bag is damaged or lost?', a: 'You can buy up to ₹50,000 premium coverage at checkout for high-value items.' },
      { q: 'Is my bag safe during transit?', a: 'Your bag is sealed, photographed, and documented at pickup. We use dedicated vehicles.' },
    ],
  },
  {
    category: 'Pricing & Payment',
    items: [
      { q: 'How is pricing calculated?', a: 'Pricing depends on route, distance, number of bags, weight category, and service type. Get an instant quote on our booking page.' },
      { q: 'How much can I save vs. airline excess fees?', a: 'Most customers save 40–60% compared to airline excess baggage charges. For a bag the airline would charge ₹5,000 for, Bagdrop typically costs ₹1,500–2,500.' },
      { q: 'Do you offer GST invoices for corporate bookings?', a: 'Yes. Corporate accounts get GST invoices, monthly billing, and dedicated account management. Contact us to set up a corporate account.' },
    ],
  },
  {
    category: 'Coverage',
    items: [
      { q: 'Which cities do you operate in?', a: 'We operate in 50+ cities across India, with more cities launching soon.' },
      { q: 'Do you handle international shipments?', a: 'Not yet. We are India-domestic only. International service is on our roadmap for 2026.' },
      { q: 'Can you handle sports equipment or oversized bags?', a: 'Yes — golf bags, surfboards, bicycle boxes, strollers. Select Oversized at checkout. Weight must be under 50 kg per item.' },
    ],
  },
]

// Flatten all FAQs for the JSON-LD schema
const ALL_FAQ_ITEMS = FAQS.flatMap(section => section.items)

const idOf = (t: string) => t.toLowerCase().replace(/[^a-z]+/g, '-')
const TOPICS = FAQS.map(s => ({ id: idOf(s.category), title: s.category }))

export default function FaqPage() {
  return (
    <div className="bg-white">
      <Script
        id="schema-faq"
        type="application/ld+json"
        strategy="beforeInteractive"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            'mainEntity': ALL_FAQ_ITEMS.map(item => ({
              '@type': 'Question',
              'name': item.q,
              'acceptedAnswer': {
                '@type': 'Answer',
                'text': item.a,
              },
            })),
          }),
        }}
      />
      <PageHero title={['Frequently Asked', 'Questions']} lead="Everything you need to know about Bagdrop." image="/images/corporate-airport.jpg" imagePos="center 22%" tag={{ label: 'Help Centre', Icon: MessageCircle }} crumb="FAQ" />

      <div className="section-container grid grid-cols-[minmax(0,1fr)] gap-6 pb-16 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-20 lg:py-24">
        <SideIndex chips label="Question topics" items={TOPICS} />
        <div className="space-y-12 lg:space-y-16">
          {FAQS.map((section, i) => (
            <section key={section.category} id={idOf(section.category)} className="scroll-mt-36 lg:scroll-mt-28">
              <h2 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-[#172638] sm:text-4xl lg:text-[32px]">{section.category}</h2>
              <div className="mt-3 border-t-2 border-[#172638]"><Accordion items={section.items} firstOpen={i === 0} /></div>
            </section>
          ))}
        </div>
      </div>

      <CtaBanner title="Still have questions?" body="We're one WhatsApp away." behind="#ffffff" note="" main={{ label: 'WhatsApp Us', href: 'https://wa.me/916357115711' }} second={{ label: 'Send a Message', href: '/contact' }} />
    </div>
  )
}
