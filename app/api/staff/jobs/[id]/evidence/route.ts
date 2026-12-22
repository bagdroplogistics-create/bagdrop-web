// BAGDROP — Field staff photo evidence upload.
// POST /api/staff/jobs/{bookingId}/evidence?type=pickup|delivery   (multipart, field "file")
// Stores the photo in a PRIVATE bucket and returns only its storage path. The path is
// then passed to the status update. Photos are never public; admin reads them through
// short-lived signed URLs. Type is checked from the file's own bytes, not the filename.
import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireStaff } from '@/lib/staff-auth'
import { checkFile } from '@/lib/booking-documents'
import { EVIDENCE_BUCKET } from '@/lib/field-ops'
import { JOB, OPERATIONAL_STATUSES, type JobType } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ERR = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff(req)
  if (a.res) return a.res
  const staff = a.staff

  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return ERR('Booking not found', 404)
  const type: JobType = req.nextUrl.searchParams.get('type') === 'delivery' ? 'delivery' : 'pickup'
  const cfg = JOB[type]

  const { data: booking } = await supabaseAdmin
    .from('bookings').select(`id, status, is_test, ${cfg.staffCol}`).eq('id', id).maybeSingle()
  const row = booking as unknown as Record<string, unknown> | null
  if (!row || !(row[cfg.staffCol] === staff.id || (staff.sees_all && row[cfg.staffCol] == null)) || !OPERATIONAL_STATUSES.includes(String(row.status)) || !!row.is_test !== staff.is_test) {
    return ERR('Booking not found', 404)
  }

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) return ERR('No photo received.', 400)

  const bytes = new Uint8Array(await file.arrayBuffer())
  const check = checkFile(bytes, file.type)
  if (!check.ok) return ERR(check.error, 400)
  if (check.ext === 'pdf') return ERR('Please send a photo (JPG or PNG).', 400)

  const path = `${id}/${type}/${randomUUID()}.${check.ext}`
  const up = await supabaseAdmin.storage.from(EVIDENCE_BUCKET).upload(path, bytes, { contentType: check.mime, upsert: false })
  if (up.error) {
    console.error('[staff/evidence] upload failed:', up.error.message)
    return ERR('Could not store the photo. Please try again.', 500)
  }
  return NextResponse.json({ ok: true, path }, { headers: { 'Cache-Control': 'no-store' } })
}
