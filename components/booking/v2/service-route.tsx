'use client'

// Screens 1 and 2. Same services, same locations (incl. "Others") and same rules as the live form.

import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowDownUp, Briefcase, Check, GraduationCap, Heart, Home, Package, PlaneLanding, PlaneTakeoff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BOOKING_LOCATIONS, SERVICE_TYPES } from '@/lib/constants'
import type { CityId, ServiceId } from '@/lib/booking-types'
import { Heading, INPUT, Req, type StepProps } from './shared'
import { Select } from './select'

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
    <div className="space-y-6">
      <Heading>What kind of service do you need?</Heading>
      <div className="grid gap-3 sm:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        {SERVICE_TYPES.map(svc => {
          const Icon = ICONS[svc.id as ServiceId]
          const on = state.serviceId === svc.id
          return (
            <motion.button key={svc.id} type="button" aria-pressed={on} onClick={() => onChange({ serviceId: svc.id as ServiceId })}
              whileHover={{ y: -3 }} whileTap={{ scale: 0.985 }} transition={{ duration: 0.15 }}
              className={cn('flex min-h-[84px] overflow-hidden rounded-xl xl:min-h-[104px] text-left transition-shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40',
                on ? 'shadow-[0_10px_28px_rgba(23,38,56,0.28)]' : 'hover:shadow-md')}>
              {/* Wayfinding-sign split: pictogram block + name */}
              <span className={cn('flex w-16 shrink-0 items-center justify-center transition-colors', on ? 'bg-brand text-white' : 'bg-[#172638] text-white')}>
                <Icon className="h-7 w-7" strokeWidth={1.75} />
              </span>
              <span className={cn('flex min-w-0 flex-1 items-center gap-2 px-4 py-3 transition-colors', on ? 'bg-[#172638]' : 'bg-slate-100')}>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-[15px] font-bold leading-snug', on ? 'text-white' : 'text-[#172638]')}>{svc.label}</span>
                  <span className={cn('mt-0.5 block text-[13px] leading-snug', on ? 'text-white/80' : 'text-slate-600')}>{svc.description}</span>
                </span>
                {on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-white"><Check className="h-3 w-3" strokeWidth={3} /></motion.span>}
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
    <div className="space-y-6">
      <Heading>Where are we going?</Heading>
      <div className="grid items-start md:grid-cols-[1fr_auto_1fr]">
        <Place id="from-city" icon={PlaneTakeoff} label="Pickup city / location" empty="Select pickup location" value={state.fromCity} others={fromOthers}
          cities={BOOKING_LOCATIONS.filter(c => c.id !== state.toCity)} onSelect={changeFrom} onType={v => onChange({ fromCity: (v as CityId) || null })} />
        <div className="relative z-10 -my-3 flex justify-end pr-5 md:mx-[-14px] md:my-0 md:h-[92px] md:items-center md:p-0">
          <motion.button type="button" onClick={swap} whileTap={{ rotate: 180 }} aria-label="Swap pickup and drop locations" title="Swap locations"
            className="flex h-12 w-12 items-center justify-center rounded-full border-4 border-white bg-brand text-white hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40">
            <ArrowDownUp className="h-[18px] w-[18px] md:rotate-90" />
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
    <div className="min-w-0 rounded-xl border border-slate-300 bg-white transition-colors focus-within:border-brand max-md:has-[[data-menu]]:relative max-md:has-[[data-menu]]:z-20">
      <div className="flex gap-3 px-4 pt-3.5">
        <Icon className={cn('mt-0.5 h-5 w-5 shrink-0 transition-colors', value ? 'text-brand' : 'text-slate-500')} strokeWidth={1.75} />
        <label htmlFor={id} className="text-[13px] font-medium leading-6 text-slate-600">{label}<Req /></label>
      </div>
      <Select id={id} value={shown} onChange={onSelect} placeholder={empty}
        options={[...cities.map(c => ({ value: c.id, label: c.label })), { value: OTHERS, label: 'Others' }]}
        className="h-[52px] rounded-xl pb-2 pl-12 pr-6 text-[17px] font-semibold text-[#172638] !outline-none" />
      {others && (
        <div className="px-4 pb-4 pl-12">
          <input type="text" autoFocus aria-label={label} placeholder="Enter your city or location" value={value ?? ''} onChange={e => onType(e.target.value)} className={INPUT} />
        </div>
      )}
    </div>
  )
}
