// Shared helper: turns booking-workflow payment-proof rows (payments.proof_url /
// proof_type / proof_urls, written by app/api/admin/bookings/[id]/payment-proof)
// into a flat list of files the Payment Received screens can show and download.

export type ProofFile = { url: string; filename: string; type: string }

type ProofRow = {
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
    for (const e of entries) {
      if (!e?.url || seen.has(e.url)) continue
      seen.add(e.url)
      const fromUrl = e.url.split('?')[0].split('/').pop() || ''
      out.push({ url: e.url, filename: e.name || fromUrl || 'payment-proof', type: e.type ?? '' })
    }
  }
  return out
}
