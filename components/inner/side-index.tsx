'use client'

// List of the sections on a long page; the one being read is marked.
import * as React from 'react'
import { cn } from '@/lib/utils'

export function SideIndex({ items, label, chips }: { items: { id: string; title: string }[]; label: string; /** Phone: a row of buttons instead of nothing */ chips?: boolean }) {
  const [now, setNow] = React.useState(items[0]?.id)
  const row = React.useRef<HTMLUListElement>(null)
  React.useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && setNow(e.target.id)), { rootMargin: '-25% 0px -65% 0px' })
    items.forEach(i => { const el = document.getElementById(i.id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [items])
  React.useEffect(() => {
    const ul = row.current, a = ul?.querySelector<HTMLElement>('[aria-current]')
    if (ul && a && ul.scrollWidth > ul.clientWidth) ul.scrollTo({ left: a.offsetLeft - ul.offsetLeft - 20, behavior: 'smooth' })
  }, [now])
  return (
    <nav aria-label={label} className={cn('lg:sticky lg:top-28 lg:self-start', chips ? 'sticky top-16 z-20 -mx-4 bg-white sm:-mx-6 lg:mx-0' : 'hidden lg:block')}>
      <ul ref={row} className={cn('lg:block lg:border-l-2 lg:border-[#D5DDE6]', chips && 'flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none] sm:px-6 lg:p-0')}>
        {items.map(i => {
          const on = now === i.id
          return (
            <li key={i.id} className="shrink-0">
              <a href={`#${i.id}`} aria-current={on ? 'true' : undefined} className={cn('block rounded-full px-4 py-2 text-[15px] font-semibold transition-colors lg:-ml-0.5 lg:rounded-none lg:border-l-2 lg:bg-transparent lg:py-2 lg:pl-5 lg:text-base',
                on ? 'bg-[#172638] text-white lg:border-brand lg:text-[#172638]' : 'bg-[#EDF1F6] text-[#40526A] hover:text-[#172638] lg:border-transparent')}>{i.title}</a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
