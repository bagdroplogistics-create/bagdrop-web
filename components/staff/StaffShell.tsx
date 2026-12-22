'use client'
// BAGDROP — field portal shell: sign-in gate, header, menu (all 10 sections), bottom tabs.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { staffApi, StaffApiError } from '@/lib/staff-client'
import { Spinner } from './ui'

export interface StaffProfile { full_name: string; phone: string | null; email: string | null; is_test: boolean }
interface Ctx {
  staff: StaffProfile
  /** Turns any error into a message; signs the user out when the session is no longer valid. */
  handleError: (e: unknown) => string
  signOut: () => Promise<void>
}
const StaffContext = createContext<Ctx | null>(null)
export function useStaff(): Ctx {
  const c = useContext(StaffContext)
  if (!c) throw new Error('useStaff outside StaffShell')
  return c
}

const MENU: { href: string; label: string }[] = [
  { href: '/team-dashboard', label: 'Dashboard' },
  { href: '/team-dashboard/jobs?type=pickup&scope=today', label: "Today's Pickups" },
  { href: '/team-dashboard/jobs?type=delivery&scope=today', label: "Today's Deliveries" },
  { href: '/team-dashboard/jobs?type=pickup&scope=tomorrow', label: "Tomorrow's Pickups" },
  { href: '/team-dashboard/jobs?type=delivery&scope=tomorrow', label: "Tomorrow's Deliveries" },
  { href: '/team-dashboard/locations?type=pickup', label: 'Location-wise Pickups' },
  { href: '/team-dashboard/locations?type=delivery', label: 'Location-wise Deliveries' },
  { href: '/team-dashboard/jobs?type=pickup&scope=all', label: 'All My Assigned Jobs' },
  { href: '/team-dashboard/jobs?type=pickup&scope=completed', label: 'Completed Jobs' },
  { href: '/team-dashboard/profile', label: 'Profile / Logout' },
]

const TABS: { href: string; label: string; match: (p: string, s: URLSearchParams) => boolean }[] = [
  { href: '/team-dashboard', label: 'Home', match: p => p === '/team-dashboard' },
  { href: '/team-dashboard/jobs?type=pickup&scope=today', label: 'Pickups', match: (p, s) => p.endsWith('/jobs') && s.get('type') !== 'delivery' },
  { href: '/team-dashboard/jobs?type=delivery&scope=today', label: 'Deliveries', match: (p, s) => p.endsWith('/jobs') && s.get('type') === 'delivery' },
  { href: '/team-dashboard/locations?type=pickup', label: 'Locations', match: p => p.endsWith('/locations') },
]

export default function StaffShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()
  const [staff, setStaff] = useState<StaffProfile | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const signOut = useCallback(async () => {
    try { await staffApi('/api/staff/logout', { method: 'POST' }) } catch { /* still sign out locally */ }
    await supabaseBrowser.auth.signOut()
    router.replace('/team-login')
  }, [router])

  const handleError = useCallback((e: unknown): string => {
    if (e instanceof StaffApiError) {
      if (e.status === 401 || e.status === 403) {
        void supabaseBrowser.auth.signOut().then(() => router.replace('/team-login'))
      }
      return e.message
    }
    return 'Something went wrong. Please try again.'
  }, [router])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data } = await supabaseBrowser.auth.getSession()
      if (!data.session) { router.replace('/team-login'); return }
      try {
        const r = await staffApi<{ staff: StaffProfile }>('/api/staff/session')
        if (!cancelled) setStaff(r.staff)
      } catch (e) {
        if (!cancelled) handleError(e)
      }
    })()
    return () => { cancelled = true }
  }, [router, handleError])

  useEffect(() => { setMenuOpen(false) }, [pathname, search])

  if (!staff) return <div className="min-h-screen bg-[#F4F6FA]"><Spinner label="Signing you in…" /></div>

  return (
    <StaffContext.Provider value={{ staff, handleError, signOut }}>
      <div className="min-h-screen bg-[#F4F6FA] pb-24 text-[#111827]">
        <header className="sticky top-0 z-30 bg-[#0F2040] text-white shadow">
          <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
            <Link href="/team-dashboard" className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/bagdrop-logo-full.png" alt="Bagdrop" className="h-10 w-auto rounded-md bg-white px-2 py-1" />
            </Link>
            <div className="flex items-center gap-3">
              <span className="max-w-[9rem] truncate text-sm text-white/80">{staff.full_name}</span>
              <button onClick={() => setMenuOpen(o => !o)} aria-label="Menu" className="rounded-lg bg-white/10 px-3 py-2 text-sm font-bold">
                {menuOpen ? '✕' : '☰'}
              </button>
            </div>
          </div>
          {staff.is_test && <div className="bg-amber-400 py-1 text-center text-xs font-bold text-black">TEST ACCOUNT — you only see test bookings</div>}
          {menuOpen && (
            <nav className="border-t border-white/10 bg-[#0F2040]">
              <ul className="mx-auto max-w-3xl divide-y divide-white/10">
                {MENU.map(m => (
                  <li key={m.href}>
                    <Link href={m.href} className="block px-5 py-3.5 text-base font-semibold hover:bg-white/10">{m.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </header>

        <main className="mx-auto max-w-3xl px-4 py-5">{children}</main>

        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white">
          <ul className="mx-auto grid max-w-3xl grid-cols-4">
            {TABS.map(t => {
              const on = t.match(pathname, search)
              return (
                <li key={t.label}>
                  <Link href={t.href} className={`block py-3.5 text-center text-sm font-bold ${on ? 'text-[#FF6300]' : 'text-gray-500'}`}>
                    {t.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </StaffContext.Provider>
  )
}
