// Customer dashboard — signed indemnity bond + ONE identity proof. Private storage only.
import { randomUUID } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase'

export const DOC_BUCKET = 'booking-id-proofs'
// PAN Card is not a valid identity proof (founder, 2 Jan 2027). Its label stays for documents uploaded before that.
export const ID_TYPES = ['voter_id', 'aadhaar', 'passport'] as const
export type IdType = (typeof ID_TYPES)[number]
export const ID_LABEL: Record<IdType | 'pan', string> = { voter_id: 'Voter ID Card', aadhaar: 'Aadhaar Card', passport: 'Passport', pan: 'PAN Card' }
export const MAX_BYTES = 5 * 1024 * 1024

/** Validate type + size + magic bytes (never trust the client's mime alone). */
export function checkFile(bytes: Uint8Array, mime: string): { ok: true; ext: string; mime: string } | { ok: false; error: string } {
  if (bytes.length === 0) return { ok: false, error: 'The file is empty.' }
  if (bytes.length > MAX_BYTES) return { ok: false, error: 'File is too large (max 5 MB).' }
  const h = (...b: number[]) => b.every((v, i) => bytes[i] === v)
  if (h(0xff, 0xd8, 0xff)) return { ok: true, ext: 'jpg', mime: 'image/jpeg' }
  if (h(0x89, 0x50, 0x4e, 0x47)) return { ok: true, ext: 'png', mime: 'image/png' }
  if (h(0x25, 0x50, 0x44, 0x46)) return { ok: true, ext: 'pdf', mime: 'application/pdf' }
  return { ok: false, error: 'Only JPG, PNG or PDF files are accepted.' }
}

export async function audit(bookingId: string, actor: string, action: string, note?: string, from?: string, to?: string) {
  const { error } = await supabaseAdmin.from('booking_audit_log').insert({ booking_id: bookingId, actor, action, note: note ?? null, from_value: from ?? null, to_value: to ?? null })
  if (error) console.error('[audit] insert failed:', error.message)
}

/** Store a document and make it the booking's single active one of its kind. */
export async function saveDocument(opts: {
  bookingId: string; kind: 'signed_bond' | 'id_proof'; idType?: IdType | null; bytes: Uint8Array
  mime: string; ext: string; originalName: string; source: 'dashboard' | 'email' | 'whatsapp' | 'admin'; actor: string
}): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  const path = `${opts.bookingId}/${opts.kind}/${randomUUID()}.${opts.ext}`
  const up = await supabaseAdmin.storage.from(DOC_BUCKET).upload(path, opts.bytes, { contentType: opts.mime, upsert: false })
  if (up.error) return { ok: false, error: 'Could not store the file. Please try again.', status: 500 }

  // Retire the previous active document (not allowed once verified).
  const { data: prev } = await supabaseAdmin.from('booking_documents').select('id, status')
    .eq('booking_id', opts.bookingId).eq('kind', opts.kind).is('superseded_by', null).neq('status', 'rejected')
  if (prev?.some(p => p.status === 'verified')) {
    await supabaseAdmin.storage.from(DOC_BUCKET).remove([path])
    return { ok: false, error: 'This document is already verified and cannot be replaced.', status: 409 }
  }
  if (prev?.length) await supabaseAdmin.from('booking_documents').update({ status: 'rejected', rejection_reason: 'Replaced by a newer upload' }).in('id', prev.map(p => p.id))

  const { data: row, error } = await supabaseAdmin.from('booking_documents').insert({
    booking_id: opts.bookingId, kind: opts.kind, id_type: opts.kind === 'id_proof' ? opts.idType : null,
    storage_bucket: DOC_BUCKET, storage_path: path, original_name: opts.originalName.slice(0, 120),
    mime_type: opts.mime, size_bytes: opts.bytes.length, source: opts.source, status: 'received',
  }).select('id').single()
  if (error || !row) {
    await supabaseAdmin.storage.from(DOC_BUCKET).remove([path])
    return { ok: false, error: 'Could not record the document.', status: 500 }
  }
  if (prev?.length) await supabaseAdmin.from('booking_documents').update({ superseded_by: row.id }).in('id', prev.map(p => p.id))
  await audit(opts.bookingId, opts.actor, `${opts.kind} received (${opts.source})`, opts.kind === 'id_proof' ? `ID type: ${opts.idType}` : undefined)
  return { ok: true, id: row.id }
}

/** Status-only view for customers (never paths or URLs). */
export async function documentSummary(bookingId: string) {
  const { data } = await supabaseAdmin.from('booking_documents')
    .select('id, kind, id_type, status, rejection_reason, original_name, uploaded_at, source, superseded_by')
    .eq('booking_id', bookingId).is('superseded_by', null).order('uploaded_at', { ascending: false })
  const live = (data ?? [])
  const pick = (k: string) => live.find(d => d.kind === k) ?? null
  let signed_bond = pick('signed_bond'), id_proof = pick('id_proof')
  // Bond already signed on the existing e-sign page counts as the signed bond (and its Aadhaar/passport upload as ID).
  const lb = await legacyBond(bookingId)
  if (lb) {
    const st = lb.document_status === 'approved' ? 'verified' : lb.document_status === 'rejected' ? 'rejected' : 'received'
    const mk = (name: string) => ({ id: 'legacy', kind: '', id_type: null, status: st, rejection_reason: null, original_name: name, uploaded_at: lb.submitted_at, source: 'dashboard', superseded_by: null })
    if (!signed_bond) signed_bond = mk('Signed on Bagdrop e-sign page') as never
    if (!id_proof && (lb.aadhaar_doc_path || lb.passport_doc_path)) id_proof = mk('Submitted with the e-sign bond') as never
  }
  return { signed_bond, id_proof }
}

/** Internal-only alert to the Bagdrop team (no customer message, no attachment, no document contents). */
export async function alertAdminsDocumentReceived(bookingId: string, kind: 'signed_bond' | 'id_proof', idType?: string | null) {
  try {
    const { sendEmail, ADMIN_EMAILS } = await import('@/lib/email')
    const { data: b } = await supabaseAdmin.from('bookings').select('tracking_id, customer_name, is_test').eq('id', bookingId).maybeSingle()
    if (!b || b.is_test) return
    const { data: l } = await supabaseAdmin.from('leads').select('id').eq('booking_id', bookingId).maybeSingle()
    const link = l?.id ? `https://www.bagdrop.co/admin/quotes/view/${l.id}` : 'https://www.bagdrop.co/admin/leads'
    const what = kind === 'signed_bond' ? 'Signed indemnity bond' : `Identity proof (${idType ?? 'document'})`
    const html = `<p><b>${what}</b> received for booking <b>${b.tracking_id}</b> (${b.customer_name}).</p><p>Please review and verify it in the admin: <a href="${link}">${link}</a></p><p style="color:#888;font-size:12px">The document itself is not attached for privacy.</p>`
    await Promise.all(ADMIN_EMAILS.map(a => sendEmail(a, `Document received — ${b.tracking_id}`, html, 'doc-received:' + b.tracking_id)))
  } catch (e) { console.error('[doc alert] failed (non-fatal):', e) }
}

/** Legacy e-sign bond (indemnity_bonds) — treated as a received/verified bond for the dashboard + gate. */
export async function legacyBond(bookingId: string) {
  const { data } = await supabaseAdmin.from('indemnity_bonds')
    .select('document_status, submitted_at, signed_pdf_path, aadhaar_doc_path, passport_doc_path')
    .eq('booking_id', bookingId).not('submitted_at', 'is', null).order('submitted_at', { ascending: false }).limit(1).maybeSingle()
  return data ?? null
}
