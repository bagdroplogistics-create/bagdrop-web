// Opening of every inner page: photo, navy shade, the title rising line by line, and the page's own
// luggage tag hanging from the header (same object as on the home page slider). No script needed.

import Link from 'next/link'
import Image from 'next/image'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export const ACTION = 'inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 sm:h-14 sm:px-8 sm:text-lg lg:h-[52px] lg:px-7 lg:text-[17px]'
export const ACTION_MAIN = cn(ACTION, 'bg-brand text-white shadow-[0_8px_24px_rgba(255,99,0,0.3)] hover:bg-brand-hover')
export const ACTION_GLASS = cn(ACTION, 'border border-white/60 bg-white/10 text-white hover:border-white hover:bg-white/20')
export const H2 = 'font-display text-[30px] font-bold leading-[1.08] tracking-[-0.025em] text-[#172638] [text-wrap:balance] sm:text-4xl lg:text-[40px]'
export const LEAD = 'text-base leading-relaxed text-[#40526A] sm:text-lg'

interface Props {
  /** Each entry is its own line */
  title: string[]
  lead?: React.ReactNode
  image: string
  imagePos?: string
  tag?: { label: string; Icon: LucideIcon }
  /** Name of this page after "Home" */
  crumb: string
  parent?: { label: string; href: string }
  /** Buttons etc. */
  children?: React.ReactNode
  /** Room at the bottom for a card that overlaps the photo */
  overlap?: boolean
  small?: boolean
}

export function PageHero({ title, lead, image, imagePos = 'center', tag, crumb, parent, children, overlap, small }: Props) {
  return (
    <section className="relative overflow-hidden bg-[#172638]">
      <div className="hero-drift absolute inset-0" aria-hidden="true">
        <Image src={image} alt="" fill priority sizes="100vw" className="object-cover" style={{ objectPosition: imagePos }} />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(100deg,rgba(13,24,38,0.92)_0%,rgba(13,24,38,0.76)_42%,rgba(13,24,38,0.32)_78%,rgba(13,24,38,0.22)_100%)]" aria-hidden="true" />

      <div className={cn('section-container relative flex flex-col justify-center pt-28', small ? 'min-h-[300px] pb-12 sm:min-h-[340px]' : 'min-h-[440px] pb-14 sm:min-h-[500px] sm:pb-20', overlap && 'pb-28 sm:pb-36')}>
        <div className="max-w-[780px]">
          <nav aria-label="Breadcrumb">
            <ol className="mb-4 flex flex-wrap items-center gap-1.5 text-sm lg:text-[15px] text-white/85">
              <li><Link href="/" className="hover:text-white hover:underline">Home</Link></li>
              {parent && <><li aria-hidden="true"><ChevronRight className="h-4 w-4" /></li><li><Link href={parent.href} className="hover:text-white hover:underline">{parent.label}</Link></li></>}
              <li aria-hidden="true"><ChevronRight className="h-4 w-4" /></li>
              <li aria-current="page" className="font-semibold text-white">{crumb}</li>
            </ol>
          </nav>
          <h1 className={cn('font-display font-extrabold leading-[1.08] tracking-[-0.03em] text-white', small ? '[font-size:clamp(1.9rem,3.6vw,2.75rem)]' : '[font-size:clamp(2rem,4vw,3.25rem)]')}>
            {title.map((line, i) => (
              <span key={line} className="block overflow-hidden pb-[0.12em]"><span className="rise-line block [text-wrap:balance]" style={{ animationDelay: `${i * 0.1}s` }}>{line}{i < title.length - 1 ? ' ' : ''}</span></span>
            ))}
          </h1>
          {lead && <div className="mt-3 max-w-xl text-base leading-relaxed text-white/90 sm:text-lg">{lead}</div>}
          {children && <div className="mt-7 flex flex-wrap gap-3 sm:gap-4">{children}</div>}
        </div>

        {tag && (
          <div className="tag-sway absolute right-10 top-[72px] hidden origin-top xl:block" aria-hidden="true">
            <span className="mx-auto block h-24 w-[3px] bg-white/70" />
            <span className="relative flex h-[236px] w-[150px] flex-col rounded-b-xl rounded-t-[46px] bg-brand px-4 pb-5 pt-14 text-[#172638] shadow-[0_18px_40px_rgba(0,0,0,0.35)]">
              <i className="absolute left-1/2 top-4 h-5 w-5 -translate-x-1/2 rounded-full bg-[#172638] ring-4 ring-black/10" />
              <tag.Icon className="h-9 w-9" strokeWidth={1.75} />
              <b className="mt-3 font-display text-[17px] leading-tight">{tag.label}</b>
              <i className="tag-bars mt-auto h-8 w-full" />
            </span>
          </div>
        )}
      </div>
    </section>
  )
}
