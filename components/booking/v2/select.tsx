'use client'

// Styled dropdown used across the redesigned form (cities, times, event type).
// Keyboard: arrows, Home/End, type to jump, Enter to choose, Esc to close.

import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
  id?: string
  value: string
  onChange: (v: string) => void
  options: readonly { value: string; label: string }[]
  placeholder: string
  'aria-label'?: string
  className?: string
}

export function Select({ id, value, onChange, options, placeholder, className, ...aria }: Props) {
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const [at, setAt] = useState(0)
  const wrap = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const typed = useRef({ text: '', time: 0 })
  const current = options.find(o => o.value === value)

  function show() {
    const r = trigger.current!.getBoundingClientRect()
    const below = window.innerHeight - r.bottom
    setUp(below < 300 && r.top - 72 > below)
    setAt(Math.max(0, options.findIndex(o => o.value === value)))
    setOpen(true)
  }
  function close() { setOpen(false); trigger.current?.focus() }
  function choose(i: number) { const o = options[i]; close(); if (o) onChange(o.value) }

  useEffect(() => {
    if (!open) return
    list.current?.focus({ preventScroll: true })
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  useEffect(() => { // keep the active row visible without moving the page
    const ul = list.current, li = ul?.children[at] as HTMLElement | undefined
    if (!open || !ul || !li) return
    if (li.offsetTop < ul.scrollTop) ul.scrollTop = li.offsetTop - 6
    else if (li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop + li.offsetHeight - ul.clientHeight + 6
  }, [open, at])

  function onKey(e: React.KeyboardEvent) {
    const last = options.length - 1
    if (e.key === 'ArrowDown') setAt(i => Math.min(last, i + 1))
    else if (e.key === 'ArrowUp') setAt(i => Math.max(0, i - 1))
    else if (e.key === 'Home') setAt(0)
    else if (e.key === 'End') setAt(last)
    else if (e.key === 'Enter') choose(at)
    else if (e.key === 'Escape') close()
    else if (e.key === 'Tab') { setOpen(false); return }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const now = Date.now()
      typed.current = { text: (now - typed.current.time > 700 ? '' : typed.current.text) + e.key.toLowerCase(), time: now }
      const hit = options.findIndex(o => o.label.toLowerCase().startsWith(typed.current.text))
      if (hit >= 0) setAt(hit)
    } else return
    e.preventDefault()
  }

  return (
    <div ref={wrap} className="relative" data-menu={open || undefined}>
      <button ref={trigger} id={id} type="button" aria-haspopup="listbox" aria-expanded={open} {...aria}
        onClick={() => (open ? close() : show())}
        onKeyDown={e => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); show() } }}
        className={cn('flex w-full items-center justify-between gap-2 text-left', className, !current && 'font-normal text-slate-500')}>
        <span className="truncate">{current?.label ?? placeholder}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200', open && 'rotate-180')} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul ref={list} role="listbox" tabIndex={-1} aria-label={aria['aria-label'] ?? placeholder} aria-activedescendant={`${uid}-${at}`} onKeyDown={onKey}
            initial={{ opacity: 0, y: up ? 6 : -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
            className={cn('absolute left-0 right-0 z-30 max-h-72 min-w-[168px] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_16px_40px_rgba(13,27,42,0.2)] !outline-none focus-visible:!ring-0', up ? 'bottom-full mb-2' : 'top-full mt-2')}>
            {options.map((o, i) => (
              <li key={o.value} id={`${uid}-${i}`} role="option" aria-selected={o.value === value} onMouseMove={() => setAt(i)} onClick={() => choose(i)}
                className={cn('flex h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-4 text-[15px] sm:h-10',
                  i === at && 'bg-slate-100', o.value === value ? 'font-semibold text-brand-dark' : 'text-[#172638]')}>
                <span className="truncate">{o.label}</span>
                {o.value === value && <Check className="h-4 w-4 shrink-0 text-brand" strokeWidth={2.5} />}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
