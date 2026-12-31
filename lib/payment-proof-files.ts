// Shared helper: turns booking-workflow payment-proof rows (payments.proof_url /
// proof_type / proof_urls, written by app/api/admin/bookings/[id]/payment-proof)
// into a flat list of files the Payment Received screens can show and download.

export type ProofFile = { url: string; filename: string; type: string }

type ProofRow = {
  payment_method?: string | null
  // Files added in Edit payment. Only read here from 'upload' rows, which the Payments
  // list can hide; every other row shows its own attachments itself.
  attachments?: { url: string; filename?: string; type?: string }[] | null
  proof_url?: string | null
  proof_type?: string | null
  proof_urls?: { url: string; type?: string; name?: string }[] | null
}

export function collectProofFiles(rows: ProofRow[]): ProofFile[] {
  const out: ProofFile[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    const entries =
      Array.isArray(r.proof_urls) && r.proof_urls.length > 0
        ? r.proof_urls
        : r.proof_url
          ? [{ url: r.proof_url, type: r.proof_type ?? '', name: '' }]
          : []
    const added = r.payment_method === 'upload' && Array.isArray(r.attachments)
      ? r.attachments.map(a => ({ url: a.url, type: a.type ?? '', name: a.filename ?? '' }))
      : []
    for (const e of [...entries, ...added]) {
      if (!e?.url || seen.has(e.url)) continue
      seen.add(e.url)
      const fromUrl = e.url.split('?')[0].split('/').pop() || ''
      out.push({ url: e.url, filename: e.name || fromUrl || 'payment-proof', type: e.type ?? '' })
    }
  }
  return out
}

/** A payment's own attachments plus its booking's proof files, each file once. */
export function allScreenshots(p: {
  attachments?: { url: string; filename: string; type: string }[] | null
  proof_files?: ProofFile[] | null
}): ProofFile[] {
  const seen = new Set<string>()
  return [...(p.attachments ?? []), ...(p.proof_files ?? [])]
    .filter(f => f.url && !seen.has(f.url) && !!seen.add(f.url))
    .map(f => ({ url: f.url, filename: f.filename, type: f.type }))
}
