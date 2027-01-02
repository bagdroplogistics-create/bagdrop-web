'use client'

import { motion } from 'framer-motion'
import {
  ArrowLeft, Luggage, MapPin, Calendar, Clock,
  Plane, User, Mail, MessageSquare, Send,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PhoneInput } from '@/components/ui/phone-input'
import { cn } from '@/lib/utils'
import { COVERAGE_CITIES, SERVICE_TYPES, BAG_TYPES, ADDON_SERVICES, TITLE_OPTIONS } from '@/lib/constants'
import type { BookingState } from '@/lib/booking-types'
import { isStep4Valid } from '@/lib/booking-types'

interface StepReviewProps {
  state:    BookingState
  onChange: (patch: Partial<BookingState>) => void
  onBack:   () => void
  onBook:   () => void
  /**
   * Overrides for the Skybird Partner Dashboard's Edit flow, where saving
   * an existing booking neither re-verifies the customer's phone (they've
   * already been verified once, at creation) nor says "Confirm Booking".
   * Both default to the original public-website copy/behavior, so
   * components/booking/booking-engine.tsx (and Skybird's own create flow)
   * are unaffected.
   */
  submitLabel?: string
  hideVerificationNote?: boolean
}

export function StepReview({
  state, onChange, onBack, onBook,
  submitLabel = 'Submit Booking Request', hideVerificationNote = false,
}: StepReviewProps) {
  const valid = isStep4Valid(state)

  const fromCity  = COVERAGE_CITIES.find(c => c.id === state.fromCity)
  const toCity    = COVERAGE_CITIES.find(c => c.id === state.toCity)
  const service   = SERVICE_TYPES.find(s => s.id === state.serviceId)

  // timeSlotId is already an AM/PM display string (e.g. "09:00 AM – 12:00 PM")
  const timeSlotDisplay = state.timeSlotId ?? '—'
  const addons          = ADDON_SERVICES.filter(a => state.addonIds.includes(a.id as never))
  const activeBags      = state.bags.filter(b => b.quantity > 0)

  const formattedDate = state.date
    ? new Date(state.date + 'T00:00:00').toLocaleDateString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      })
    : ''

  const formattedDeliveryDate = state.deliveryDate
    ? new Date(state.deliveryDate + 'T00:00:00').toLocaleDateString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      })
    : ''

  function handleSubmit() {
    if (!valid) return
    onBook() // triggers OTP modal in booking-engine
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.35, ease: 'easeOut' as const }}
      className="space-y-6"
    >
      <div>
        <h2 className="font-display text-lg font-semibold text-text-primary">Review &amp; confirm</h2>
        <p className="mt-1 text-sm text-text-muted">
          Fill in your details. We'll send a verification code to your mobile number to confirm.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: customer form */}
        <div className="rounded-2xl border border-border bg-white p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-text-primary">Your details</h3>
          <div className="space-y-1.5">
            <label htmlFor="title" className="block text-sm font-medium text-text-primary">
              Title<span className="ml-0.5 text-brand">*</span>
            </label>
            <select
              id="title"
              value={state.title}
              onChange={e => onChange({ title: e.target.value as typeof state.title })}
              className="input-base"
            >
              {TITLE_OPTIONS.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <FormField
            id="name" label="Full name" icon={User} required
            type="text" placeholder="Priya Mehta"
            value={state.name} onChange={v => onChange({ name: v })}
          />
          <FormField
            id="email" label="Email address" icon={Mail}
            type="email" placeholder="priya@example.com"
            value={state.email} onChange={v => onChange({ email: v })}
            hint="Optional — we'll send booking updates if provided."
          />
          <div className="space-y-1.5">
            <label htmlFor="phone" className="block text-sm font-medium text-text-primary">
              Mobile number<span className="ml-0.5 text-brand">*</span>
            </label>
            <PhoneInput
              id="phone"
              variant="public"
              countryIso2={state.countryIso2 || 'IN'}
              nationalNumber={state.phone}
              onCountryChange={iso2 => onChange({ countryIso2: iso2 })}
              onNumberChange={digits => onChange({ phone: digits })}
              placeholder="98765 43210"
              required
            />
            <p className="text-[11px] text-text-muted">Our team will call on this number to coordinate pickup.</p>
          </div>
          <FormField
            id="notes" label="Special instructions" icon={MessageSquare}
            type="textarea" placeholder="e.g. Call 30 minutes before pickup, collect from the hotel reception, one bag has fragile items"
            value={state.notes} onChange={v => onChange({ notes: v })}
          />
        </div>

        {/* Right: booking summary + submit */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-white p-5 space-y-3 text-sm">
            <h3 className="font-display text-sm font-semibold text-text-primary mb-1">Booking summary</h3>
            <SummaryRow icon={Luggage}  label="Service" value={service?.label ?? '—'} />
            <SummaryRow icon={MapPin}   label="Route"   value={(fromCity?.label ?? '—') + ' → ' + (toCity?.label ?? '—')} />
            <SummaryRow icon={Calendar} label="Pickup date"   value={formattedDate || '—'} />
            {formattedDeliveryDate && (
              <SummaryRow icon={Calendar} label="Delivery date" value={formattedDeliveryDate} />
            )}
            <SummaryRow icon={Clock}    label="Time"          value={timeSlotDisplay} />
            {state.flightNumber && (
              <SummaryRow icon={Plane} label="Flight" value={state.flightNumber.toUpperCase()} />
            )}
            <div className="my-2 border-t border-border" />
            {activeBags.map(b => (
              <SummaryRow key={b.type} icon={Luggage} label={BAG_TYPES[b.type].label} value={'×' + b.quantity} />
            ))}
            {addons.length > 0 && (
              <>
                <div className="my-2 border-t border-border" />
                {addons.map(a => (
                  <SummaryRow key={a.id} icon={Luggage} label={a.label} value="Added" />
                ))}
              </>
            )}
          </div>

          <Button
            variant="primary"
            size="xl"
            className="w-full group"
            onClick={handleSubmit}
            disabled={!valid}
          >
            <Send className="h-4 w-4" />
            {submitLabel}
          </Button>

          {!hideVerificationNote && (
            <p className="text-center text-xs text-text-muted">
              Mobile verification required &middot; No payment now
            </p>
          )}
        </div>
      </div>

      <div className="pt-2">
        <Button variant="secondary" size="lg" onClick={onBack} className="group">
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" />
          Back to Schedule
        </Button>
      </div>
    </motion.div>
  )
}

function FormField({
  id, label, icon: Icon, type, placeholder, value, onChange, required, hint,
}: {
  id: string; label: string; icon: React.ElementType
  type: 'text' | 'email' | 'tel' | 'textarea'
  placeholder: string; value: string; onChange: (v: string) => void
  required?: boolean; hint?: string
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-text-primary">
        {label}{required && <span className="ml-0.5 text-brand">*</span>}
      </label>
      <div className="relative">
        <Icon className="absolute left-3.5 top-3 h-4 w-4 text-text-muted pointer-events-none" strokeWidth={1.75} />
        {type === 'textarea' ? (
          <textarea
            id={id} value={value} onChange={e => onChange(e.target.value)}
            placeholder={placeholder} rows={3}
            className={cn('input-base pl-10 resize-none')}
          />
        ) : (
          <input
            id={id} type={type} value={value} onChange={e => onChange(e.target.value)}
            placeholder={placeholder} required={required}
            className="input-base pl-10"
          />
        )}
      </div>
      {hint && <p className="text-[11px] text-text-muted">{hint}</p>}
    </div>
  )
}

function SummaryRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-text-muted">
        <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>{label}</span>
      </div>
      <span className="font-medium text-text-primary text-right">{value}</span>
    </div>
  )
}
