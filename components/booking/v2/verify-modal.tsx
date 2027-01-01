'use client'

// OTP + submit overlay for the redesigned journey. Same endpoints, payloads, messages, 30s resend
// and auto-verify as booking-otp-modal.tsx. It stays open while the booking is sent, so the customer
// sees one continuous flow: code → verified → submitting → success screen. No added delays.

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { MessageSquare, Plane, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { findCountry, DEFAULT_COUNTRY_ISO2 } from '@/lib/phone-countries'

type Status = 'sending' | 'ready' | 'verifying' | 'error' | 'verified'

interface Props {
  phone: string
  countryIso2?: string
  /** Sends the booking. Resolves when navigation has started; the parent closes the modal on failure. */
  onVerified: () => Promise<void>
  onClose: () => void
}

export function VerifyModal({ phone, countryIso2 = DEFAULT_COUNTRY_ISO2, onVerified, onClose }: Props) {
  const [status, setStatus] = useState<Status>('sending')
  const [error, setError] = useState<string | null>(null)
  const [otp, setOtp] = useState('')
  const [shownOtp, setShownOtp] = useState<string | null>(null)
  const [wait, setWait] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const busy = status === 'sending' || status === 'verifying' || status === 'verified'

  const dialCode = '+' + (findCountry(countryIso2)?.dialCode ?? findCountry(DEFAULT_COUNTRY_ISO2)!.dialCode)
  const e164 = dialCode + phone.replace(/\D/g, '')

  useEffect(() => { sendOtp() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait(w => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])
  useEffect(() => { if (status === 'ready') input.current?.focus(); else box.current?.focus() }, [status])
  useEffect(() => { if (otp.length === 6 && status === 'ready') verify() }, [otp]) // eslint-disable-line react-hooks/exhaustive-deps

  async function sendOtp() {
    setStatus('sending'); setError(null); setOtp(''); setShownOtp(null)
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'phone', contact: e164 }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed to send OTP.')
      if (data.otp) setShownOtp(String(data.otp)) // no SMS provider configured
      setStatus('ready'); setWait(30)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP. Please try again.')
      setStatus('error')
    }
  }

  async function verify() {
    if (otp.length !== 6 || status !== 'ready') return
    setError(null); setStatus('verifying')
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'phone', contact: e164, otp }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Incorrect or expired code.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.')
      setOtp(''); setStatus('ready')
      return
    }
    setStatus('verified')
    await onVerified()
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape' && !busy) onClose()
    if (e.key !== 'Tab') return
    const items = box.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href]')
    if (!items?.length) { e.preventDefault(); return }
    const first = items[0], last = items[items.length - 1]
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  const title = status === 'sending' ? 'Sending code…' : status === 'verified' ? 'Mobile verified' : 'Verify your mobile'

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <motion.div className="absolute inset-0 bg-[#0d1b2a]/75" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div ref={box} role="dialog" aria-modal="true" aria-labelledby="otp-title" tabIndex={-1} onKeyDown={onKeyDown}
        initial={{ opacity: 0, y: 48 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 48 }} transition={{ duration: 0.25, ease: 'easeOut' }}
        className="relative max-h-[100dvh] w-full overflow-y-auto rounded-t-3xl bg-white !outline-none sm:max-w-md sm:rounded-3xl">
        <div className="bg-[#172638] px-6 pb-6 pt-7 text-center">
          {!busy && (
            <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"><X className="h-5 w-5" /></button>
          )}
          <Indicator status={status} filled={otp.length} />
          <h2 id="otp-title" className="mt-4 font-display text-xl font-bold text-white" aria-live="polite">{title}</h2>
          <p className="mt-1.5 text-sm text-white/80">
            {status === 'sending' ? 'Sending a 6-digit OTP to your mobile.'
              : status === 'verified' ? 'Submitting your booking…'
              : <>We sent a 6-digit OTP to <span className="whitespace-nowrap font-semibold text-white">{dialCode} {phone.slice(0, 5)} *****</span></>}
          </p>
        </div>

        <div className="p-6">
          <AnimatePresence mode="wait" initial={false}>
            {status === 'verified' ? (
              <motion.div key="go" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-6" aria-hidden="true"><FlightBar /></motion.div>
            ) : status === 'error' ? (
              <motion.div key="err" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
                <p role="alert" className="rounded-xl bg-red-50 p-4 text-center text-sm font-medium text-red-700">{error}</p>
                <Button type="button" size="lg" className="h-12 w-full text-[15px]" onClick={sendOtp}>Try again</Button>
              </motion.div>
            ) : (
              <motion.div key="otp" exit={{ opacity: 0 }} className={cn('space-y-5 transition-opacity', status === 'sending' && 'opacity-40')}>
                {shownOtp ? (
                  <div className="rounded-xl bg-brand-light p-4 text-center">
                    <p className="text-sm font-semibold text-[#8a3600]">Your verification code</p>
                    <p className="font-mono text-3xl font-black tracking-[0.3em] text-[#172638]">{shownOtp}</p>
                    <p className="text-sm text-slate-600">Enter this code below to confirm</p>
                  </div>
                ) : (
                  <p className="flex items-center justify-center gap-2 text-sm font-medium text-slate-600"><MessageSquare className="h-4 w-4 text-brand" strokeWidth={2} /> Check your SMS messages</p>
                )}

                {/* One real input behind six cells: SMS autofill and paste just work */}
                <div>
                  <label htmlFor="otp-code" className="mb-2 block text-center text-sm font-semibold text-[#172638]">Enter 6-digit code</label>
                  <motion.div className="group relative mx-auto max-w-[336px]" animate={error ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }} transition={{ duration: 0.35 }}>
                    <input ref={input} id="otp-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} disabled={busy}
                      aria-invalid={!!error} aria-describedby="otp-help" onChange={e => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(null) }}
                      className="absolute inset-0 z-10 h-full w-full cursor-text border-0 bg-transparent text-base text-transparent caret-transparent outline-none focus:ring-0" />
                    <div className="grid grid-cols-6 gap-2" aria-hidden="true">
                      {Array.from({ length: 6 }, (_, i) => (
                        <span key={i} className={cn('flex h-[52px] items-center justify-center rounded-lg border-2 font-mono text-xl font-bold text-[#172638] transition-colors',
                          error ? 'border-red-400 bg-red-50' : otp[i] ? 'border-brand bg-brand-light' : 'border-slate-300 bg-slate-50',
                          i === Math.min(otp.length, 5) && !busy && !error && 'group-focus-within:border-[#172638] group-focus-within:bg-white')}>
                          {otp[i] && <motion.span initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.14 }}>{otp[i]}</motion.span>}
                        </span>
                      ))}
                    </div>
                  </motion.div>
                  <p id="otp-help" className="mt-2 text-center text-sm text-slate-600">Code expires in 10 minutes</p>
                  {error && <p role="alert" className="mt-2 text-center text-sm font-semibold text-red-700">{error}</p>}
                </div>

                <Button type="button" size="lg" className="h-12 w-full text-[15px]" disabled={busy || otp.length !== 6} onClick={verify}>
                  <ShieldCheck className="h-5 w-5" /> Verify &amp; Submit Request
                </Button>
                <button type="button" onClick={sendOtp} disabled={busy || wait > 0}
                  className="mx-auto flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-[#172638] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:text-slate-500 disabled:hover:bg-transparent">
                  <RotateCcw className="h-4 w-4" /> {wait > 0 ? `Resend in ${wait}s` : 'Resend OTP'}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          {status !== 'verified' && (
            <p className="mt-3 text-center text-xs text-slate-600">By continuing you agree to Bagdrop&apos;s <a href="/terms" target="_blank" className="font-semibold text-[#172638] underline">Terms</a> &amp; <a href="/privacy" target="_blank" className="font-semibold text-[#172638] underline">Privacy Policy</a>.</p>
          )}
        </div>
      </motion.div>
    </div>
  )
}

