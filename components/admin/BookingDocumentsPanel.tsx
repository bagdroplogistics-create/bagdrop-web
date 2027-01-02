'use client'
// Admin: signed indemnity bond + identity proof — preview, verify / reject, record external receipt.
import { useCallback, useEffect, useState } from 'react'

type Doc = { id: string; kind: 'signed_bond' | 'id_proof'; id_type: string | null; status: string; rejection_reason: string | null; original_name: string | null; uploaded_at: string; source: string; superseded_by: string | null; url: string | null; reviewed_by: string | null }
const ID_LABEL: Record<string, string> = { voter_id: 'Voter ID Card', aadhaar: 'Aadhaar Card', passport: 'Passport', pan: 'PAN Card (not accepted)' }
const COLOR: Record<string, string> = { verified: '#15803d', rejected: '#b91c1c', under_review: '#1d4ed8', received: '#b45309', pending: '#6b7280' }

export default function BookingDocumentsPanel({ adminKey, bookingId }: { adminKey: string; bookingId: string }) {
  const [docs, setDocs] = useState<Doc[]>([]); const [legacy, setLegacy] = useState<{ document_status: string; submitted_at: string; bond_url: string | null; id_url: string | null } | null>(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState<'signed_bond' | 'id_proof'>('signed_bond'); const [idType, setIdType] = useState('voter_id'); const [source, setSource] = useState('email')
  const base = `/api/admin/bookings/${bookingId}/documents?key=${encodeURIComponent(adminKey)}`

  const load = useCallback(async () => {
    const r = await fetch(base); const d = await r.json().catch(() => ({})); setDocs((d.documents ?? []).filter((x: Doc) => !x.superseded_by)); setLegacy(d.legacy ?? null)
  }, [base])
  useEffect(() => { if (adminKey) load() }, [adminKey, load])

  const act = async (doc_id: string, action: 'review' | 'verify' | 'reject') => {
    let reason = ''
    if (action === 'reject') { reason = prompt('Reason for rejection (shown to the customer):') ?? ''; if (!reason.trim()) return }
    setBusy(true)
    const r = await fetch(base, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ doc_id, action, reason }) })
    const d = await r.json().catch(() => ({})); setBusy(false); setMsg(r.ok ? '' : d.error ?? 'Failed'); load()
  }
  const upload = async (file: File | undefined) => {
    if (!file) return
    const f = new FormData(); f.append('kind', kind); f.append('source', source); f.append('file', file); if (kind === 'id_proof') f.append('id_type', idType)
    setBusy(true); const r = await fetch(base, { method: 'POST', body: f }); const d = await r.json().catch(() => ({})); setBusy(false)
    setMsg(r.ok ? 'Recorded.' : d.error ?? 'Upload failed'); load()
  }

  const row = (k: 'signed_bond' | 'id_proof') => {
    const d = docs.filter(x => x.kind === k && x.status !== 'rejected')[0] ?? docs.find(x => x.kind === k)
    const label = k === 'signed_bond' ? 'Signed indemnity bond' : `Identity proof${d?.id_type ? ' — ' + (ID_LABEL[d.id_type] ?? d.id_type) : ''}`
    return (
      <div key={k} style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: 10, marginBottom: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 13 }}>{label}</div>
        {!d ? (legacy && (k === 'signed_bond' || legacy.id_url)
          ? <div style={{ color: '#15803d', fontSize: 12 }}>✓ Covered by the e-sign bond above ({legacy.document_status === 'approved' ? 'approved' : 'review it in the Indemnity Bond section'}). Upload here only to replace it.</div>
          : <div style={{ color: '#6b7280', fontSize: 12 }}>Pending — not received</div>) : (
          <>
            <div style={{ fontSize: 12, color: COLOR[d.status] ?? '#374151', fontWeight: 700 }}>{d.status.replace('_', ' ').toUpperCase()} · via {d.source} · {new Date(d.uploaded_at).toLocaleString('en-IN')}</div>
            {d.rejection_reason && <div style={{ fontSize: 12, color: '#b91c1c' }}>Reason: {d.rejection_reason}</div>}
            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
              {d.url && <a href={d.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, padding: '4px 10px', border: '1px solid #d1d5db', borderRadius: 8 }}>Preview / download</a>}
              {d.status !== 'verified' && d.status !== 'rejected' && <>
                <button disabled={busy} onClick={() => act(d.id, 'review')} style={{ fontSize: 12, padding: '4px 10px' }}>Under review</button>
                <button disabled={busy} onClick={() => act(d.id, 'verify')} style={{ fontSize: 12, padding: '4px 10px', background: '#16a34a', color: '#fff', borderRadius: 8 }}>Verify</button>
                <button disabled={busy} onClick={() => act(d.id, 'reject')} style={{ fontSize: 12, padding: '4px 10px', background: '#dc2626', color: '#fff', borderRadius: 8 }}>Reject / re-upload</button>
              </>}
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="no-print mx-auto mt-6 w-full max-w-6xl px-6">
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
        <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>Documents — signed bond &amp; identity proof</div>
        {legacy && (
          <div style={{ border: '1px solid #bfdbfe', background: '#eff6ff', borderRadius: 10, padding: 10, marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>Signed bond (Bagdrop e-sign page)</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: legacy.document_status === 'approved' ? '#15803d' : legacy.document_status === 'rejected' ? '#b91c1c' : '#b45309' }}>
              {legacy.document_status === 'approved' ? 'VERIFIED' : legacy.document_status.replace('_', ' ').toUpperCase()} · submitted {new Date(legacy.submitted_at).toLocaleString('en-IN')}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              {legacy.bond_url && <a href={legacy.bond_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, padding: '4px 10px', border: '1px solid #d1d5db', borderRadius: 8 }}>Signed bond PDF</a>}
              {legacy.id_url && <a href={legacy.id_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, padding: '4px 10px', border: '1px solid #d1d5db', borderRadius: 8 }}>ID uploaded with bond</a>}
            </div>
            <div style={{ fontSize: 11, color: '#6b7280', marginTop: 4 }}>Approve / reject this one in the existing Indemnity Bond section of the workflow below.</div>
          </div>
        )}
        {row('signed_bond')}{row('id_proof')}
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>Record a document received by email / WhatsApp</summary>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'center', fontSize: 12 }}>
            <select value={kind} onChange={e => setKind(e.target.value as never)}><option value="signed_bond">Signed bond</option><option value="id_proof">Identity proof</option></select>
            {kind === 'id_proof' && <select value={idType} onChange={e => setIdType(e.target.value)}>{Object.entries(ID_LABEL).filter(([v]) => v !== 'pan').map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
            <select value={source} onChange={e => setSource(e.target.value)}><option value="email">Received by email</option><option value="whatsapp">Received on WhatsApp</option><option value="admin">Other</option></select>
            <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e => upload(e.target.files?.[0])} />
          </div>
        </details>
        {msg && <div style={{ fontSize: 12, marginTop: 6, color: '#b91c1c' }}>{msg}</div>}
        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 6 }}>Uploading never marks a document verified — only your Verify click does. Files are private; links expire in 5 minutes.</div>
      </div>
    </div>
  )
}
