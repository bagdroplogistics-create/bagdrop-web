'use client'

// Screens 3 and 5. Same fields, date limits, flight handling and add-on as the live Schedule step.

import { useState } from 'react'
import { motion } from 'framer-motion'
import { Clock, Plane, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ADDON_SERVICES } from '@/lib/constants'
import { TIME_OPTIONS } from '@/lib/time-options'
import { formatINR } from '@/lib/pricing'
import { T2_ARRIVAL_DATE_ERROR, T2_ARRIVAL_ERROR, T2_ARRIVAL_HELP, isT2ArrivalForm, t2ArrivalTimeMissing } from '@/lib/t2-arrival'
import { minDeliveryDate } from '@/lib/booking-types'
import { WINDOWS, firstPickupDateFor, isAirportDrop, isAirportPickup, pickupOptions } from '@/lib/pickup-window'
import type { AddonId, BookingState } from '@/lib/booking-types'
import { Address, Calendar, DateField, HINT, Heading, INPUT, LABEL, Opt, Req, longDate, timeText, today, type StepProps } from './shared'
import { Select } from './select'

export function ScheduleStep({ state, onChange }: StepProps) {
  const [tab, setTab] = useState<'pickup' | 'delivery'>('pickup')

  function pickDate(date: string) {
    const updates: Partial<BookingState> = { date }
    if (state.deliveryDate && state.deliveryDate < minDeliveryDate(date, state.fromCity, state.toCity)) updates.deliveryDate = ''
    if (state.timeSlotId && !pickupOptions(state, date).some(o => o.value === state.timeSlotId)) updates.timeSlotId = null
    onChange(updates)
  }

  const airport = isAirportPickup(state)
  const firstDate = firstPickupDateFor(state)
  const TABS = [
    { id: 'pickup' as const,   label: <>Pickup date<Req /></>,             value: state.date },
    { id: 'delivery' as const, label: <>Expected delivery date<Opt /></>,  value: state.deliveryDate },
  ]

  return (
    <div className="space-y-6">
      <Heading>When should we collect your bags?</Heading>

      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[1.35fr_1fr]">
        <div>
          {/* Airline-style pair of dates sharing one calendar */}
          <div className="grid grid-cols-2 gap-2">
            {TABS.map(t => (
              <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}
                className={cn('rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 sm:px-4',
                  tab === t.id ? 'border-brand bg-brand-light' : 'border-slate-300 bg-white hover:border-slate-400')}>
                <span className="block text-[13px] font-medium text-slate-600">{t.label}</span>
                <span className={cn('mt-0.5 block text-[15px] font-semibold', t.value ? 'text-[#172638]' : 'text-slate-500')}>{longDate(t.value) || 'dd-mm-yyyy'}</span>
              </button>
            ))}
          </div>
          <motion.div key={tab} initial={{ opacity: 0, scaleY: 0.96 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.22, ease: 'easeOut' }} className="mt-3 origin-top">
            {tab === 'pickup'
              ? <Calendar value={state.date} min={firstDate} onPick={pickDate} />
              : <Calendar value={state.deliveryDate} min={minDeliveryDate(state.date || firstDate, state.fromCity, state.toCity)} clearable onPick={v => onChange({ deliveryDate: v })} />}
          </motion.div>
          <p className={cn(HINT, 'mt-2')}>Delivery takes 24–72 hours after pickup.</p>
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="pickup-time" className={LABEL}>{airport ? 'Exact pickup time at the airport' : 'Pickup window (3 hours)'}<Req /></label>
            <Select id="pickup-time" value={state.timeSlotId ?? ''} onChange={v => onChange({ timeSlotId: v })} placeholder={airport ? '— Select time —' : '— Select a window —'} options={pickupOptions(state)} className={INPUT} />
            <p className={HINT}>{airport ? 'We meet you at this time.' : 'Our team arrives any time within this window.'} No extra charge for any time. All timings in IST (Indian Standard Time).</p>
          </div>
          {!isAirportDrop(state) && (
            <div className="space-y-2">
              <label htmlFor="delivery-window" className={LABEL}>Delivery window (3 hours)<Opt /></label>
              <Select id="delivery-window" value={state.deliveryWindow ?? ''} onChange={v => onChange({ deliveryWindow: v })} placeholder="— Any time —" options={[{ value: '', label: '— Any time —' }, ...WINDOWS]} className={INPUT} />
              <p className={HINT}>Tell us when you would like your bags to arrive. No extra charge.</p>
            </div>
          )}
          <p className="flex items-start gap-2.5 rounded-lg bg-brand-light p-3.5 text-[13px] font-medium leading-snug text-[#8a3600]">
            <Clock className="mt-px h-4 w-4 shrink-0 text-brand" strokeWidth={2} />
            Delivery Timeline: 24–72 hours from the time we receive your bags.
          </p>
        </div>
      </div>
    </div>
  )
}

