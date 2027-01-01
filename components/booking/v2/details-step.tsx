'use client'

// Screen 6. Same customer fields as the live Review step.

import { PhoneInput } from '@/components/ui/phone-input'
import { cn } from '@/lib/utils'
import { TITLE_OPTIONS } from '@/lib/constants'
import { Heading, INPUT, LABEL, Opt, Req, type StepProps } from './shared'

export function DetailsStep({ state, onChange }: StepProps) {
  return (
    <div className="space-y-7">
      <Heading>Your details</Heading>

      <fieldset className="space-y-2">
        <legend className={LABEL}>Title<Req /></legend>
        <div className="flex flex-wrap gap-2 pt-2">
          {TITLE_OPTIONS.map(t => (
            <label key={t} className={cn('flex h-12 min-w-[64px] cursor-pointer items-center justify-center rounded-full px-5 text-base font-semibold transition-colors focus-within:ring-4 focus-within:ring-brand/40',
              state.title === t ? 'bg-[#172638] text-white' : 'bg-slate-100 text-[#172638] hover:bg-slate-200')}>
              <input type="radio" name="title" value={t} checked={state.title === t} onChange={() => onChange({ title: t as typeof state.title })} className="sr-only" />{t}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="name" className={LABEL}>Full name<Req /></label>
        <input id="name" type="text" required autoComplete="name" placeholder="Priya Mehta" value={state.name} onChange={e => onChange({ name: e.target.value })} className={INPUT} />
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="min-w-0 space-y-2 [&_#phone]:h-14 [&_#phone]:w-full [&_#phone]:min-w-0 [&_#phone]:rounded-xl [&_#phone]:bg-slate-50">
          <label htmlFor="phone" className={LABEL}>Mobile number<Req /></label>
          <PhoneInput id="phone" variant="public" countryIso2={state.countryIso2 || 'IN'} nationalNumber={state.phone}
            onCountryChange={iso2 => onChange({ countryIso2: iso2 })} onNumberChange={digits => onChange({ phone: digits })} placeholder="98765 43210" required />
          <p className="text-sm text-slate-600">Our team will call on this number to coordinate pickup.</p>
        </div>
        <div className="min-w-0 space-y-2 [&_#phone]:h-14 [&_#phone]:w-full [&_#phone]:min-w-0 [&_#phone]:rounded-xl [&_#phone]:bg-slate-50">
          <label htmlFor="email" className={LABEL}>Email address<Opt /></label>
          <input id="email" type="email" autoComplete="email" placeholder="priya@example.com" value={state.email} onChange={e => onChange({ email: e.target.value })} className={INPUT} />
          <p className="text-sm text-slate-600">We&apos;ll send booking updates if provided.</p>
        </div>
      </div>
      <div className="space-y-2">
        <label htmlFor="notes" className={LABEL}>Special instructions</label>
        <textarea id="notes" rows={3} placeholder="e.g. Ring doorbell twice, fragile items inside..." value={state.notes} onChange={e => onChange({ notes: e.target.value })} className={cn(INPUT, 'h-auto resize-none py-3')} />
      </div>
    </div>
  )
}
