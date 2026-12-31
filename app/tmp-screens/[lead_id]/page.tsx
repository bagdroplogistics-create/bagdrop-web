'use client'
/* eslint-disable */
// TEMPORARY sample page: made-up data, every admin request answered in the browser.
// Never merge. Nothing here reaches the server or the database.
import { useEffect, useState } from 'react'
import PaymentsPage from '../../(admin)/admin/payments/page'
import QuotePage from '../../(admin)/admin/quotes/view/[lead_id]/page'

const pic = (t: string, c: string) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="500"><rect width="300" height="500" fill="${c}"/><text x="30" y="250" font-size="28" fill="white">${t}</text></svg>`)
const booking: any = { id: 'b1', tracking_id: 'BDA-SAMPLE-1', status: 'payment_received', service_type: 'airport-to-doorstep', payment_status: 'pending', total_amount: 9450, customer_email: 'sample@example.com', customer_phone: '+910000000000', payment_verification_status: null, payment_verification_payment_id: null }
const lead: any = { id: 'L1', lead_number: 'BDL-SAMPLE', title: 'Mr.', name: 'Sample Customer', phone: '+910000000000', email: null, from_city: 'Mumbai', to_city: 'Goa', bags_count: 2, pickup_date: '2026-12-31', delivery_date: '2027-01-03', quote_number: 'QT-SAMPLE', quote_line_items: [], quote_total: 9450, quote_subtotal: 9000, quote_tax: 450, quote_date: '2026-12-31', booking_id: 'b1', created_at: '2026-12-31T05:00:00Z' }
const base = { title: 'Mr.', customer_phone: '+910000000000', payment_method: 'upi', payment_status: 'paid', payment_reference: null, notes: 'Marked Payment Received — Booking Workflow', verified_by: 'admin', verified_at: null, refund_amount: null, created_at: '2026-12-31T06:30:00Z', reporting_month_date: '2026-12-31', pickup_date: '2026-12-31', booking_id: 'b9', booking_tracking_id: 'BDA-SAMPLE-9', month_source: 'pickup_date', unused_amount: 0 }
const list: any[] = [
  { ...base, id: 'p1', payment_id: 'BDP-SAMPLE-1', customer_name: 'Sample Customer One', amount: 9450, attachments: [], proof_files: [{ url: pic('First half', '#0f766e'), filename: 'first-half.png', type: 'image' }] },
  { ...base, id: 'p2', payment_id: 'BDP-SAMPLE-2', customer_name: 'Sample Customer Two', amount: 5250, attachments: [], proof_files: [] },
]
const rows: any[] = [{ ...base, id: 'w1', booking_id: 'b1', payment_id: 'BDP-SAMPLE-W', customer_name: 'Sample Customer', amount: 9450, attachments: [] }]
const log: string[] = []

function mock() {
  sessionStorage.setItem('bagdrop_admin_key', 'sample')
  const J = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
  const real = window.fetch.bind(window)
  window.fetch = async (input: any, init?: any) => {
    const u = String(input?.url ?? input)
    if (!u.includes('/api/')) return real(input, init)
    const m = init?.method ?? 'GET'
    log.push(m + ' ' + u.replace(/[?&]key=[^&]*/, '')); window.dispatchEvent(new Event('samplelog'))
    if (m === 'POST' && u.includes('/attachments')) { const f = init.body.get('file') as File; const p = list.find(x => u.includes(x.id)); p.attachments = [...p.attachments, { url: URL.createObjectURL(f), filename: f.name, size: f.size, type: f.type, uploaded_at: '' }]; return J({ attachments: p.attachments }) }
    if (m === 'POST' && u.includes('/payment-proof')) {
      const fs = init.body.getAll('file') as File[]; const ents = fs.map(f => ({ url: URL.createObjectURL(f), type: 'image', name: f.name })); const to = init.body.get('add_to_payment')
      if (to) { const r = rows.find(x => x.id === to); r.proof_urls = [...(r.proof_urls ?? []), ...ents]; r.proof_url = r.proof_urls[0].url; return J({ added: ents.length }) }
      const r = { ...base, id: 'w2', booking_id: 'b1', payment_id: 'BDP-SAMPLE-U', payment_method: 'upload', payment_status: 'pending_verification', amount: 4725, proof_url: ents[0].url, proof_urls: ents, attachments: [] }; rows.unshift(r); return J({ payment: r })
    }
    if (m !== 'GET') return J({ payment: {}, booking })
    if (u.includes('booking_id=') && u.includes('/payments')) return J({ payments: rows })
    if (u.includes('/api/admin/payments')) return J({ payments: list, total: list.length })
    if (u.includes('/api/admin/leads/')) return J({ lead, booking, invoices: [] })
    return J({}, 404)
  }
}

function pick(files: [string, string][]) {
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type=file][multiple]')); const el = inputs[inputs.length - 1]
  Promise.all(files.map(async ([n, c]) => { const cv = document.createElement('canvas'); cv.width = 300; cv.height = 500; const x = cv.getContext('2d')!; x.fillStyle = c; x.fillRect(0, 0, 300, 500); x.fillStyle = '#fff'; x.font = '28px sans-serif'; x.fillText(n, 20, 250); const b = await new Promise<Blob>(r => cv.toBlob(b => r(b!), 'image/png')); return new File([b], n, { type: 'image/png' }) })).then(fs => {
    const dt = new DataTransfer(); fs.forEach(f => dt.items.add(f)); el.files = dt.files; el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

export default function Sample({ params }: { params: Promise<{ lead_id: string }> }) {
  const [which, setWhich] = useState(''); const [, tick] = useState(0)
  useEffect(() => { mock(); params.then(p => setWhich(p.lead_id)); const f = () => tick(n => n + 1); window.addEventListener('samplelog', f); return () => window.removeEventListener('samplelog', f) }, [params])
  if (!which) return null
  return (
    <div>
      <div className="fixed bottom-0 left-0 z-[100] flex gap-2 bg-black p-1 text-xs text-white">
        <button onClick={() => pick([['first-half.png', '#0f766e'], ['second-half.png', '#9a3412']])}>Sample: pick two</button>
        <button onClick={() => pick([['third.png', '#1d4ed8']])}>Sample: pick one more</button>
        <span>{log.filter(l => !l.startsWith('GET')).join(' ; ')}</span>
      </div>
      {which === 'payments' ? <PaymentsPage /> : <QuotePage />}
    </div>
  )
}
