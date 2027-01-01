'use client'

// Screens 3 and 5. Same fields, date limits, flight handling and add-on as the live Schedule step.

import { useState } from 'react'
import { motion } from 'framer-motion'
import { Clock, Plane, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ADDON_SERVICES } from '@/lib/constants'
import { TIME_OPTIONS } from '@/lib/time-options'
import { formatINR } from '@/lib/pricing'
import { isLongRoute, minDeliveryDate, minDeliveryGapDays } from '@/lib/booking-types'
import type { AddonId, BookingState } from '@/lib/booking-types'
import { Address, Calendar, DateField, Heading, INPUT, LABEL, Opt, Req, longDate, minDate, type StepProps } from './shared'

export function ScheduleStep({ state, onChange }: StepProps) {
  const [tab, setTab] = useState<'pickup' | 'delivery'>('pickup')
  const gapDays = minDeliveryGapDays(state.fromCity, state.toCity)

  function pickDate(date: string) {
    const updates: Partial<BookingState> = { date }
    if (state.deliveryDate && state.deliveryDate < minDeliveryDate(date, state.fromCity, state.toCity)) updates.deliveryDate = ''
    onChange(updates)
  }

  const TABS = [
    { id: 'pickup' as const,   label: <>Pickup date<Req /></>,             value: state.date },
    { id: 'delivery' as const, label: <>Expected delivery date<Opt /></>,  value: state.deliveryDate },
  ]

  return (
    <div className="space-y-6">
      <Heading>When should we collect your bags?</Heading>

      {/* Airline-style pair of dates sharing one calendar */}
      <div className="grid grid-cols-2 gap-2">
        {TABS.map(t => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}
            className={cn('rounded-xl border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 sm:p-4',
              tab === t.id ? 'border-brand bg-white' : 'border-transparent bg-slate-100 hover:bg-slate-200/70')}>
            <span className="block text-sm font-medium text-slate-600">{t.label}</span>
            <span className={cn('mt-1 block font-display text-base font-bold sm:text-lg', t.value ? 'text-[#172638]' : 'text-slate-500')}>{longDate(t.value) || 'dd-mm-yyyy'}</span>
          </button>
        ))}
      </div>

      <motion.div key={tab} initial={{ opacity: 0, scaleY: 0.96 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.22, ease: 'easeOut' }} className="origin-top space-y-3">
        {tab === 'pickup'
          ? <Calendar value={state.date} min={minDate()} onPick={pickDate} />
          : <Calendar value={state.deliveryDate} min={minDeliveryDate(state.date || minDate(), state.fromCity, state.toCity)} clearable onPick={v => onChange({ deliveryDate: v })} />}
      </motion.div>
      <p className="!mt-3 text-sm text-slate-600">Delivery must be at least {gapDays} days after pickup{isLongRoute(state.fromCity, state.toCity) ? ' (long-distance route: 2–5 working days)' : ''}.</p>

      <div className="space-y-2">
        <label htmlFor="pickup-time" className={LABEL}>Preferred pickup time<Req /></label>
        <select id="pickup-time" value={state.timeSlotId ?? ''} onChange={e => onChange({ timeSlotId: e.target.value })} className={cn(INPUT, state.timeSlotId ? 'font-semibold' : 'text-slate-600')}>
          <option value="">— Select time —</option>
          {TIME_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <p className="text-sm text-slate-600">All timings in IST (Indian Standard Time).</p>
      </div>

      <p className="flex items-start gap-2.5 rounded-xl bg-brand-light p-4 text-sm font-medium leading-snug text-[#8a3600]">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={2} />
        Delivery Timeline: minimum 2–5 working days from the date we receive your bags.
      </p>
    </div>
  )
}

