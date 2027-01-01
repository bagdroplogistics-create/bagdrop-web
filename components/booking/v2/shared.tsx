'use client'

// Shared building blocks for the redesigned booking journey (presentation only).

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plane } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COVERAGE_CITIES, BOOKING_LOCATIONS } from '@/lib/constants'
import { TIME_OPTIONS } from '@/lib/time-options'
import type { BookingState } from '@/lib/booking-types'

export interface StepProps {
  state:    BookingState
  onChange: (patch: Partial<BookingState>) => void
}

/** Earliest selectable date = tomorrow (same rule as the live form). */
export function minDate(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toISOString().split('T')[0]
}

export const cityLabel = (id: string | null): string =>
  BOOKING_LOCATIONS.find(c => c.id === id)?.label ?? COVERAGE_CITIES.find(c => c.id === id)?.label ?? id ?? ''
export const timeLabel = (v: string | null): string => TIME_OPTIONS.find(t => t.value === v)?.label ?? v ?? ''
/** '18:05' → '06:05 PM' for any minute (TIME_OPTIONS only has half hours). */
export function timeText(v: string): string {
  const [h, m] = v.split(':').map(Number)
  return v ? `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : ''
}
export const longDate = (v: string): string =>
  v ? new Date(v + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''

export const LABEL = 'block text-[13px] font-semibold text-[#172638]'
export const HINT = 'text-[13px] leading-snug text-slate-600'
export const INPUT = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-4 text-base sm:text-[15px] text-[#172638] placeholder:text-slate-500 transition-colors hover:border-slate-400 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15'

export function Heading({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <div>
      <h2 className="text-balance font-display text-xl font-bold leading-7 tracking-tight text-[#172638] sm:text-2xl sm:leading-8">{children}</h2>
      {sub && <p className="mt-1 text-sm text-slate-600">{sub}</p>}
    </div>
  )
}
export function Req() { return <span className="text-brand"> *</span> }
export function Opt() { return <span className="ml-1.5 text-xs font-normal text-slate-600">(optional)</span> }

export function Address({ id, label, placeholder, value, onChange }: { id: string; label: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={LABEL}>{label}<Req /></label>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-brand" strokeWidth={1.75} />
        <input id={id} type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-required className={cn(INPUT, 'pl-11')} />
      </div>
    </div>
  )
}

/** Dashed flight path. The plane flies to the middle once both ends are set. Decorative. */
export function RouteLine({ ready = true }: { ready?: boolean }) {
  const duration = useReducedMotion() ? 0 : 0.9
  return (
    <div className="relative flex h-6 items-center" aria-hidden="true">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-white" />
      <span className="relative mx-2 h-6 flex-1">
        <span className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-white/25" />
        <motion.span className="absolute left-0 top-1/2 border-t-2 border-dashed border-brand" initial={{ width: '0%' }} animate={{ width: ready ? '100%' : '0%' }} transition={{ duration, ease: 'easeOut' }} />
        <motion.span className="absolute top-0 -ml-4 flex h-6 w-8 items-center justify-center bg-[#172638] text-brand" initial={{ left: '8%' }} animate={{ left: ready ? '50%' : '8%' }} transition={{ duration, ease: 'easeOut' }}>
          <Plane className="h-5 w-5 rotate-45" fill="currentColor" strokeWidth={0} />
        </motion.span>
      </span>
      <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full border-2 transition-colors', ready ? 'border-brand bg-brand' : 'border-white/50')} />
    </div>
  )
}

// ─── Month calendar. Values are 'YYYY-MM-DD', identical to <input type="date"> ───
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
export const today = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()) }

interface CalendarProps { value: string; onPick: (v: string) => void; min?: string; clearable?: boolean }

export function Calendar({ value, onPick, min, clearable }: CalendarProps) {
  const start = value || min || today()
  const [view, setView] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 })
  const shift = (by: number) => setView(v => { const d = new Date(v.y, v.m + by, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const lead = (new Date(view.y, view.m, 1).getDay() + 6) % 7
  const count = new Date(view.y, view.m + 1, 0).getDate()
  const arrow = 'flex h-10 w-10 items-center justify-center rounded-lg text-[#172638] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-25'
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} disabled={!!min && iso(view.y, view.m, 1) <= min} aria-label="Previous month" className={arrow}><ChevronLeft className="h-5 w-5" /></button>
        <p className="text-[15px] font-bold text-[#172638]" aria-live="polite">{MONTHS[view.m]} {view.y}</p>
        <button type="button" onClick={() => shift(1)} aria-label="Next month" className={arrow}><ChevronRight className="h-5 w-5" /></button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {DAYS.map(d => <span key={d} className="pb-1 text-xs font-medium text-slate-600" aria-hidden="true">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={'x' + i} />)}
        {Array.from({ length: count }, (_, i) => {
          const day = iso(view.y, view.m, i + 1)
          const off = !!min && day < min
          const on = day === value
          return (
            <button key={day} type="button" disabled={off} aria-pressed={on} aria-label={longDate(day)} onClick={() => onPick(day)}
              className={cn('mx-auto flex h-11 w-full max-w-[44px] sm:h-10 items-center justify-center rounded-lg text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                on ? 'bg-brand font-bold text-white' : off ? 'cursor-not-allowed text-slate-300' : 'font-medium text-[#172638] hover:bg-brand-light hover:text-brand-dark')}>
              {i + 1}
            </button>
          )
        })}
      </div>
      {clearable && value && (
        <button type="button" onClick={() => onPick('')} className="mt-1 h-10 w-full rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">Clear</button>
      )}
    </div>
  )
}

/** A button that fades and expands into the calendar. */
export function DateField({ id, label, value, onChange, min, clearable, invalid }: {
  id: string; label: React.ReactNode; value: string; onChange: (v: string) => void; min?: string; clearable?: boolean; invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const close = () => { setOpen(false); trigger.current?.focus() }

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  return (
    <div ref={wrap} className="space-y-2" onKeyDown={e => { if (e.key === 'Escape' && open) close() }}>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <button ref={trigger} id={id} type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className={cn(INPUT, 'flex items-center justify-between text-left', invalid && 'border-red-500 ring-4 ring-red-500/15', open && 'border-brand ring-4 ring-brand/15')}>
        <span className={value ? 'font-medium' : 'text-slate-500'}>{value ? longDate(value) : 'dd-mm-yyyy'}</span>
        <CalendarDays className="h-[18px] w-[18px] shrink-0 text-brand" strokeWidth={1.75} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: 'easeOut' }} className="overflow-hidden">
            <Calendar value={value} min={min} clearable={clearable} onPick={v => { onChange(v); close() }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
