// Customer: submit the signed indemnity bond and ONE identity proof; see their review status.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'
import { alertAdminsDocumentReceived, checkFile, documentSummary, saveDocument, ID_TYPES, type IdType } from '@/lib/booking-documents'

async function load(req: NextRequest, tracking: string) {
  const me = await getCustomer(req)
  if (!me) return { err: NextResponse.json({ error: 'Please sign in.' }, { status: 401 }) }
  const { data: b } = await supabaseAdmin.from('bookings').select('id, status, customer_phone, customer_email').eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b)) return { err: NextResponse.json({ error: 'Booking not found.' }, { status: 404 }) }
  return { b }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const r = await load(req, tracking); if (r.err) return r.err
  return NextResponse.json(await documentSummary(r.b!.id))
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const r = await load(req, tracking); if (r.err) return r.err
  const b = r.b!
  // Documents are collected once the customer has accepted the quotation.
  if (['inquiry', 'quote_created', 'quote_sent', 'cancelled', 'rejected'].includes(b.status)) {
    return NextResponse.json({ error: 'Documents can be submitted after you accept the quotation.' }, { status: 409 })
  }
  const form = await req.formData().catch(() => null)
  const kind = String(form?.get('kind') ?? '')
  const file = form?.get('file')
  if ((kind !== 'signed_bond' && kind !== 'id_proof') || !(file instanceof File)) return NextResponse.json({ error: 'Choose a document and a file.' }, { status: 400 })
  let idType: IdType | null = null
  if (kind === 'id_proof') {
    idType = String(form?.get('id_type') ?? '') as IdType
    if (!ID_TYPES.includes(idType)) return NextResponse.json({ error: 'Select which identity document you are uploading.' }, { status: 400 })
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const chk = checkFile(bytes, file.type)
  if (!chk.ok) return NextResponse.json({ error: chk.error }, { status: 400 })
  const saved = await saveDocument({ bookingId: b.id, kind, idType, bytes, mime: chk.mime, ext: chk.ext, originalName: file.name, source: 'dashboard', actor: 'customer' })
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status })
  await alertAdminsDocumentReceived(b.id, kind, idType)
  return NextResponse.json({ ok: true, ...(await documentSummary(b.id)) })
}
