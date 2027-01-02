'use client'

import * as React from 'react'
import Image from 'next/image'
import { Mail, Phone, MessageCircle, MapPin, Clock, Send, CheckCircle2 } from 'lucide-react'
import { H2, PageHero } from '@/components/inner/page-hero'
import { Reveal } from '@/components/inner/reveal'
import { TITLE_OPTIONS, DEFAULT_TITLE } from '@/lib/constants'

const FIELD = 'mt-1.5 block h-12 w-full rounded-xl border border-[#BFCAD6] bg-white px-4 text-base lg:text-[17px] text-[#172638] placeholder:text-[#6B7B8F] focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15'
const LABEL = 'block text-[15px] lg:text-base font-semibold text-[#172638]'
const WHATSAPP = [['919624516661', '+91 96245 16661'], ['916357115711', '+91 63 5711 5711'], ['916357335733', '+91 63 5733 5733']]
const OFFICES = [
  { city: 'Vadodara', head: true, address: ['302, 3rd Floor, Ananta Stallion, Gotri Sevasi Road,', 'Gotri, Vadodara – 391101'], phones: [['+919624516661', '+91 96245 16661']] },
  { city: 'Goa', address: ['Shop No 18, Ground Floor, Models Millienium Vistas,', 'Caranzalem Panaji, Goa'], phones: [['+919624516665', '+91 96245 16665'], ['+919023113014', '+91 90231 13014']] },
  { city: 'Mumbai', address: ['Shop no 1/B, S.L.Matkar Marg, Opp Orbit Tower,', 'Near Dipanker Building, Prabhadevi (West),', 'Mumbai – 400025'], phones: [['+919624516662', '+91 96245 16662']] },
]

