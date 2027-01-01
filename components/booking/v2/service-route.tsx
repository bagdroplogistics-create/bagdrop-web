'use client'

// Screens 1 and 2. Same services, same locations (incl. "Others") and same rules as the live form.

import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowDownUp, Briefcase, Check, GraduationCap, Heart, Home, Package, PlaneLanding, PlaneTakeoff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BOOKING_LOCATIONS, SERVICE_TYPES } from '@/lib/constants'
import type { CityId, ServiceId } from '@/lib/booking-types'
import { Heading, Req, type StepProps } from './shared'

const ICONS: Record<ServiceId, React.ElementType> = {
  'airport-delivery':     PlaneLanding,
  'door-to-door':         Home,
  'destination-weddings': Heart,
  'student-relocation':   GraduationCap,
  'corporate-travel':     Briefcase,
  'excess-baggage':       Package,
}

export function ServiceStep({ state, onChange }: StepProps) {
  return (
    <div className="space-y-7">
      <Heading>What kind of service do you need?</Heading>
      <div className="grid gap-3 sm:grid-cols-2">
        {SERVICE_TYPES.map(svc => {
          const Icon = ICONS[svc.id as ServiceId]
          const on = state.serviceId === svc.id
          return (
            <motion.button key={svc.id} type="button" aria-pressed={on} onClick={() => onChange({ serviceId: svc.id as ServiceId })}
              whileHover={{ y: -3 }} whileTap={{ scale: 0.985 }} transition={{ duration: 0.15 }}
              className={cn('flex min-h-[92px] overflow-hidden rounded-xl text-left transition-shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40',
                on ? 'shadow-[0_10px_28px_rgba(23,38,56,0.28)]' : 'hover:shadow-md')}>
              {/* Wayfinding-sign split: pictogram block + name */}
              <span className={cn('flex w-[76px] shrink-0 items-center justify-center transition-colors', on ? 'bg-brand text-white' : 'bg-[#172638] text-white')}>
                <Icon className="h-8 w-8" strokeWidth={1.75} />
              </span>
              <span className={cn('flex min-w-0 flex-1 items-center gap-3 px-4 py-3 transition-colors', on ? 'bg-[#172638]' : 'bg-slate-100')}>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-[17px] font-bold leading-snug', on ? 'text-white' : 'text-[#172638]')}>{svc.label}</span>
                  <span className={cn('mt-0.5 block text-sm leading-snug', on ? 'text-white/80' : 'text-slate-600')}>{svc.description}</span>
                </span>
                {on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-white"><Check className="h-3.5 w-3.5" strokeWidth={3} /></motion.span>}
              </span>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}

const OTHERS = '__others__'
const KNOWN = BOOKING_LOCATIONS.map(c => c.id as string)

export function RouteStep({ state, onChange }: StepProps) {
  // A typed ("Others") city stays visible when the customer comes back to this screen.
  const [fromOthers, setFromOthers] = useState(!!state.fromCity && !KNOWN.includes(state.fromCity))
  const [toOthers, setToOthers]     = useState(!!state.toCity && !KNOWN.includes(state.toCity))

  function changeFrom(value: string) {
    if (value === OTHERS) { setFromOthers(true); onChange({ fromCity: null }); return }
    setFromOthers(false)
    const id = (value as CityId) || null
    onChange({ fromCity: id, toCity: state.toCity === id ? null : state.toCity })
  }
  function changeTo(value: string) {
    if (value === OTHERS) { setToOthers(true); onChange({ toCity: null }); return }
    setToOthers(false)
    onChange({ toCity: (value as CityId) || null })
  }
  function swap() {
    setFromOthers(toOthers)
    setToOthers(fromOthers)
    onChange({ fromCity: state.toCity, toCity: state.fromCity })
  }

  return (
    <div className="space-y-7">
      <Heading>Where are we going?</Heading>
      <div className="relative">
        <Place id="from-city" icon={PlaneTakeoff} label="Pickup city / location" empty="Select pickup location" value={state.fromCity} others={fromOthers}
          cities={BOOKING_LOCATIONS.filter(c => c.id !== state.toCity)} onSelect={changeFrom} onType={v => onChange({ fromCity: (v as CityId) || null })} />
        <div className="relative z-10 -my-4 flex justify-end pr-6">
          <motion.button type="button" onClick={swap} whileTap={{ rotate: 180 }} aria-label="Swap pickup and drop locations" title="Swap locations"
            className="flex h-14 w-14 items-center justify-center rounded-full border-4 border-white bg-brand text-white hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40">
            <ArrowDownUp className="h-5 w-5" />
          </motion.button>
        </div>
        <Place id="to-city" icon={PlaneLanding} label="Drop city / location" empty="Select drop location" value={state.toCity} others={toOthers}
          cities={BOOKING_LOCATIONS.filter(c => c.id !== state.fromCity)} onSelect={changeTo} onType={v => onChange({ toCity: (v as CityId) || null })} />
      </div>
    </div>
  )
}

function Place({ id, icon: Icon, label, empty, value, others, cities, onSelect, onType }: {
  id: string; icon: React.ElementType; label: string; empty: string; value: string | null; others: boolean
  cities: readonly { id: string; label: string }[]
  onSelect: (v: string) => void; onType: (v: string) => void
}) {
  const shown = others ? OTHERS : value && KNOWN.includes(value) ? value : ''
  return (
    <div className="flex gap-4 rounded-2xl bg-slate-100 p-5 transition-shadow focus-within:bg-white focus-within:ring-2 focus-within:ring-brand sm:p-6">
      <Icon className={cn('mt-1 h-8 w-8 shrink-0 transition-colors', value ? 'text-brand' : 'text-[#172638]')} strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-sm font-medium text-slate-600">{label}<Req /></label>
        <select id={id} value={shown} onChange={e => onSelect(e.target.value)}
          className={cn('h-12 w-full cursor-pointer truncate border-0 bg-transparent pl-0 pr-9 font-display text-xl font-bold focus:outline-none focus:ring-0 sm:text-2xl', shown ? 'text-[#172638]' : 'text-slate-600')}>
          <option value="">{empty}</option>
          {cities.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          <option value={OTHERS}>Others</option>
        </select>
        {others && (
          <input type="text" autoFocus aria-label={label} placeholder="Enter your city or location" value={value ?? ''} onChange={e => onType(e.target.value)}
            className="mb-2 mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-[#172638] placeholder:text-slate-500 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15" />
        )}
      </div>
    </div>
  )
}
