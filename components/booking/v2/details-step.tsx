'use client'

// Screen 6. Same customer fields as the live Review step.

import { PhoneInput } from '@/components/ui/phone-input'
import { cn } from '@/lib/utils'
import { TITLE_OPTIONS } from '@/lib/constants'
import { HINT, Heading, INPUT, LABEL, Opt, Req, type StepProps } from './shared'

export function DetailsStep({ state, onChange }: StepProps) {
  return (
    <div className="space-y-6">
      <Heading>Your details</Heading>

      <fieldset>
        <legend className={LABEL}>Title<Req /></legend>
        <div className="mt-2 flex flex-wrap gap-1.5 sm:gap-2">
          {TITLE_OPTIONS.map(t => (
            <label key={t} className={cn('flex h-11 min-w-[50px] cursor-pointer items-center justify-center rounded-lg border px-2 sm:min-w-[56px] text-[15px] font-medium transition-colors focus-within:ring-4 focus-within:ring-brand/40 sm:h-10',
              state.title === t ? 'border-[#172638] bg-[#172638] text-white' : 'border-slate-300 bg-white text-[#172638] hover:border-slate-400')}>
              <input type="radio" name="title" value={t} checked={state.title === t} onChange={() => onChange({ title: t as typeof state.title })} className="sr-only" />{t}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="name" className={LABEL}>Full name<Req /></label>
          <input id="name" type="text" required autoComplete="name" placeholder="Priya Mehta" value={state.name} onChange={e => onChange({ name: e.target.value })} className={INPUT} />
        </div>
        <div className="min-w-0 space-y-2 sm:[&_#phone]:text-[15px]">
          <label htmlFor="phone" className={LABEL}>Mobile number<Req /></label>
          <PhoneInput id="phone" variant="public" countryIso2={state.countryIso2 || 'IN'} nationalNumber={state.phone}
            onCountryChange={iso2 => onChange({ countryIso2: iso2 })} onNumberChange={digits => onChange({ phone: digits })} placeholder="98765 43210" required />
          <p className={HINT}>Our team will call on this number to coordinate pickup.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="email" className={LABEL}>Email address<Opt /></label>
          <input id="email" type="email" autoComplete="email" placeholder="priya@example.com" value={state.email} onChange={e => onChange({ email: e.target.value })} className={INPUT} />
          <p className={HINT}>We&apos;ll send booking updates if provided.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="notes" className={LABEL}>Special instructions</label>
          <textarea id="notes" rows={2} placeholder="e.g. Call 30 minutes before pickup, collect from the hotel reception, one bag has fragile items" value={state.notes} onChange={e => onChange({ notes: e.target.value })} className={cn(INPUT, 'h-auto resize-none py-3')} />
        </div>
      </div>
    </div>
  )
}