/** Ring that fills digit by digit, turns while checking, then closes into a drawn tick. */
function Indicator({ status, filled }: { status: Status; filled: number }) {
  const done = status === 'verified'
  const turning = status === 'sending' || status === 'verifying'
  return (
    <div className="relative mx-auto h-16 w-16" aria-hidden="true">
      <svg viewBox="0 0 80 80" className={cn('h-full w-full -rotate-90', turning && 'motion-safe:animate-spin')}>
        <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="5" />
        <motion.circle cx="40" cy="40" r="36" fill={done ? '#059669' : 'transparent'} stroke={done ? '#059669' : '#FF6300'} strokeWidth="5" strokeLinecap="round"
          initial={false} animate={{ pathLength: done ? 1 : turning ? 0.28 : Math.max(filled / 6, 0.001) }} transition={{ duration: 0.3, ease: 'easeOut' }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-white">
        {done ? <Tick className="h-7 w-7" /> : <ShieldCheck className="h-7 w-7" strokeWidth={1.75} />}
      </span>
    </div>
  )
}

export function Tick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.15, ease: 'easeOut' }} />
    </svg>
  )
}

/** Plane crossing the line for as long as the booking is being sent. */
function FlightBar() {
  const calm = useReducedMotion()
  return (
    <div className="relative h-8">
      <span className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-slate-300" />
      <motion.span className="absolute top-0 -ml-4 flex h-8 w-9 items-center justify-center bg-white text-brand" initial={{ left: calm ? '50%' : '4%' }} animate={{ left: calm ? '50%' : '96%' }} transition={{ duration: 1.6, ease: 'easeInOut', repeat: calm ? 0 : Infinity }}>
        <Plane className="h-7 w-7 rotate-45" fill="currentColor" strokeWidth={0} />
      </motion.span>
    </div>
  )
}
