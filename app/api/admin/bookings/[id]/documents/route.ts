// Admin: list documents (5-minute signed links), record an externally received document, verify / reject.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getAdminRole } from '@/lib/admin-auth'
import { audit, checkFile, DOC_BUCKET, ID_TYPES, legacyBond, saveDocument, type IdType } from '@/lib/booking-documents'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!getAdminRole(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const { data, error } = await supabaseAdmin.from('booking_documents').select('*').eq('booking_id', id).order('uploaded_at', { ascending: false })
  const lb = await legacyBond(id)
  let legacy: Record<string, unknown> | null = null
  if (lb) {
    const sign = async (path: string | null, bucket = 'indemnity-documents') => path ? (await supabaseAdmin.storage.from(bucket).createSignedUrl(path, 300)).data?.signedUrl ?? null : null
    legacy = { document_status: lb.document_status, submitted_at: lb.submitted_at, bond_url: await sign(lb.signed_pdf_path), id_url: await sign(lb.aadhaar_doc_path ?? lb.passport_doc_path) }
  }
  if (error) return NextResponse.json({ documents: [], legacy, note: 'Documents table not available yet.' })
  const docs = await Promise.all((data ?? []).map(async d => {
    const { data: s } = await supabaseAdmin.storage.from(DOC_BUCKET).createSignedUrl(d.storage_path, 300)
    return { ...d, storage_path: undefined, url: s?.signedUrl ?? null }
  }))
  return NextResponse.json({ documents: docs, legacy })
}

// Record a document that arrived by email / WhatsApp (admin attaches the file).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const role = getAdminRole(req); if (!role) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const form = await req.formData().catch(() => null)
  const kind = String(form?.get('kind') ?? ''), source = String(form?.get('source') ?? 'admin'), file = form?.get('file')
  if ((kind !== 'signed_bond' && kind !== 'id_proof') || !(file instanceof File)) return NextResponse.json({ error: 'kind and file are required.' }, { status: 400 })
  if (!['email', 'whatsapp', 'admin'].includes(source)) return NextResponse.json({ error: 'Invalid source.' }, { status: 400 })
  const idType = (kind === 'id_proof' ? String(form?.get('id_type') ?? '') : null) as IdType | null
  if (kind === 'id_proof' && !ID_TYPES.includes(idType as IdType)) return NextResponse.json({ error: 'id_type is required.' }, { status: 400 })
  const bytes = new Uint8Array(await file.arrayBuffer()); const chk = checkFile(bytes, file.type)
  if (!chk.ok) return NextResponse.json({ error: chk.error }, { status: 400 })
  const saved = await saveDocument({ bookingId: id, kind, idType, bytes, mime: chk.mime, ext: chk.ext, originalName: file.name, source: source as never, actor: role })
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status })
  return NextResponse.json({ ok: true, id: saved.id })
}

// { doc_id, action: 'review' | 'verify' | 'reject', reason? }
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const role = getAdminRole(req); if (!role) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const b = await req.json().catch(() => null)
  const status = b?.action === 'verify' ? 'verified' : b?.action === 'reject' ? 'rejected' : b?.action === 'review' ? 'under_review' : null
  if (!b?.doc_id || !status) return NextResponse.json({ error: 'doc_id and a valid action are required.' }, { status: 400 })
  if (status === 'rejected' && !String(b.reason ?? '').trim()) return NextResponse.json({ error: 'Please give a reason so the customer knows what to fix.' }, { status: 400 })
  const { data: d } = await supabaseAdmin.from('booking_documents').select('id, kind, status').eq('id', b.doc_id).eq('booking_id', id).maybeSingle()
  if (!d) return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  const { error } = await supabaseAdmin.from('booking_documents').update({
    status, rejection_reason: status === 'rejected' ? String(b.reason).slice(0, 300) : null,
    reviewed_by: role, reviewed_at: new Date().toISOString(),
  }).eq('id', d.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await audit(id, role, `${d.kind} ${status}`, b.reason, d.status, status)
  return NextResponse.json({ ok: true })
}
