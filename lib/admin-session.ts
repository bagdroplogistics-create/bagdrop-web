/**
 * Admin sign-in storage for the phone app (installed /admin).
 *
 * Every admin page reads the key from sessionStorage ('bagdrop_admin_key').
 * sessionStorage is wiped whenever a phone closes the app, so the team would
 * have to type the key again every time. When "Keep me signed in on this
 * device" is ticked at login we also keep a copy in localStorage and copy it
 * back into sessionStorage before any admin page reads it.
 */

const KEY  = 'bagdrop_admin_key'
const ROLE = 'bagdrop_admin_role'

/** Copy a remembered sign-in back into sessionStorage (browser only). */
export function restoreAdminSession(): void {
  if (typeof window === 'undefined') return
  try {
    if (sessionStorage.getItem(KEY)) return
    const key = localStorage.getItem(KEY)
    if (!key) return
    sessionStorage.setItem(KEY, key)
    const role = localStorage.getItem(ROLE)
    if (role) sessionStorage.setItem(ROLE, role)
  } catch {
    // Storage blocked (private mode etc.) — fall back to normal login.
  }
}

/** Keep the sign-in on this device after the app is closed. */
export function rememberAdminSession(key: string, role: string): void {
  try {
    localStorage.setItem(KEY, key)
    localStorage.setItem(ROLE, role)
  } catch { /* ignore */ }
}

/** Sign out everywhere on this device. */
export function clearAdminSession(): void {
  try {
    sessionStorage.removeItem(KEY)
    sessionStorage.removeItem(ROLE)
    localStorage.removeItem(KEY)
    localStorage.removeItem(ROLE)
  } catch { /* ignore */ }
}
