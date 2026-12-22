// BAGDROP — staff sign in with a simple username. Supabase Auth needs an email, so the username is
// stored behind an internal address on a domain we never send mail to. Staff never see or type it.
export const STAFF_DOMAIN = 'staff.bagdrop.co'

export function cleanUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '')
}
export function isValidUsername(u: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(u)
}
export function usernameToEmail(raw: string): string {
  const u = cleanUsername(raw)
  return u.includes('@') ? u : `${u}@${STAFF_DOMAIN}`
}
export function emailToUsername(email: string | null | undefined): string {
  const e = email ?? ''
  return e.toLowerCase().endsWith('@' + STAFF_DOMAIN) ? e.slice(0, e.indexOf('@')) : e
}