export function AddressStep({ state, onChange, showT2Error, pickupMoved }: StepProps & { showT2Error?: boolean; pickupMoved?: boolean }) {
  const t2 = isT2ArrivalForm(state) // Mumbai T2 arrival: flight arrival time is mandatory (MGAS code)
  const t2Bad = !!showT2Error && t2ArrivalTimeMissing(state)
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
    <div className="space-y-6">
      <Heading>Where should we collect and deliver?</Heading>

      <div className="grid gap-5 md:grid-cols-2">
        <Address id="pickup-address" label="Pickup address" placeholder="House / hotel / airport name + full address" value={state.pickupAddress} onChange={v => onChange({ pickupAddress: v })} />
        <Address id="drop-address" label="Drop address" placeholder="Delivery address" value={state.dropAddress} onChange={v => onChange({ dropAddress: v })} />
      </div>

      {(isAirportService || t2) && (
        <section className="rounded-xl border border-slate-300">
          <h3 className="flex items-center gap-2.5 rounded-t-[15px] bg-[#172638] px-5 py-3 text-[15px] font-bold text-white">
            <Plane className="h-[18px] w-[18px] rotate-45 text-brand" fill="currentColor" strokeWidth={0} /> Flight details
          </h3>
          <div className="grid lg:grid-cols-2">
            <div className="space-y-2 p-5">
              <label htmlFor="flight-number" className={LABEL}>Flight number / PNR</label>
              <input id="flight-number" type="text" placeholder="e.g. AI302, 6E 204, or PNR: ABC123" value={state.flightNumber} onChange={e => onChange({ flightNumber: e.target.value })}
                className={cn(INPUT, 'uppercase placeholder:normal-case')} />
              <p className={HINT}>Enter your IATA flight number (e.g. AI302) or PNR from your ticket.</p>
            </div>
            <div className="border-t-2 border-dashed border-slate-300 p-5 lg:border-l-2 lg:border-t-0">
              {t2 ? (
                <div>
                  <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                    <DateField id="t2-arrival-date" label={<>Flight Date<Req /></>} min={today()} value={flightDate} onChange={pickFlightDate} invalid={t2Bad && !flightDate} />
                    <div className="space-y-2">
                      <label htmlFor="t2-arrival-time" className={LABEL}>Flight Arrival Time<Req /></label>
                      <input id="t2-arrival-time" type="time" required value={flightTime} aria-invalid={t2Bad && !flightTime} aria-describedby="t2-arrival-help"
                        onChange={e => pickFlightTime(e.target.value)} className={cn(INPUT, 'font-medium', t2Bad && !flightTime && 'border-red-500 ring-4 ring-red-500/15')} />
                    </div>
                  </div>
                  {t2Bad && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{flightDate ? T2_ARRIVAL_ERROR : T2_ARRIVAL_DATE_ERROR}</p>}
                  {pickupMoved && (
                    <p role="status" className="mt-3 flex items-start gap-2.5 rounded-lg bg-sky-50 p-3.5 text-[13px] font-medium leading-snug text-sky-950">
                      <Clock className="mt-px h-4 w-4 shrink-0 text-sky-700" strokeWidth={2} />
                      <span>Pickup updated to <b>{timeText(state.timeSlotId ?? '')}, {longDate(state.date)}</b>, just after your flight lands. Our team will confirm it with you by phone.</span>
                    </p>
                  )}
                  <p id="t2-arrival-help" className={cn(HINT, 'mt-2')}>{T2_ARRIVAL_HELP}</p>
                </div>
              ) : (<>
              <div className="grid items-start gap-3 sm:grid-cols-[1fr_136px]">
                <DateField id="flight-date" clearable value={flightDate} onChange={pickFlightDate} label={<>Flight date &amp; time</>} />
                <div className="sm:mt-7">
                  <Select aria-label="Flight time" value={flightTime} onChange={pickFlightTime} placeholder="-- Time --" options={[{ value: '', label: '-- Time --' }, ...TIME_OPTIONS]} className={INPUT} />
                </div>
              </div>
              <p className={cn(HINT, 'mt-2')}>(optional — helps us time your pickup)</p>
              </>)}
            </div>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h3 className={LABEL}>Add-ons (optional)</h3>
        {ADDON_SERVICES.map(a => {
          const on = state.addonIds.includes(a.id as AddonId)
          return (
            <button key={a.id} type="button" role="switch" aria-checked={on} onClick={() => toggleAddon(a.id as AddonId)}
              className={cn('flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 sm:gap-4', on ? 'border-brand bg-brand-light' : 'border-slate-300 hover:border-slate-400')}>
              <ShieldCheck className={cn('h-6 w-6 shrink-0', on ? 'text-brand' : 'text-[#172638]')} strokeWidth={1.75} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-[#172638]">{a.label}</span>
                <span className="block text-[13px] text-slate-600">{a.description}</span>
              </span>
              <span className="text-sm font-bold text-[#172638]">+{formatINR(a.price)}</span>
              <span className={cn('flex h-6 w-10 shrink-0 items-center rounded-full p-1 transition-colors', on ? 'justify-end bg-brand' : 'justify-start bg-slate-400')}>
                <motion.span layout transition={{ duration: 0.18 }} className="h-4 w-4 rounded-full bg-white" />
              </span>
            </button>
          )
        })}
      </section>
    </div>
  )
}
