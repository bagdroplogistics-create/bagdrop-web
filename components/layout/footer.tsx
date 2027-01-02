import Link from 'next/link'
import { Instagram, Linkedin } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BagdropLogo } from '@/components/ui/logo'

// Facebook SVG (lucide doesn't include it)
function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  )
}

const FOOTER_LINKS = {
  Services: [
    { label: 'Airport Delivery',     href: '/airport-delivery' },
    { label: 'Door-to-Door',         href: '/door-to-door' },
    { label: 'Destination Weddings', href: '/destination-weddings' },
    { label: 'Student Relocation',   href: '/student-relocation' },
    { label: 'Corporate Travel',     href: '/corporate-travel' },
    { label: 'Excess Baggage',       href: '/excess-baggage' },
    { label: 'Home Baggage Drop',    href: '/home-baggage-drop' },
    { label: 'Baggage Pickup',       href: '/baggage-pickup-service' },
    { label: 'Airport Baggage Services', href: '/airport-baggage-services' },
  ],
  Locations: [
    { label: 'Mumbai',    href: '/mumbai' },
    { label: 'Delhi',     href: '/delhi' },
    { label: 'Ahmedabad', href: '/ahmedabad' },
    { label: 'Vadodara',  href: '/vadodara' },
    { label: 'Goa',       href: '/goa' },
    { label: 'Gujarat',   href: '/door-to-door' },
    { label: 'Rajasthan', href: '/door-to-door' },
    { label: 'Hyderabad', href: '/door-to-door' },
    { label: 'Bangalore', href: '/door-to-door' },
  ],
  Company: [
    { label: 'About Bagdrop', href: '/about' },
    { label: 'Contact Us',    href: '/contact' },
    { label: 'Blog',          href: '/blog' },
  ],
  Support: [
    { label: 'Contact Us',    href: '/contact' },
    { label: 'FAQ',           href: '/faq' },
    { label: 'WhatsApp Us',   href: 'https://wa.me/916357115711', external: true },
    { label: 'Refund Policy', href: '/refund-policy' },
  ],
  Legal: [
    { label: 'Privacy Policy',   href: '/privacy' },
    { label: 'Terms of Service', href: '/terms' },
  ],
}

const SOCIAL_LINKS = [
  { label: 'Instagram', href: 'https://www.instagram.com/bagdropofficial', Icon: Instagram },
  { label: 'Facebook',  href: 'https://www.facebook.com/profile.php?id=61579334791456', Icon: FacebookIcon },
  { label: 'LinkedIn',  href: 'https://www.linkedin.com/in/adizworld/', Icon: Linkedin },
]

// Site footer, used on every public page. Long lists run in two columns; the legal links sit at the
// bottom left, clear of the floating WhatsApp button.

type FooterLink = { label: string; href: string; external?: boolean }

const support: FooterLink[] = FOOTER_LINKS.Support.filter(l => l.label !== 'Refund Policy')
const COMPANY: FooterLink[] = [...FOOTER_LINKS.Company.filter(l => l.label !== 'Contact Us'), ...support]
const LEGAL: FooterLink[] = [...FOOTER_LINKS.Legal, ...FOOTER_LINKS.Support.filter(l => l.label === 'Refund Policy')]

const LINK = 'rounded text-white/75 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-0'

function Item({ link, className }: { link: FooterLink; className?: string }) {
  return link.external
    ? <a href={link.href} target="_blank" rel="noopener noreferrer" className={cn(LINK, className)}>{link.label}</a>
    : <Link href={link.href} className={cn(LINK, className)}>{link.label}</Link>
}

function Group({ title, links, wide }: { title: string; links: FooterLink[]; wide?: boolean }) {
  return (
    <div>
      <h3 className="text-sm lg:text-[15px] font-semibold text-white">{title}</h3>
      <ul className={cn('mt-2 gap-x-6 text-sm lg:text-[15px]', wide ? 'columns-2' : 'max-sm:columns-2')} role="list">
        {links.map(l => <li key={l.label} className="break-inside-avoid"><Item link={l} className="inline-block py-1.5 leading-5 lg:py-1" /></li>)}
      </ul>
    </div>
  )
}

export function Footer() {
  return (
    <footer className="bg-[#172638]" aria-label="Site footer">
      <div className="section-container pb-5 pt-9">
        <div className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-[220px_1.5fr_1.1fr_0.7fr]">
          <div>
            <Link href="/" aria-label="Bagdrop — Home" className="inline-block"><BagdropLogo variant="light" /></Link>
            <p className="mt-2 text-sm lg:text-[15px] leading-relaxed text-white/75">The Baggage Infrastructure Layer for Modern Travel.</p>
            <div className="-ml-2.5 mt-2 flex">
              {SOCIAL_LINKS.map(({ label, href, Icon }) => (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={cn(LINK, 'flex h-10 w-10 items-center justify-center')}><Icon className="h-[18px] w-[18px]" /></a>
              ))}
            </div>
          </div>
          <Group title="Services" links={FOOTER_LINKS.Services} wide />
          <Group title="Locations" links={FOOTER_LINKS.Locations} wide />
          <Group title="Company" links={COMPANY} />
        </div>
        <div className="mt-7 flex flex-col gap-2 border-t border-white/15 pt-4 text-[13px] lg:text-sm lg:flex-row lg:items-center lg:gap-x-8">
          <p className="text-white/75">© {new Date().getFullYear()} Bagdrop Logistics Solutions Pvt. Ltd. All rights reserved.</p>
          <ul className="flex flex-wrap gap-x-5" role="list">{LEGAL.map(l => <li key={l.label}><Item link={l} className="inline-block py-1" /></li>)}</ul>
        </div>
      </div>
    </footer>
  )
}
