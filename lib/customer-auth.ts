// Customer-dashboard auth helper. Same Supabase bearer-token pattern as /api/my-bookings:
// the customer signs in with the existing OTP flow, then every call sends the session token.
import type { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'

export interface CustomerIdentity { phone: string | null; email: string }

export async function getCustomer(req: NextRequest): Promise<CustomerIdentity | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data?.user?.email) return null
  const email = data.user.email.toLowerCase()
  const m = email.match(/^phone_(\d+)@auth\.bagdrop\.in$/i)
  return { phone: m ? '+' + m[1] : null, email }
}

export function ownsBooking(c: CustomerIdentity, b: { customer_phone?: string | null; customer_email?: string | null }): boolean {
  const bp = (b.customer_phone ?? '').replace(/\s+/g, '')
  const be = (b.customer_email ?? '').toLowerCase()
  return (!!c.phone && bp === c.phone) || (!!be && be === c.email)
}
