import Link from 'next/link'
import { cn } from '@/lib/utils'
import { BagdropLogo } from '@/components/ui/logo'
import { FOOTER_LINKS, SOCIAL_LINKS } from './footer'

// Compact footer for the redesigned pages. Same destinations as the full footer: long lists run in
// two columns, the repeated "Contact Us" and "Operating in" line are dropped, legal links sit at the bottom.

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
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <ul className={cn('mt-2 gap-x-6 text-sm', wide ? 'columns-2' : 'max-sm:columns-2')} role="list">
        {links.map(l => <li key={l.label} className="break-inside-avoid"><Item link={l} className="inline-block py-1.5 leading-5 lg:py-1" /></li>)}
      </ul>
    </div>
  )
}

export function FooterMinimal() {
  return (
    <footer className="bg-[#172638]" aria-label="Site footer">
      <div className="section-container pb-5 pt-9">
        <div className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-[220px_1.5fr_1.1fr_0.7fr]">
          <div>
            <Link href="/" aria-label="Bagdrop — Home" className="inline-block"><BagdropLogo variant="light" /></Link>
            <p className="mt-2 text-sm leading-relaxed text-white/75">The Baggage Infrastructure Layer for Modern Travel.</p>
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
        <div className="mt-7 flex flex-col gap-2 border-t border-white/15 pt-4 text-[13px] sm:flex-row sm:items-center sm:justify-between">
          <p className="text-white/75">© {new Date().getFullYear()} Bagdrop Logistics Solutions Pvt. Ltd. All rights reserved.</p>
          <ul className="flex flex-wrap gap-x-5" role="list">{LEGAL.map(l => <li key={l.label}><Item link={l} className="inline-block py-1" /></li>)}</ul>
        </div>
      </div>
    </footer>
  )
}
