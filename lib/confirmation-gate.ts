// Strict confirmation rule: payment verified + signed bond verified + one ID proof verified.
// OFF by default (settings.strict_confirmation_gate = 'true' turns it on) so existing live flows are untouched.
// Never applies to #Y2K or group bookings (they keep their current behaviour).
import { supabaseAdmin } from '@/lib/supabase'
import { getSetting } from '@/lib/booking-session'
import { audit, legacyBond } from '@/lib/booking-documents'

export async function confirmationGate(bookingId: string, opts: { override?: boolean; overrideReason?: string; actor: string; isAdmin: boolean }):
  Promise<{ ok: true } | { ok: false; missing: string[] }> {
  if ((await getSetting('strict_confirmation_gate', 'false')).toLowerCase() !== 'true') return { ok: true }
  const { data: b } = await supabaseAdmin.from('bookings').select('payment_status, service_label, booking_type').eq('id', bookingId).maybeSingle()
  if (!b) return { ok: true }
  if (/#Y2K/i.test(b.service_label ?? '') || b.booking_type === 'group') return { ok: true }

  const { data: docs } = await supabaseAdmin.from('booking_documents').select('kind, status').eq('booking_id', bookingId).is('superseded_by', null)
  const lb = await legacyBond(bookingId)
  const legacyOk = lb?.document_status === 'approved'   // bond + Aadhaar/passport approved on the existing e-sign flow
  const verified = (k: string) => (docs ?? []).some(d => d.kind === k && d.status === 'verified') || (legacyOk && (k === 'signed_bond' || !!(lb?.aadhaar_doc_path || lb?.passport_doc_path)))
  const missing: string[] = []
  if (b.payment_status !== 'paid') missing.push('Payment is not fully received and verified')
  if (!verified('signed_bond')) missing.push('Signed indemnity bond is not verified')
  if (!verified('id_proof')) missing.push('Identity proof is not verified')
  if (!missing.length) return { ok: true }

  if (opts.override && opts.isAdmin && (opts.overrideReason ?? '').trim().length >= 5) {
    await audit(bookingId, opts.actor, 'confirmation gate OVERRIDDEN', `${opts.overrideReason} | skipped: ${missing.join('; ')}`)
    return { ok: true }
  }
  return { ok: false, missing }
}
