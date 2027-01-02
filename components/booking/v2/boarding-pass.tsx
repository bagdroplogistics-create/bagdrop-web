'use client'

// The booking shown as a boarding pass. It only repeats what the customer entered.
//  side   — tear-off stub beside the form that fills in as they go
//  review — full pass on the last screen, with an Edit button per part

import { isAirportDrop, pickupWindowText, windowLabel } from '@/lib/pickup-window'
import { AnimatePresence, motion } from 'framer-motion'
import { Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ADDON_SERVICES, BAG_TYPES, SERVICE_TYPES } from '@/lib/constants'
import type { BookingState } from '@/lib/booking-types'
import { isT2ArrivalForm } from '@/lib/t2-arrival'
import { Heading, RouteLine, cityLabel, longDate, timeLabel, timeText } from './shared'

/** Tear-off stub of the big pass: fills in beside the form as the customer goes. */
export function SidePass({ state }: { state: BookingState }) {
  const bags = state.bags.filter(b => b.quantity > 0)
  return (
    <section aria-label="Booking summary" className="p-7 text-white">
      <dl><Slot k="Service" v={SERVICE_TYPES.find(s => s.id === state.serviceId)?.label} /></dl>
      <div className="mt-5">
        <Big v={cityLabel(state.fromCity)} />
        <div className="py-1.5"><RouteLine ready={!!(state.fromCity && state.toCity)} /></div>
        <Big v={cityLabel(state.toCity)} right />
      </div>
      <dl className="mt-5 grid grid-cols-[1.4fr_1fr] gap-x-3 gap-y-4 border-t border-white/15 pt-5">
        <Slot k="Pickup date" v={longDate(state.date)} />
        <Slot k="Time" v={pickupWindowText(state) ?? timeLabel(state.timeSlotId)} />
        {state.deliveryDate && <Slot k="Delivery date" v={longDate(state.deliveryDate)} />}
{state.deliveryWindow && !isAirportDrop(state) && <Slot k="Delivery window" v={windowLabel(state.deliveryWindow) ?? ''} />}
        {state.flightNumber && <Slot k="Flight" v={state.flightNumber.toUpperCase()} />}
        {isT2ArrivalForm(state) && <Slot k="Flight arrival" v={[longDate(state.flightDateTime.slice(0, 10)), timeText(state.flightDateTime.slice(11, 16))].filter(Boolean).join(' · ')} />}
      </dl>
      <dl className="mt-5 grid grid-cols-[1.4fr_1fr] gap-x-3 gap-y-4 border-t border-white/15 pt-5">
        {bags.length ? bags.map(b => <Slot key={b.type} k={BAG_TYPES[b.type].label} v={'×' + b.quantity} />) : <Slot k="Bags" />}
        {ADDON_SERVICES.filter(a => state.addonIds.includes(a.id as never)).map(a => <Slot key={a.id} k={a.label} v="Added" />)}
      </dl>
    </section>
  )
}

