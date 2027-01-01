'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  Plane, ShieldCheck,
  ArrowLeft, ArrowRight, Clock,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ADDON_SERVICES } from '@/lib/constants'
import { TIME_OPTIONS } from '@/lib/time-options'
import { formatINR } from '@/lib/pricing'
import { AddressAutocomplete } from './address-autocomplete'
import type { BookingState, AddonId } from '@/lib/booking-types'
import { T2_ARRIVAL_ERROR, T2_ARRIVAL_HELP, T2_ARRIVAL_LABEL, isT2ArrivalForm, pickupBeforeLanding, t2ArrivalTimeMissing } from '@/lib/t2-arrival'
import { isStep3Valid, isLongRoute, minDeliveryDate, minDeliveryGapDays } from '@/lib/booking-types'

const ADDON_ICONS: Record<string, React.ElementType> = {
  'shield-check': ShieldCheck,
}

interface StepScheduleProps {
  state:    BookingState
  onChange: (patch: Partial<BookingState>) => void
  onNext:   () => void
  onBack:   () => void
  /**
   * Add-on ids to exclude from the Add-ons section entirely — e.g. the
   * Skybird Partner Dashboard hides 'insurance' (Insurance Upgrade) since
   * it's not offered to Skybird's customers. Defaults to none, so the
   * public website booking flow (components/booking/booking-engine.tsx)
   * is completely unaffected.
   */
  hiddenAddonIds?: string[]
  /** Show the "Delivery Timeline: minimum 2–5 working days" badge. Skybird partner form only. */
  showDeliveryTimeline?: boolean
  /** Mumbai T2 arrivals must give the flight arrival time (MGAS code). Public website form only. */
  requireT2ArrivalTime?: boolean
}

// Minimum date = tomorrow
function minDate(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toISOString().split('T')[0]
}

