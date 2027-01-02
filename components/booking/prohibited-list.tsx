'use client'

// Airline-style list of what may not go in a bag, with the box the customer ticks.
import { AlertTriangle, BatteryCharging, Biohazard, Bomb, Cigarette, Flame, FlameKindling, FlaskConical, Fuel, Gem, Radiation, Skull, Wallet, Wine, Zap, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PROHIBITED_ACK_TEXT, PROHIBITED_ITEMS_FULL } from '@/lib/prohibited-items'

const ICON: Record<string, LucideIcon> = {
  lighters: FlameKindling, 'flam-liquid': Flame, toxic: Skull, corrosive: FlaskConical, alcohol: Wine, lithium: Zap, 'flam-gas': Fuel,
  'e-cigarettes': Cigarette, infectious: Biohazard, radioactive: Radiation, explosives: Bomb, 'power-banks': BatteryCharging, jewellery: Gem, valuables: Wallet,
}

export function ProhibitedList({ checked, busy, onCheck }: { checked: boolean; busy?: boolean; onCheck: () => void }) {
  return (
    <section id="prohibited-items" aria-labelledby="prohibited-title" className="scroll-mt-24 rounded-2xl border-2 border-red-600 bg-white p-4 sm:p-6">
      <h2 id="prohibited-title" className="flex items-start gap-2.5 font-display text-xl font-bold leading-snug text-red-800"><AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" />Items not allowed in your bags</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-slate-700">Just like an airline, we cannot carry these items. Please check your bags before handing them over to Bagdrop.</p>

      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" role="list">
        {PROHIBITED_ITEMS_FULL.map(it => {
          const Icon = ICON[it.id] ?? AlertTriangle
          return (
            <li key={it.id} className={cn('flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold leading-snug', it.id === 'alcohol' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-950')}>
              <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-current" aria-hidden="true"><Icon className="h-4 w-4" /><i className="absolute h-0.5 w-full rotate-45 bg-current" /></span>
              {it.label}
            </li>
          )
        })}
      </ul>

      <p className="mt-4 text-sm leading-relaxed text-red-950">
        Carrying alcohol, liquor or alcoholic beverages in your luggage is <b>STRICTLY PROHIBITED</b> under Bagdrop&apos;s service policy.
        Please ensure your bags do not contain alcohol, liquor or alcoholic beverages before handing them over to Bagdrop.
        By proceeding with your booking and signing the indemnity bond, you acknowledge that you have read and understood this restriction.
      </p>

      <label className={cn('mt-4 flex items-start gap-3 rounded-xl border-2 p-4 text-[15px] leading-relaxed transition-colors', checked ? 'border-emerald-600 bg-emerald-50 text-emerald-950' : 'cursor-pointer border-slate-400 bg-white font-medium text-[#172638] hover:border-brand')}>
        <input type="checkbox" checked={checked} disabled={checked || busy} onChange={onCheck} className="mt-0.5 h-6 w-6 shrink-0 accent-emerald-700" />
        <span>{PROHIBITED_ACK_TEXT}{checked && <b className="mt-1 block">Saved. Thank you.</b>}</span>
      </label>
    </section>
  )
}
