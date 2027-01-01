'use client'

// Screen 4. Same two bag types, 0–20 limits and wedding fields as the live form.

import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { Heart, Luggage, Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BAG_TYPES, type BagTypeId } from '@/lib/constants'
import { WEDDING_EVENT_TYPES, isStep2Valid } from '@/lib/booking-types'
import type { BagItem, BookingState, WeddingEventType } from '@/lib/booking-types'
import { DateField, Heading, INPUT, LABEL, Opt, Req, minDate, type StepProps } from './shared'

const BAG_ORDER: BagTypeId[] = ['travel', 'wedding']

export function BagsStep({ state, onChange }: StepProps) {
  const countOf = (t: BagTypeId) => state.bags.find(b => b.type === t)?.quantity ?? 0
  const wedding = countOf('wedding')
  const total = state.bags.reduce((s, b) => s + b.quantity, 0)

  function setCount(type: BagTypeId, delta: number) {
    const next = Math.max(0, Math.min(20, countOf(type) + delta))
    const rest = state.bags.filter(b => b.type !== type)
    const bags: BagItem[] = next > 0 ? [...rest, { type, quantity: next }] : rest
    const updates: Partial<BookingState> = { bags }
    if (type === 'wedding' && next === 0) { // wedding details are cleared with the last wedding bag
      updates.weddingGuests = null
      updates.weddingEventType = ''
      updates.weddingEventDate = ''
      updates.weddingPickupLocation = ''
      updates.weddingDropLocation = ''
      updates.weddingSpecialInstructions = ''
    }
    onChange(updates)
  }

  const belt = BAG_ORDER.flatMap(t => Array.from({ length: countOf(t) }, (_, i) => ({ key: `${t}-${i}`, type: t })))

  return (
    <div className="space-y-6">
      <Heading sub="Select the type of luggage and quantity.">What are we collecting?</Heading>

      {/* Baggage belt: one bag lands on it for every bag added */}
      <div className="overflow-hidden rounded-2xl bg-[#172638]" aria-hidden="true">
        <div className="flex min-h-[104px] flex-wrap items-end justify-center gap-x-2 gap-y-1 px-5 pt-5">
          <AnimatePresence>
            {belt.map(b => (
              <motion.span key={b.key} layout initial={{ opacity: 0, x: 60, y: -14 }} animate={{ opacity: 1, x: 0, y: 0 }} exit={{ opacity: 0, x: -40 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }} className={cn('relative', b.type === 'wedding' ? 'text-white' : 'text-brand')}>
                <Luggage className={belt.length > 9 ? 'h-8 w-8' : 'h-14 w-14'} strokeWidth={1.5} />
                {b.type === 'wedding' && <Heart className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 text-brand" fill="currentColor" strokeWidth={0} />}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
        <div className="h-4 bg-[repeating-linear-gradient(90deg,#4a617c_0_22px,#2b3e54_22px_26px)]" />
      </div>

      <div className="divide-y divide-slate-200 border-y border-slate-200">
        {BAG_ORDER.map(t => {
          const bag = BAG_TYPES[t]
          const n = countOf(t)
          return (
            <div key={t} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <span className="relative h-16 w-16 shrink-0"><Image src={bag.svgPath} alt="" fill className="object-contain" /></span>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-bold text-[#172638]">{bag.label}</h3>
                  <p className="text-sm text-slate-600">{bag.description}</p>
                  <p className="text-sm text-slate-600">{bag.maxWeight} · {bag.dimensions}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-between rounded-full bg-slate-100 p-1 sm:w-[172px]">
                <button type="button" onClick={() => setCount(t, -1)} disabled={n === 0} aria-label={'Remove one ' + bag.label}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#172638] transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 disabled:opacity-40">
                  <Minus className="h-5 w-5" />
                </button>
                <span className="relative w-14 overflow-hidden text-center font-display text-2xl font-bold tabular-nums text-[#172638]" role="status" aria-label={`${bag.label}: ${n}`}>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={n} className="block" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -18, opacity: 0 }} transition={{ duration: 0.18 }}>{n}</motion.span>
                  </AnimatePresence>
                </span>
                <button type="button" onClick={() => setCount(t, +1)} disabled={n >= 20} aria-label={'Add one ' + bag.label}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 disabled:opacity-40">
                  <Plus className="h-5 w-5" />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <AnimatePresence initial={false}>
        {wedding > 0 && (
          <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }} className="overflow-hidden">
            <div className="flex items-start gap-4 pb-5">
              <div className="min-w-0 flex-1">
                <h3 className="flex items-center gap-2 font-display text-xl font-bold text-[#172638]"><Heart className="h-5 w-5 shrink-0 text-brand" fill="currentColor" strokeWidth={0} /> Wedding Logistics Details</h3>
                <p className="mt-1 text-sm text-slate-600">Help us plan the perfect handoff for your big day. All fields marked * are required.</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-display text-3xl font-bold tabular-nums text-brand">{wedding}</p>
                <p className="text-xs text-slate-600">Number of Luggage Items</p>
              </div>
            </div>
            <div className="grid gap-5 px-1 pb-1 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="w-guests" className={LABEL}>Number of Guests<Req /></label>
                <input id="w-guests" type="number" inputMode="numeric" min={1} max={5000} placeholder="e.g. 200" value={state.weddingGuests ?? ''}
                  onChange={e => onChange({ weddingGuests: e.target.value ? Number(e.target.value) : null })} className={INPUT} />
              </div>
              <div className="space-y-2">
                <label htmlFor="w-type" className={LABEL}>Event Type<Req /></label>
                <select id="w-type" value={state.weddingEventType} onChange={e => onChange({ weddingEventType: e.target.value as WeddingEventType | '' })} className={INPUT}>
                  <option value="">Select event type</option>
                  {WEDDING_EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <DateField id="w-date" label={<>Event Date<Req /></>} min={minDate()} value={state.weddingEventDate} onChange={v => onChange({ weddingEventDate: v })} />
              </div>
              <div className="space-y-2">
                <label htmlFor="w-from" className={LABEL}>Pickup Location<Req /></label>
                {/* kept in sync with pickupAddress so the address screen is pre-filled */}
                <input id="w-from" type="text" placeholder="Home, hotel, or venue address" value={state.weddingPickupLocation}
                  onChange={e => onChange({ weddingPickupLocation: e.target.value, pickupAddress: e.target.value })} className={INPUT} />
              </div>
              <div className="space-y-2">
                <label htmlFor="w-to" className={LABEL}>Delivery Location<Req /></label>
                <input id="w-to" type="text" placeholder="Venue, hotel, or destination address" value={state.weddingDropLocation}
                  onChange={e => onChange({ weddingDropLocation: e.target.value, dropAddress: e.target.value })} className={INPUT} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <label htmlFor="w-notes" className={LABEL}>Special Instructions<Opt /></label>
                <textarea id="w-notes" rows={3} placeholder="Fragile items, specific handling requests, delivery timing, etc." value={state.weddingSpecialInstructions}
                  onChange={e => onChange({ weddingSpecialInstructions: e.target.value })} className={cn(INPUT, 'h-auto resize-none py-3')} />
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {total >= 3 && <p className="text-sm font-semibold text-emerald-700">{total} items — our team will confirm the best rate for your booking</p>}
      {wedding > 0 && !isStep2Valid(state) && <p className="text-sm font-semibold text-amber-700">Please fill in all required wedding details above to continue</p>}
    </div>
  )
}
