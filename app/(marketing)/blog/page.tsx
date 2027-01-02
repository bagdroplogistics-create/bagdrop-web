import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Newspaper } from 'lucide-react'
import { PageHero } from '@/components/inner/page-hero'
import { Reveal } from '@/components/inner/reveal'

export const metadata: Metadata = {
  alternates: { canonical: 'https://www.bagdrop.co/blog' },
  title: 'Blog — Bagdrop | Aviation Infrastructure & Baggage Technology',
  description: 'Insights on aviation infrastructure, digital baggage technology, and the future of travel logistics in India.',
}

const POSTS = [
  {
    slug:      'india-digital-baggage-infrastructure-layer',
    tag:       'Aviation Infrastructure',
    date:      'June 2025',
    readTime:  '6 min read',
    title:     'Building India\'s Digital Baggage Infrastructure Layer',
    excerpt:   'India\'s airports handled over 370 million passengers in FY2024. Yet the baggage journey — from check-in to destination — remains largely manual, opaque, and expensive. Bagdrop is building the infrastructure layer that changes this.',
    image:     'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=800&q=80&auto=format&fit=crop',
  },
  {
    slug:      'why-airline-excess-baggage-fees-are-broken',
    tag:       'Travel Economics',
    date:      'May 2025',
    readTime:  '4 min read',
    title:     'Why Airline Excess Baggage Fees Are Broken — And What Comes Next',
    excerpt:   'Airlines charge ₹400–800 per kg for excess baggage. A standard 10kg excess bag from Mumbai to Delhi costs more than some budget tickets. The model is broken. Here\'s how the industry is evolving.',
    image:     'https://images.unsplash.com/photo-1553413077-190dd305871c?w=800&q=80&auto=format&fit=crop',
  },
  {
    slug:      'nri-travel-india-baggage-problem',
    tag:       'NRI Travel',
    date:      'May 2025',
    readTime:  '5 min read',
    title:     'The NRI Baggage Problem: Why Flying Home Shouldn\'t Cost a Fortune',
    excerpt:   'Every year, millions of NRIs fly to India carrying gifts, clothes, and everything in between — often paying more in excess fees than the goods are worth. Bagdrop\'s door-to-door service is changing that equation.',
    image:     'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=800&q=80&auto=format&fit=crop',
  },
  {
    slug:      'destination-wedding-logistics-india',
    tag:       'Wedding Logistics',
    date:      'April 2025',
    readTime:  '5 min read',
    title:     'The Hidden Logistics Challenge Behind Every Destination Wedding',
    excerpt:   'A destination wedding in Udaipur or Goa involves hundreds of kilograms of outfits, décor, and gifts moving across multiple cities. Most families don\'t think about the logistics until something goes wrong. We do.',
    image:     'https://images.unsplash.com/photo-1519225421980-715cb0215aed?w=800&q=80&auto=format&fit=crop&crop=top',
  },
  {
    slug:      'airport-integrated-baggage-services',
    tag:       'Aviation Infrastructure',
    date:      'April 2025',
    readTime:  '7 min read',
    title:     'Airport-Integrated Baggage Services: The Next Frontier in Passenger Experience',
    excerpt:   'Global airports from Heathrow to Changi have integrated third-party baggage services into their terminals. India\'s tier-1 airports are the next frontier. Here\'s what that integration looks like and why it matters.',
    image:     'https://images.unsplash.com/photo-1521791136064-7986c2920216?w=800&q=80&auto=format&fit=crop',
  },
  {
    slug:      'student-relocation-baggage-guide',
    tag:       'Student Travel',
    date:      'March 2025',
    readTime:  '4 min read',
    title:     'Moving Cities for College? Here\'s How to Ship Your Bags Without the Stress',
    excerpt:   'Relocating from Mumbai to Pune, Delhi to Bengaluru, or any city across India for your studies? Instead of hauling bags on a train or paying excess charges, Bagdrop picks up from your home and delivers to your hostel or PG — door to door, across India.',
    image:     'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=800&q=80&auto=format&fit=crop',
  },
]

const Meta = ({ post, className = '' }: { post: (typeof POSTS)[number]; className?: string }) => (
  <p className={`flex flex-wrap gap-x-4 gap-y-1 text-[15px] lg:text-base text-[#40526A] ${className}`}><span className="font-semibold text-[#B34400]">{post.tag}</span><span>{post.date}</span><span>{post.readTime}</span></p>
)

export default function BlogPage() {
  const [featured, ...rest] = POSTS
  return (
    <div className="bg-white">
      <PageHero title={['Aviation Infrastructure', '& Travel Insights']} lead="Perspectives on the future of baggage logistics, airport technology, and smarter travel in India." image="/images/web-slider.jpg" tag={{ label: 'Bagdrop Blog', Icon: Newspaper }} crumb="Blog" overlap />

      <div className="section-container relative pb-16 lg:pb-24">
        <Link href={`/blog/${featured.slug}`} className="group relative -mt-20 grid overflow-hidden rounded-3xl bg-white shadow-[0_24px_60px_rgba(13,27,42,0.18)] focus-visible:outline focus-visible:outline-4 focus-visible:outline-brand lg:grid-cols-[1.15fr_1fr]">
          <div className="relative h-60 overflow-hidden sm:h-80 lg:h-[440px]"><Image src={featured.image} alt="" fill sizes="(max-width: 1024px) 100vw, 680px" className="object-cover transition-transform duration-700 group-hover:scale-105" /></div>
          <div className="flex flex-col justify-center p-6 sm:p-10">
            <Meta post={featured} />
            <h2 className="mt-3 font-display text-[26px] font-bold leading-[1.15] tracking-[-0.02em] text-[#172638] [text-wrap:balance] sm:text-4xl lg:text-[32px]">{featured.title}</h2>
            <p className="mt-4 text-base lg:text-[17px] leading-relaxed text-[#40526A]">{featured.excerpt}</p>
            <span className="mt-6 inline-flex items-center gap-2 text-base lg:text-[17px] font-semibold text-[#B34400]">Read more<ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" /></span>
          </div>
        </Link>

        <ul className="mt-14 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:mt-20 lg:grid-cols-6" role="list">
          {rest.map((post, i) => (
            <Reveal as="li" key={post.slug} order={i % 3} className={i < 2 ? 'lg:col-span-3' : 'lg:col-span-2'}>
              <Link href={`/blog/${post.slug}`} className="group block rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
                <div className={`relative h-52 overflow-hidden rounded-2xl bg-[#E3E9F0] ${i < 2 ? 'lg:h-72' : ''}`}><Image src={post.image} alt="" fill sizes="(max-width: 640px) 100vw, 600px" className="object-cover transition-transform duration-700 group-hover:scale-105" /></div>
                <Meta post={post} className="mt-5" />
                <h3 className="mt-2 font-display text-xl font-bold leading-snug text-[#172638] underline-offset-4 group-hover:underline sm:text-2xl">{post.title}</h3>
                <p className="mt-2 line-clamp-3 text-base lg:text-[17px] leading-relaxed text-[#40526A]">{post.excerpt}</p>
              </Link>
            </Reveal>
          ))}
        </ul>

        <div className="mt-16 border-t border-[#D5DDE6] pt-8">
          <h2 className="font-display text-xl font-bold text-[#172638] sm:text-2xl">More articles coming soon</h2>
          <p className="mt-2 max-w-2xl text-base lg:text-[17px] leading-relaxed text-[#40526A]">We publish weekly insights on aviation infrastructure, travel logistics, and the future of baggage technology in India.</p>
        </div>
      </div>
    </div>
  )
}
