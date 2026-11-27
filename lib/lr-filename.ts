// BAGDROP — default file name for a saved LR PDF:  "GC no - Client name - Branch"
// e.g. "MUM26CM074 - MS DHRUVA PATEL - MUM" (founder request 2026-11-27).
// Client = the consignor (the customer who booked); falls back to the consignee.
// Branch = the LR's branch code, else the letters at the start of the GC number.

interface LrNameFields {
  lr_number?: string | null
  consignor_name?: string | null
  consignee_name?: string | null
  branch_code?: string | null
}

// Characters Windows/macOS don't allow in file names, plus dots from "Ms." / "Mr."
const clean = (s: string) => s.replace(/[\\/:*?"<>|.]/g, '').replace(/\s+/g, ' ').trim()

export function lrFileBase(lr: LrNameFields): string {
  const gc = clean(lr.lr_number ?? 'LR')
  const client = clean(lr.consignor_name || lr.consignee_name || '').toUpperCase()
  const branch = clean(lr.branch_code || (lr.lr_number ?? '').match(/^[A-Za-z]+/)?.[0] || '').toUpperCase()
  return [gc, client, branch].filter(Boolean).join(' - ')
}
