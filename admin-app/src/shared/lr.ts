// Kept identical to the website's lib/lr-constants.ts LR_STATUS_LABELS.
export const LR_STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
  generated:  { label: 'Generated',  color: '#2563eb', bg: '#dbeafe' },
  dispatched: { label: 'Dispatched', color: '#d97706', bg: '#fef3c7' },
  in_transit: { label: 'In Transit', color: '#7c3aed', bg: '#ede9fe' },
  delivered:  { label: 'Delivered',  color: '#16a34a', bg: '#dcfce7' },
  cancelled:  { label: 'Cancelled',  color: '#dc2626', bg: '#fee2e2' },
}

export const LR_STATUSES = ['generated', 'dispatched', 'in_transit', 'delivered', 'cancelled'] as const

export function lrStatusMeta(status: string) {
  return LR_STATUS_META[status] ?? { label: status, color: '#6b7280', bg: '#f3f4f6' }
}

// Same file name the website gives a saved LR: "GC no - Client name - Branch"
// (lib/lr-filename.ts).
export function lrFileName(lr: { lr_number?: string | null; consignor_name?: string | null; consignee_name?: string | null; branch_code?: string | null }) {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|.]/g, '').replace(/\s+/g, ' ').trim()
  const gc = clean(lr.lr_number ?? 'LR')
  const client = clean(lr.consignor_name || lr.consignee_name || '').toUpperCase()
  const branch = clean(lr.branch_code || (lr.lr_number ?? '').match(/^[A-Za-z]+/)?.[0] || '').toUpperCase()
  return [gc, client, branch].filter(Boolean).join(' - ') + '.pdf'
}

export function shortDate(d: string | null | undefined) {
  if (!d) return '—'
  const dt = new Date(d.length <= 10 ? `${d}T00:00:00` : d)
  if (isNaN(dt.getTime())) return d
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(dt)
}

// Same file name the website gives downloaded bag labels (lib/gc-labels.ts).
export function lrLabelsFileName(lr: { lr_number?: string | null }) {
  return `Bagdrop_Bag_Labels_${(lr.lr_number ?? 'LR').replace(/[^A-Za-z0-9_-]/g, '')}.pdf`
}