export default function ContactClient() {
  const [form, setForm]           = React.useState({ title: DEFAULT_TITLE as string, name: '', email: '', phone: '', subject: '', message: '' })
  const [loading, setLoading]     = React.useState(false)
  const [submitted, setSubmitted] = React.useState(false)
  const [error, setError]         = React.useState('')
  const [hp, setHp]               = React.useState('')          // honeypot
  const loadTs                    = React.useRef(Date.now())    // page-load timestamp

  function update(field: string, value: string) {
    setForm(prev => ({ ...prev, [field]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, _hp: hp, _ts: loadTs.current }),
      })
      if (res.ok) { setSubmitted(true) }
      else { setError('Something went wrong. Please WhatsApp us directly.') }
    } catch {
      setError('Network error. Please try WhatsApp.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-[#F3F5F9]">
      <PageHero title={["We're here to help"]} lead="Questions, quotes, partnerships, or just want to say hi — we respond fast." image="/images/corporate-airport.jpg" imagePos="center 22%" tag={{ label: 'Get in Touch', Icon: Phone }} crumb="Contact" overlap />

      <div className="section-container relative -mt-16 sm:-mt-24">
        <div className="grid overflow-hidden rounded-3xl bg-white shadow-[0_24px_60px_rgba(13,27,42,0.18)] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">

          {/* Message form */}
          <div className="p-5 sm:p-10 lg:p-12">
            {submitted ? (
              <div role="status" className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
                <CheckCircle2 className="h-16 w-16 text-[#157F4A]" strokeWidth={1.5} />
                <h2 className="mt-4 font-display text-3xl font-bold text-[#172638]">Message Sent!</h2>
                <p className="mt-2 text-base text-[#40526A] sm:text-lg">{"Our team will contact you shortly."}</p>
                <button
                  onClick={() => { setSubmitted(false); setForm({ title: DEFAULT_TITLE, name: '', email: '', phone: '', subject: '', message: '' }) }}
                  className="mt-6 text-base lg:text-[17px] font-semibold text-[#B34400] underline underline-offset-4"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <>
                <h2 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-[#172638] sm:text-4xl lg:text-[32px]">Send us a message</h2>
                <form onSubmit={handleSubmit} className="mt-6 space-y-5 sm:mt-8">
                  {/* Honeypot — hidden from humans, bots fill it automatically */}
                  <div style={{ position: 'absolute', left: '-9999px', top: '-9999px' }} aria-hidden="true">
                    <input
                      type="text" name="website" tabIndex={-1} autoComplete="off"
                      value={hp} onChange={e => setHp(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-5 sm:grid-cols-[100px_minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-4">
                    <label className={LABEL}>Title *
                      <select required value={form.title} onChange={e => update('title', e.target.value)} className={FIELD}>
                        {TITLE_OPTIONS.map(t => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                    <label className={LABEL}>Name *
                      <input type="text" required autoComplete="name" value={form.name} onChange={e => update('name', e.target.value)} placeholder="Your name" className={FIELD} />
                    </label>
                    <label className={`${LABEL} col-span-2 sm:col-span-1`}>Phone *
                      <input type="tel" required autoComplete="tel" value={form.phone} onChange={e => update('phone', e.target.value)} placeholder="+91 98765 43210" className={FIELD} />
                    </label>
                  </div>
                  <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
                    <label className={LABEL}>Email *
                      <input type="email" required autoComplete="email" value={form.email} onChange={e => update('email', e.target.value)} placeholder="you@example.com" className={FIELD} />
                    </label>
                    <label className={LABEL}>Subject
                      <select value={form.subject} onChange={e => update('subject', e.target.value)} className={FIELD}>
                        <option value="">Select a topic</option>
                        <option value="Booking Inquiry">Booking Inquiry</option>
                        <option value="Get a Quote">Get a Quote</option>
                        <option value="Partnership">Airport / Hotel Partnership</option>
                        <option value="Corporate">Corporate Account</option>
                        <option value="Support">Support / Complaint</option>
                        <option value="Other">Other</option>
                      </select>
                    </label>
                  </div>
                  <label className={LABEL}>Message *
                    <textarea required rows={5} value={form.message} onChange={e => update('message', e.target.value)} placeholder="Tell us how we can help..." className={`${FIELD} !h-auto resize-none py-3`} />
                  </label>
                  {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base lg:text-[17px] text-red-700">{error}</p>}
                  <button type="submit" disabled={loading} className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand text-lg font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 disabled:opacity-50">
                    <Send className="h-5 w-5" />
                    {loading ? 'Sending...' : 'Send Message'}
                  </button>
                  <p className="text-center text-[15px] lg:text-base text-[#40526A]">Or WhatsApp us for an instant reply</p>
                </form>
              </>
            )}
          </div>

          {/* Direct lines */}
          <div className="bg-[#172638] p-5 text-white sm:p-10 lg:p-12">
            <h2 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-white sm:text-3xl">Contact us directly</h2>
            <div className="mt-6 divide-y divide-white/20 border-t border-white/20">
              <div className="py-6">
                <h3 className="flex items-center gap-2.5 text-lg font-semibold text-white"><MessageCircle className="h-5 w-5 text-brand" />WhatsApp</h3>
                <p className="mt-1 text-[15px] lg:text-base text-white/85">Fastest response — reply within 15 min</p>
                <ul className="mt-2" role="list">{WHATSAPP.map(([n, show]) => <li key={n}><a href={`https://wa.me/${n}`} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 font-display text-xl font-bold underline-offset-4 hover:text-brand hover:underline">{show}</a></li>)}</ul>
              </div>
              <div className="py-6">
                <h3 className="flex items-center gap-2.5 text-lg font-semibold text-white"><Mail className="h-5 w-5 text-brand" />Email</h3>
                <a href="mailto:info@bagdrop.co" className="mt-1 inline-block py-1 font-display text-xl font-bold underline-offset-4 hover:text-brand hover:underline">info@bagdrop.co</a>
                <p className="text-[15px] lg:text-base text-white/85">For booking inquiries and quotes</p>
              </div>
              <div className="py-6 lg:pb-0">
                <h3 className="flex items-center gap-2.5 text-lg font-semibold text-white"><Clock className="h-5 w-5 text-brand" />Business Hours</h3>
                <p className="mt-2 text-base lg:text-[17px] leading-relaxed">Monday – Saturday: 8:00 AM – 8:00 PM IST<br />Sunday: 10:00 AM – 5:00 PM IST</p>
                <p className="mt-2 text-[15px] lg:text-base text-white/85">WhatsApp support available 24/7 for urgent queries</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Offices */}
      <section className="section-container py-16 lg:py-24" aria-labelledby="offices">
        <h2 id="offices" className={H2}>Our Offices</h2>
        <ul className="mt-8 grid gap-5 lg:mt-10 lg:grid-cols-3" role="list">
          {OFFICES.map((o, i) => (
            <Reveal as="li" key={o.city} from="flip" order={i} className="flex flex-col rounded-2xl bg-white p-6 shadow-[0_10px_30px_rgba(13,27,42,0.08)] sm:p-7">
              <h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-2xl font-bold text-[#172638]"><MapPin className="h-6 w-6 text-[#C74C00]" />{o.city}{o.head && <span className="rounded-full bg-[#FFE6D6] px-3 py-1 font-sans text-sm lg:text-[15px] font-semibold text-[#8F3600]">Head Office</span>}</h3>
              <address className="mt-3 flex-1 text-base lg:text-[17px] not-italic leading-relaxed text-[#40526A]">{o.address.map(l => <span key={l} className="block">{l}</span>)}</address>
              <div className="mt-4 border-t-2 border-dashed border-[#BFCAD6] pt-3">{o.phones.map(([tel, show]) => <a key={tel} href={`tel:${tel}`} className="flex items-center gap-2.5 py-1.5 text-lg font-semibold text-[#172638] hover:text-[#B34400] hover:underline"><Phone className="h-5 w-5 text-[#C74C00]" />{show}</a>)}</div>
            </Reveal>
          ))}
        </ul>
      </section>

      {/* Sky Bird Travel & Tours — Exclusive GSA USA */}
      <section className="bg-white" aria-labelledby="skybird">
        <div className="section-container grid items-center gap-8 py-16 lg:grid-cols-2 lg:gap-20 lg:py-24">
          <Reveal from="left" className="relative h-[240px] overflow-hidden rounded-[120px] border-[10px] border-[#E3E9F0] shadow-[0_20px_44px_rgba(13,27,42,0.16)] sm:h-[360px] sm:rounded-[180px] sm:border-[14px]">
            <Image src="/images/web-slider.jpg" alt="" fill sizes="(max-width: 1024px) 100vw, 600px" className="object-cover object-[70%_center]" />
          </Reveal>
          <div>
            <h2 id="skybird" className={H2}>Sky Bird Travel &amp; Tours</h2>
            <p className="mt-3 text-base font-semibold text-[#B34400] sm:text-lg">Exclusive GSA — USA. Official US Partner for Bagdrop</p>
            <p className="mt-4 max-w-[54ch] text-base leading-relaxed text-[#40526A] sm:text-lg">NRIs and travellers flying from the USA can reach Bagdrop through our exclusive US partner, Sky Bird Travel &amp; Tours.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="tel:+18887592473" className="inline-flex h-12 items-center gap-2.5 rounded-xl bg-[#172638] px-5 text-base lg:text-[17px] font-semibold text-white hover:bg-[#24384F]"><Phone className="h-5 w-5" />+1 888 759 2473</a>
              <a href="mailto:res@skybirdtravel.com" className="inline-flex h-12 items-center gap-2.5 rounded-xl border border-[#8A9BAF] px-5 text-base lg:text-[17px] font-semibold text-[#172638] hover:border-[#172638] hover:bg-[#F3F5F9]"><Mail className="h-5 w-5" />res@skybirdtravel.com</a>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
