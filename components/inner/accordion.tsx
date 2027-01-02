'use client'

// Questions and answers. Closed answers stay in the page for search engines; they are only folded away.
import * as React from 'react'
import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Accordion({ items, firstOpen = false }: { items: { q: string; a: string }[]; firstOpen?: boolean }) {
  const [open, setOpen] = React.useState<number | null>(firstOpen ? 0 : null)
  const id = React.useId()
  return (
    <div>
      {items.map((f, i) => {
        const on = open === i
        return (
          <div key={f.q} className="border-b border-[#BFCAD6]">
            <h3>
              <button type="button" id={`${id}q${i}`} aria-expanded={on} aria-controls={`${id}a${i}`} onClick={() => setOpen(on ? null : i)} className="group flex w-full items-center justify-between gap-6 py-5 text-left font-display text-[17px] font-semibold leading-snug text-[#172638] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:text-[19px]">
                {f.q}
                <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-[background-color,transform] duration-300', on ? 'rotate-45 bg-brand' : 'bg-[#E3E9F0] group-hover:bg-[#FFD9C2]')}><Plus className="h-5 w-5" /></span>
              </button>
            </h3>
            <div id={`${id}a${i}`} role="region" aria-labelledby={`${id}q${i}`} className={cn('grid transition-[grid-template-rows,visibility] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none', on ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]')}>
              <div className="overflow-hidden"><p className="max-w-[62ch] pb-6 text-base lg:text-[17px] leading-relaxed text-[#33455C]">{f.a}</p></div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
