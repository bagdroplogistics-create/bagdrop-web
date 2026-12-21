// Razorpay payment link for the customer dashboard. Server-only. Secrets never reach the browser.
import crypto from 'crypto'
import { getSetting } from '@/lib/booking-session'

export async function razorpayEnabled(): Promise<boolean> {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return false
  return (await getSetting('razorpay_link_enabled', 'false')).toLowerCase() === 'true'
}

/** Platform fee added to the quotation for Razorpay payments only (default 3%). */
export async function feeFor(quote: number) {
  const pct = Number(await getSetting('razorpay_fee_percent', '3')) || 0
  const fee = Math.round(quote * pct) / 100
  return { pct, fee, total: Math.round((quote + fee) * 100) / 100 }
}

export async function createPaymentLink(o: { amountRupees: number; bookingId: string; tracking: string; name: string; phone?: string | null; email?: string | null }) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64')
  const r = await fetch('https://api.razorpay.com/v1/payment_links', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: Math.round(o.amountRupees * 100), currency: 'INR', accept_partial: false,
      description: `Bagdrop booking ${o.tracking}`,
      reference_id: `${o.tracking}-${Date.now()}`.slice(0, 40),
      customer: { name: o.name, ...(o.phone ? { contact: o.phone } : {}), ...(o.email ? { email: o.email } : {}) },
      notify: { sms: false, email: false },   // no automatic customer messages
      reminder_enable: false,
      expire_by: Math.floor(Date.now() / 1000) + 2 * 24 * 3600,
      notes: { bookingId: o.bookingId, tracking: o.tracking, source: 'bagdrop-web' },
    }),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.short_url) throw new Error(d?.error?.description ?? 'Razorpay link creation failed')
  return { id: d.id as string, url: d.short_url as string }
}

export function verifySignature(raw: string, signature: string | null, secret: string) {
  if (!signature) return false
  const exp = crypto.createHmac('sha256', secret).update(raw).digest('hex')
  const a = Buffer.from(exp), b = Buffer.from(signature)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
