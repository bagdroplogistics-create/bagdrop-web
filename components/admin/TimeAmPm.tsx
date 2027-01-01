'use client'

// Hour / minute / AM-PM picker. The browser's own time box follows the computer's clock setting, and on a
// 24-hour computer it offers no AM/PM at all, so 1:30 PM was saved as 1:30 AM.
// value and onChange use 24-hour "HH:MM"; '' until hour, minute and AM/PM are all chosen.
import { useEffect, useRef, useState } from 'react'
import { from24, to24, type TimeParts } from '@/lib/time-ampm'

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1))
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

export function TimeAmPm({ id, value, onChange, disabled, className }: { id?: string; value: string; onChange: (v: string) => void; disabled?: boolean; className?: string }) {
  const [t, setT] = useState<TimeParts>(() => from24(value))
  const sent = useRef(value)
  // Follow a value set from outside (loaded, saved, cancelled) without wiping a half-made choice.
  useEffect(() => { if (value !== sent.current) { sent.current = value; setT(from24(value)) } }, [value])
  const pick = (part: Partial<TimeParts>) => {
    const next = { ...t, ...part }
    setT(next)
    const v = to24(next)
    if (v !== sent.current) { sent.current = v; onChange(v) }
  }
  const cls = `rounded border border-gray-300 bg-white px-1.5 py-1 disabled:bg-gray-50 disabled:text-gray-400 ${className ?? 'text-xs'}`
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label="Time">
      <select id={id} aria-label="Hour" disabled={disabled} value={t.h} onChange={e => pick({ h: e.target.value })} className={cls}>
        <option value="">Hour</option>{HOURS.map(h => <option key={h}>{h}</option>)}
      </select>
      <b>:</b>
      <select aria-label="Minute" disabled={disabled} value={t.m} onChange={e => pick({ m: e.target.value })} className={cls}>
        <option value="">Min</option>{MINUTES.map(m => <option key={m}>{m}</option>)}
      </select>
      <select aria-label="AM or PM" disabled={disabled} value={t.p} onChange={e => pick({ p: e.target.value as TimeParts['p'] })} className={`${cls} font-bold`}>
        <option value="">AM/PM</option><option>AM</option><option>PM</option>
      </select>
    </span>
  )
}