export function AddressStep({ state, onChange }: StepProps) {
  const isAirportService = ['airport-delivery', 'door-to-airport'].includes(state.serviceId ?? '')
  // A time picked before a date is held here, never sent alone (see BDA-2026-0175 in step-schedule.tsx).
  const [pendingTime, setPendingTime] = useState('')
  const flightDate = state.flightDateTime ? state.flightDateTime.slice(0, 10) : ''
  const flightTime = state.flightDateTime ? state.flightDateTime.slice(11, 16) : pendingTime

  function pickFlightDate(date: string) {
    if (!date) { setPendingTime(flightTime); onChange({ flightDateTime: '' }); return }
    onChange({ flightDateTime: flightTime ? `${date}T${flightTime}` : date })
    if (flightTime) setPendingTime('')
  }
  function pickFlightTime(time: string) {
    if (!flightDate) { setPendingTime(time); return }
    onChange({ flightDateTime: time ? `${flightDate}T${time}` : flightDate })
  }
  function toggleAddon(id: AddonId) {
    onChange({ addonIds: state.addonIds.includes(id) ? state.addonIds.filter(a => a !== id) : [...state.addonIds, id] })
  }

  return (
    <div className="space-y-8">
      <Heading>Where should we collect and deliver?</Heading>

      {/* Two stops on one line */}
      <div className="relative space-y-6 pl-9">
        <span className="absolute bottom-7 left-[9px] top-[42px] border-l-2 border-dashed border-slate-400" aria-hidden="true" />
        <div className="relative">
          <span className="absolute -left-9 top-[46px] h-5 w-5 rounded-full border-4 border-[#172638] bg-white" aria-hidden="true" />
          <Address id="pickup-address" label="Pickup address" placeholder="House / hotel / airport name + full address" value={state.pickupAddress} onChange={v => onChange({ pickupAddress: v })} />
        </div>
        <div className="relative">
          <span className="absolute -left-9 top-[46px] h-5 w-5 rounded-full border-4 border-brand bg-white" aria-hidden="true" />
          <Address id="drop-address" label="Drop address" placeholder="Delivery address" value={state.dropAddress} onChange={v => onChange({ dropAddress: v })} />
        </div>
      </div>

      {isAirportService && (
        <section className="overflow-hidden rounded-2xl border border-slate-300">
          <h3 className="flex items-center gap-3 bg-[#172638] px-5 py-3.5 font-display text-base font-bold text-white">
            <Plane className="h-5 w-5 rotate-45 text-brand" fill="currentColor" strokeWidth={0} /> Flight details
          </h3>
          <div className="space-y-2 p-5">
            <label htmlFor="flight-number" className={LABEL}>Flight number / PNR</label>
            <input id="flight-number" type="text" placeholder="e.g. AI302, 6E 204, or PNR: ABC123" value={state.flightNumber} onChange={e => onChange({ flightNumber: e.target.value })}
              className={cn(INPUT, 'font-semibold uppercase placeholder:font-normal placeholder:normal-case')} />
            <p className="text-sm text-slate-600">Enter your IATA flight number (e.g. AI302) or PNR from your ticket.</p>
          </div>
          <div className="border-t-2 border-dashed border-slate-300 p-5">
            <div className="grid items-start gap-3 sm:grid-cols-[1fr_150px]">
              <DateField id="flight-date" clearable value={flightDate} onChange={pickFlightDate}
                label={<>Flight date &amp; time <span className="font-normal text-slate-600">(optional — helps us time your pickup)</span></>} />
              <select aria-label="Flight time" value={flightTime} onChange={e => pickFlightTime(e.target.value)} className={cn(INPUT, 'sm:mt-7')}>
                <option value="">-- Time --</option>
                {TIME_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[#172638]">Add-ons (optional)</h3>
        {ADDON_SERVICES.map(a => {
          const on = state.addonIds.includes(a.id as AddonId)
          return (
            <button key={a.id} type="button" role="switch" aria-checked={on} onClick={() => toggleAddon(a.id as AddonId)}
              className={cn('flex w-full items-center gap-3 rounded-2xl p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 sm:gap-4', on ? 'bg-brand-light ring-2 ring-brand' : 'bg-slate-100 hover:bg-slate-200/70')}>
              <ShieldCheck className={cn('h-7 w-7 shrink-0', on ? 'text-brand' : 'text-[#172638]')} strokeWidth={1.75} />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-[#172638]">{a.label}</span>
                <span className="block text-sm text-slate-600">{a.description}</span>
              </span>
              <span className="text-sm font-bold text-[#172638]">+{formatINR(a.price)}</span>
              <span className={cn('flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors', on ? 'justify-end bg-brand' : 'justify-start bg-slate-400')}>
                <motion.span layout transition={{ duration: 0.18 }} className="h-5 w-5 rounded-full bg-white" />
              </span>
            </button>
          )
        })}
      </section>
    </div>
  )
}