export function StepSchedule({ state, onChange, onNext, onBack, hiddenAddonIds = [], showDeliveryTimeline = false, requireT2ArrivalTime = false }: StepScheduleProps) {
  const valid            = isStep3Valid(state)
  const gapDays          = minDeliveryGapDays(state.fromCity, state.toCity)
  const isAirportService = ['airport-delivery', 'door-to-airport'].includes(state.serviceId ?? '')
  const t2Arrival        = requireT2ArrivalTime && isT2ArrivalForm(state)
  const t2Missing        = t2Arrival && t2ArrivalTimeMissing(state)
  const tooEarly         = t2Arrival ? pickupBeforeLanding(state) : null
  const [showT2Error, setShowT2Error] = useState(false)
  const visibleAddons     = ADDON_SERVICES.filter(a => !hiddenAddonIds.includes(a.id))

  // Holds a time picked BEFORE a date, so it isn't lost — see the flight
  // date/time onChange handlers below for the full incident writeup
  // (BDA-2026-0175, 2026-09-12).
  const [pendingTime, setPendingTime] = useState('')

  function handleNext() {
    if (tooEarly) { document.getElementById('t2-arrival-time')?.scrollIntoView({ block: 'center' }); return }
    if (t2Missing) { setShowT2Error(true); const el = document.getElementById('t2-arrival-time'); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center' }); return }
    onNext()
  }

  function toggleAddon(id: AddonId) {
    const has = state.addonIds.includes(id)
    onChange({
      addonIds: has
        ? state.addonIds.filter(a => a !== id)
        : [...state.addonIds, id],
    })
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.35, ease: 'easeOut' as const }}
      className="space-y-7"
    >
      <div>
        <h2 className="font-display text-xl font-semibold text-text-primary">When &amp; where?</h2>
        <p className="mt-1 text-base text-text-muted">
          Tell us when and where to collect your bags.
        </p>
      </div>

      {/* ── Pickup Date ── */}
      <div className="space-y-1.5">
        <label htmlFor="pickup-date" className="block text-base font-medium text-text-primary">
          Pickup date <span className="text-brand">*</span>
        </label>
        <input
          id="pickup-date"
          type="date"
          min={minDate()}
          value={state.date}
          onChange={e => {
            const updates: Partial<typeof state> = { date: e.target.value }
            // Clear delivery date if it's now earlier than pickup + required gap (2 days, 3 on long routes)
            if (state.deliveryDate && state.deliveryDate < minDeliveryDate(e.target.value, state.fromCity, state.toCity)) {
              updates.deliveryDate = ''
            }
            onChange(updates)
          }}
          className="input-base"
        />
      </div>

      {/* ── Delivery Date ── */}
      <div className="space-y-1.5">
        <label htmlFor="delivery-date" className="block text-base font-medium text-text-primary">
          Expected delivery date
          <span className="ml-1.5 text-xs font-normal text-text-muted">(optional)</span>
        </label>
        <input
          id="delivery-date"
          type="date"
          min={state.date ? minDeliveryDate(state.date, state.fromCity, state.toCity) : minDeliveryDate(minDate(), state.fromCity, state.toCity)}
          value={state.deliveryDate}
          onChange={e => onChange({ deliveryDate: e.target.value })}
          className="input-base"
        />
        <p className="text-xs text-text-muted">Delivery must be at least {gapDays} days after pickup{isLongRoute(state.fromCity, state.toCity) ? ' (long-distance route: 2–5 working days)' : ''}.</p>
        {showDeliveryTimeline && (
          <div className="mt-2 inline-flex items-start gap-2 rounded-xl border border-brand/20 bg-brand-light px-3 py-2">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.75} />
            <p className="text-xs font-medium leading-snug text-brand">
              Delivery Timeline: minimum 2–5 working days from the date we receive your bags.
            </p>
          </div>
        )}
      </div>

      {/* ── Pickup Time ── */}
      <div className="space-y-1.5">
        <label htmlFor="pickup-time" className="flex items-center gap-1.5 text-base font-medium text-text-primary">
          <Clock className="h-4 w-4 text-brand" strokeWidth={1.75} />
          Preferred pickup time <span className="text-brand">*</span>
        </label>
        <select
          id="pickup-time"
          value={state.timeSlotId ?? ''}
          onChange={e => onChange({ timeSlotId: e.target.value })}
          className="input-base"
        >
          <option value="">— Select time —</option>
          {TIME_OPTIONS.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <p className="text-xs text-text-muted">All timings in IST (Indian Standard Time).</p>
      </div>

      {/* ── Addresses ── */}
      <AddressAutocomplete
        id="pickup-address"
        label="Pickup address"
        value={state.pickupAddress}
        onChange={v => onChange({ pickupAddress: v })}
        placeholder="House / hotel / airport name + full address"
        required
      />

      <AddressAutocomplete
        id="drop-address"
        label="Drop address"
        value={state.dropAddress}
        onChange={v => onChange({ dropAddress: v })}
        placeholder="Delivery address"
        required
      />

      {/* ── Flight / PNR details (airport services only) ── */}
      {(isAirportService || t2Arrival) && (
        <motion.div
          className="rounded-2xl border border-brand/20 bg-brand-light p-5 space-y-4"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          transition={{ duration: 0.3 }}
        >
          <div className="flex items-center gap-2">
            <Plane className="h-4 w-4 text-brand" strokeWidth={1.75} />
            <p className="text-base font-semibold text-brand">Flight details</p>
          </div>

          {/* Flight Number / PNR */}
          <div className="space-y-1.5">
            <label htmlFor="flight-number" className="block text-sm font-medium text-text-primary">
              Flight number / PNR
            </label>
            <input
              id="flight-number"
              type="text"
              placeholder="e.g. AI302, 6E 204, or PNR: ABC123"
              value={state.flightNumber}
              onChange={e => onChange({ flightNumber: e.target.value })}
              className="input-base uppercase"
            />
            <p className="text-xs text-text-muted">
              Enter your IATA flight number (e.g. AI302) or PNR from your ticket.
            </p>
          </div>

          {/* Mumbai T2 arrival: the arrival time is mandatory. No flight date chosen = the pickup date. */}
          {t2Arrival ? (
            <div className="space-y-1.5">
              <label htmlFor="t2-arrival-time" className="block text-sm font-semibold text-text-primary">
                {T2_ARRIVAL_LABEL} <span className="text-brand">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="date"
                  aria-label="Flight arrival date"
                  value={state.flightDateTime ? state.flightDateTime.slice(0, 10) : state.date}
                  onChange={e => {
                    const time = state.flightDateTime.slice(11, 16)
                    const date = e.target.value || state.date
                    if (date) onChange({ flightDateTime: time ? `${date}T${time}` : date })
                  }}
                  className="input-base min-w-0 flex-1"
                />
                <input
                  id="t2-arrival-time"
                  type="time"
                  required
                  aria-invalid={showT2Error && t2Missing}
                  aria-describedby="t2-arrival-help"
                  value={state.flightDateTime.slice(11, 16)}
                  onChange={e => {
                    const date = state.flightDateTime.slice(0, 10) || state.date
                    onChange({ flightDateTime: e.target.value ? `${date}T${e.target.value}` : date })
                  }}
                  className={cn('input-base w-36 shrink-0', showT2Error && t2Missing && 'border-red-500 ring-2 ring-red-500/20')}
                />
              </div>
              {showT2Error && t2Missing && <p role="alert" className="text-sm font-medium text-red-600">{T2_ARRIVAL_ERROR}</p>}
              {tooEarly && <p role="alert" className="text-sm font-medium text-red-600">{tooEarly}</p>}
              <p id="t2-arrival-help" className="text-xs text-text-muted">{T2_ARRIVAL_HELP}</p>
            </div>
          ) : (
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-text-primary">
              Flight date &amp; time{' '}
              <span className="font-normal text-text-muted">(optional — helps us time your pickup)</span>
            </label>
            <div className="flex gap-2">
              <input
                type="date"
                value={state.flightDateTime ? state.flightDateTime.slice(0, 10) : ''}
                onChange={e => {
                  // Root cause of a real lost-booking incident (BDA-2026-0175,
                  // 2026-09-12): flight_datetime is a timestamptz column, and
                  // a bare "HH:MM" with no date ever reaching it makes the
                  // WHOLE booking insert fail — silently losing a real
                  // customer inquiry while the site still told them it was
                  // received (see app/api/bookings/route.ts for the other
                  // half of that fix). Combine with any time picked first
                  // (held in pendingTime below) so a full, valid datetime is
                  // always what gets sent, never a bare date or bare time.
                  const timePart = state.flightDateTime ? state.flightDateTime.slice(11, 16) : pendingTime
                  onChange({ flightDateTime: timePart ? `${e.target.value}T${timePart}` : e.target.value })
                  if (timePart) setPendingTime('')
                }}
                className="input-base flex-1"
              />
              <select
                value={state.flightDateTime ? state.flightDateTime.slice(11, 16) : pendingTime}
                onChange={e => {
                  const datePart = state.flightDateTime ? state.flightDateTime.slice(0, 10) : ''
                  if (!datePart) {
                    // No date chosen yet — hold the time locally instead of
                    // sending a bare "HH:MM" up to booking state (that string
                    // is exactly what broke BDA-2026-0175 above).
                    setPendingTime(e.target.value)
                    return
                  }
                  onChange({ flightDateTime: e.target.value ? `${datePart}T${e.target.value}` : datePart })
                }}
                className="input-base w-28 shrink-0"
              >
                <option value="">-- Time --</option>
                {TIME_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>
          )}
        </motion.div>
      )}

      {/* ── Add-ons ── */}
      {visibleAddons.length > 0 && (
        <div className="space-y-2">
          <p className="text-base font-medium text-text-primary">Add-ons (optional)</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {visibleAddons.map(addon => {
              const IconComp = ADDON_ICONS[addon.icon] ?? ShieldCheck
              const selected = state.addonIds.includes(addon.id as AddonId)

              return (
                <button
                  key={addon.id}
                  type="button"
                  onClick={() => toggleAddon(addon.id as AddonId)}
                  className={cn(
                    'flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                    selected
                      ? 'border-brand bg-brand-light shadow-brand'
                      : 'border-border bg-white hover:border-brand/40'
                  )}
                  aria-pressed={selected}
                >
                  <div className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                    selected ? 'bg-brand text-white' : 'bg-cream text-text-muted'
                  )}>
                    <IconComp className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <p className={cn('text-sm font-semibold', selected ? 'text-brand' : 'text-text-primary')}>
                      {addon.label}
                    </p>
                    <p className="text-xs text-text-muted">{addon.description}</p>
                    <p className="mt-1 text-xs font-semibold text-text-primary">
                      +{formatINR(addon.price)}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Navigation ── */}
      <div className="flex items-center justify-between pt-2">
        <Button variant="secondary" size="lg" onClick={onBack} className="group">
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" />
          Back
        </Button>
        <Button
          variant="primary"
          size="lg"
          onClick={handleNext}
          disabled={!valid}
          className="group"
        >
          Review &amp; Confirm
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
        </Button>
      </div>
    </motion.div>
  )
}
