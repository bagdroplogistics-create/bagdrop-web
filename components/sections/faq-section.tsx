'use client'

// Information desk: a hanging wayfinding sign points to the other ways to get help.

import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowUpRight, MessageCircle, Phone } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Accordion } from '@/components/inner/accordion'

const FAQS = [
  {
    question: 'How far in advance do I need to book?',
    answer:
      'We recommend booking at least 24 hours in advance for airport pickups and intercity deliveries. Same-day service may be available in select cities — check at checkout.',
  },
  {
    question: 'What happens if my bag is damaged or lost?',
    answer:
      'Every Bagdrop delivery includes standard insurance coverage. If anything happens to your bag, we initiate a claim immediately. You can also buy up to ₹50,000 premium coverage at checkout for high-value items.',
  },
  {
    question: 'Which cities do you currently operate in?',
    answer:
      'We operate in 50+ cities across India, with more cities launching soon.',
  },
  {
    question: 'How will I know the status of my bag?',
    answer:
      'You receive WhatsApp and email updates at every stage — pickup confirmed, in transit, and out for delivery. Our team is also reachable on WhatsApp for any real-time updates.',
  },
  {
    question: 'What types of bags can you handle?',
    answer:
      'We handle cabin bags, medium and large suitcases, oversized luggage, sports equipment (duffel bags, golf bags) and wedding garments. Prohibited items follow standard logistics regulations. When in doubt, contact us on WhatsApp.',
  },
  {
    question: 'Is there a weight limit per bag?',
    answer:
      'Standard bags up to 32 kg are covered under normal pricing. Bags between 32–50 kg fall under our Oversized category. For heavier items or commercial shipments contact us for a custom quote.',
  },
]

const HOME_FAQS = FAQS.map(f => ({ q: f.question, a: f.answer }))

const HELP = 'flex items-center gap-4 px-6 py-4 font-display text-base font-semibold sm:text-lg text-white transition-colors hover:bg-brand hover:text-[#172638] focus-visible:bg-brand focus-visible:text-[#172638] focus-visible:outline-none'

export function FaqSection({ faqs = HOME_FAQS, heading = 'Common questions', white }: { faqs?: { q: string; a: string }[]; heading?: string; white?: boolean } = {}) {
  return (
    <section className={cn('overflow-x-clip', white ? 'bg-white' : 'bg-[#F3F5F9]')} aria-labelledby="faq-heading">
      <div className="section-container grid gap-10 pb-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)] lg:gap-16 lg:pb-28">
        <motion.div className="origin-top lg:sticky lg:top-[72px] lg:self-start" initial={{ rotate: -5 }} whileInView={{ rotate: [-5, 3, -1.6, 0.7, 0] }} viewport={{ once: true }} transition={{ duration: 2.4, ease: 'easeOut' }}>
          <span className="mx-auto flex h-16 w-3/5 justify-between lg:h-24" aria-hidden="true"><i className="w-1 bg-[#172638]" /><i className="w-1 bg-[#172638]" /></span>
          <div className="overflow-hidden rounded-2xl bg-[#172638]">
            <div className="px-6 pb-6 pt-7">
              <h2 id="faq-heading" className="font-display text-[28px] font-bold sm:text-3xl leading-[1.08] tracking-[-0.025em] text-white">{heading}</h2>
              <p className="mt-3 text-base text-white sm:text-lg">Can&apos;t find what you need?</p>
            </div>
            <div className="divide-y divide-white/20 border-t border-white/20">
              <Link href="/faq" className={HELP}><ArrowUpRight className="h-6 w-6" />See all FAQs</Link>
              <Link href="/contact" className={HELP}><Phone className="h-6 w-6" />Contact us</Link>
              <a href="https://wa.me/916357115711" target="_blank" rel="noopener noreferrer" className={HELP}><MessageCircle className="h-6 w-6" />WhatsApp us</a>
            </div>
          </div>
        </motion.div>

        <div className="lg:pt-24"><Accordion items={faqs} firstOpen /></div>
      </div>
    </section>
  )
}