export function ReviewStep({ state, onEdit }: { state: BookingState; onEdit: (step: number) => void }) {
  const bags = state.bags.filter(b => b.quantity > 0)
  const addons = ADDON_SERVICES.filter(a => state.addonIds.includes(a.id as never))
  return (
    <div className="space-y-6">
      <Heading sub="We'll send a verification code to your mobile number to confirm.">Review &amp; confirm</Heading>
      <section aria-label="Booking summary" className="grid rounded-2xl bg-[#172638] text-white md:grid-cols-[1fr_280px]">
        <div>
          <div className="p-5 sm:px-7 sm:py-5">
            <Part title={SERVICE_TYPES.find(s => s.id === state.serviceId)?.label ?? '—'} onEdit={() => onEdit(1)} what="service" />
          </div>
          <div className="border-t border-white/15 p-5 sm:px-7 sm:py-5">
            <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
            <div className="grid items-end gap-1 sm:grid-cols-2 sm:gap-4">
              <Big v={cityLabel(state.fromCity)} wide />
              <Big v={cityLabel(state.toCity)} right wide />
            </div>
            <div className="mt-3"><RouteLine /></div>
            </div>
            <Edit onClick={() => onEdit(2)} what="route" />
            </div>
          </div>
          <div className="border-t border-white/15 p-5 sm:px-7 sm:py-5">
            <div className="flex items-start gap-3">
              <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
                <Slot k="Pickup date" v={longDate(state.date)} />
                <Slot k="Time" v={pickupWindowText(state) ?? timeLabel(state.timeSlotId)} />
                {state.deliveryDate && <Slot k="Delivery date" v={longDate(state.deliveryDate)} />}
{state.deliveryWindow && !isAirportDrop(state) && <Slot k="Delivery window" v={windowLabel(state.deliveryWindow) ?? ''} />}
              </dl>
              <Edit onClick={() => onEdit(3)} what="schedule" />
            </div>
          </div>
          <div className="border-t border-white/15 p-5 sm:px-7 sm:py-5">
            <div className="flex items-start gap-3">
              <dl className="grid flex-1 gap-x-4 gap-y-4 sm:grid-cols-2">
                <Slot k="Pickup address" v={state.pickupAddress} />
                <Slot k="Drop address" v={state.dropAddress} />
                {state.flightNumber && <Slot k="Flight" v={state.flightNumber.toUpperCase()} />}
                {isT2ArrivalForm(state) && <Slot k="Flight arrival" v={[longDate(state.flightDateTime.slice(0, 10)), timeText(state.flightDateTime.slice(11, 16))].filter(Boolean).join(' · ')} />}
                {addons.map(a => <Slot key={a.id} k={a.label} v="Added" />)}
              </dl>
              <Edit onClick={() => onEdit(5)} what="addresses" />
            </div>
          </div>
        </div>
        {/* Tear-off stub */}
        <div className="relative border-t-2 border-dashed border-white/35 p-5 sm:p-8 md:border-l-2 md:border-t-0 md:px-6">
          <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-white" aria-hidden="true" />
          <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-white md:-bottom-3 md:-left-3 md:right-auto md:top-auto" aria-hidden="true" />
          <div className="flex items-start gap-3">
            <dl className="flex-1 space-y-4">
              {bags.map(b => (
                <div key={b.type}>
                  <dt className="text-xs text-white/75">{BAG_TYPES[b.type].label}</dt>
                  <dd className="font-display text-2xl font-bold tabular-nums text-white">×{b.quantity}</dd>
                </div>
              ))}
            </dl>
            <Edit onClick={() => onEdit(4)} what="bags" />
          </div>
          <div className="mt-6 flex items-start gap-3 border-t border-white/15 pt-5">
            <dl className="min-w-0 flex-1 space-y-4">
              <Slot k="Full name" v={state.name.trim() && `${state.title} ${state.name.trim()}`} />
              <Slot k="Mobile number" v={state.phone} />
              {state.email.trim() && <Slot k="Email address" v={state.email} />}
            </dl>
            <Edit onClick={() => onEdit(6)} what="your details" />
          </div>
        </div>
      </section>
    </div>
  )
}

function Big({ v, right, wide }: { v: string; right?: boolean; wide?: boolean }) {
  return (
    <p className={cn('text-balance break-words font-display font-bold leading-tight', wide ? 'text-lg sm:text-[22px]' : 'text-lg', right && 'text-right', v ? 'text-white' : 'text-white/45')}>
      <Swap v={v} />
    </p>
  )
}
function Slot({ k, v }: { k: string; v?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-white/75">{k}</dt>
      <dd className={cn('mt-0.5 break-words text-sm font-semibold', v ? 'text-white' : 'text-white/45')}><Swap v={v ?? ''} /></dd>
    </div>
  )
}
/** Flips a value in, like a split-flap board, when it changes. */
function Swap({ v }: { v: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span key={v} className="inline-block max-w-full" initial={{ rotateX: -80, opacity: 0 }} animate={{ rotateX: 0, opacity: 1 }} exit={{ rotateX: 80, opacity: 0 }} transition={{ duration: 0.14 }}>{v || '—'}</motion.span>
    </AnimatePresence>
  )
}
function Part({ title, onEdit, what }: { title: string; onEdit: () => void; what: string }) {
  return <div className="flex items-center justify-between gap-3"><p className="text-[15px] font-bold text-white">{title}</p><Edit onClick={onEdit} what={what} /></div>
}
function Edit({ onClick, what }: { onClick: () => void; what: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Edit ${what}`} className="-mr-3 -mt-2.5 flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-orange-300 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300">
      <Pencil className="h-3.5 w-3.5" /> Edit
    </button>
  )
}
