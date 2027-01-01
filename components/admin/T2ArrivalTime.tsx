// Flight arrival time of a Mumbai T2 arrival, or a clear flag when an older inquiry has none.
// Renders nothing for every other booking.
import { Plane, AlertTriangle } from 'lucide-react'
import { arrivalTimeLabel, isMumbaiT2Arrival } from '@/lib/t2-arrival'

interface B { from_city?: string | null; pickup_address?: string | null; service_type?: string | null; flight_datetime?: string | null }

export const isT2 = (b: B) => isMumbaiT2Arrival(b.from_city, b.pickup_address, b.service_type)

export function T2ArrivalTime({ b }: { b: B }) {
  if (!isT2(b)) return null
  const t = arrivalTimeLabel(b.flight_datetime)
  return t
    ? <span title="Mumbai T2 flight arrival time (IST)" className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-sky-100 px-1.5 py-0.5 text-xs font-bold text-sky-900"><Plane className="h-3 w-3" /> Arrives {t}</span>
    : <span title="Needed for the MGAS code. Please ask the customer." className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-red-100 px-1.5 py-0.5 text-xs font-bold text-red-800"><AlertTriangle className="h-3 w-3" /> Arrival time missing</span>
}

export interface MgasInfo { gen_status: string; wa_status: string | null; codes: string[] | null }
/** Reads the existing MGAS record as it is. Having an arrival time never implies a code exists. */
export function mgasLabel(m: MgasInfo | null | undefined): string {
  if (!m) return 'No code yet'
  if (m.codes?.length) return `${m.codes.length <= 3 ? m.codes.join(', ') : `${m.codes[0]} to ${m.codes[m.codes.length - 1]}`} (${m.wa_status === 'sent' || m.wa_status === 'manual_sent' ? 'sent' : 'not sent yet'})`
  return ({ scheduled: 'Scheduled', cancelled: 'Cancelled', review: 'Needs review' } as Record<string, string>)[m.gen_status] ?? 'No code yet'
}
