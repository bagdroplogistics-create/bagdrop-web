'use client'
// BAGDROP — field portal shell: sign-in gate, header, menu (all 10 sections), bottom tabs.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { staffApi, StaffApiError } from '@/lib/staff-client'
import { CalendarCheck, ListChecks, MapPin, Menu, UserRound, X } from 'lucide-react'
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
  { href: '/team-dashboard', label: 'Today' },
  { href: '/team-dashboard/jobs?type=pickup&scope=today', label: "Today's Pickups" },
  { href: '/team-dashboard/jobs?type=delivery&scope=today', label: "Today's Deliveries" },
  { href: '/team-dashboard/jobs?type=pickup&scope=tomorrow', label: "Tomorrow's Pickups" },
  { href: '/team-dashboard/jobs?type=delivery&scope=tomorrow', label: "Tomorrow's Deliveries" },
  { href: '/team-dashboard/locations?type=pickup', label: 'Pickups by city' },
  { href: '/team-dashboard/locations?type=delivery', label: 'Deliveries by city' },
  { href: '/team-dashboard/jobs?type=pickup&scope=all', label: 'All my tasks' },
  { href: '/team-dashboard/jobs?type=pickup&scope=completed', label: 'Completed tasks' },
  { href: '/team-dashboard/profile', label: 'Profile and sign out' },
]

const TABS: { href: string; label: string; Icon: typeof Menu; match: (p: string) => boolean }[] = [
  { href: '/team-dashboard', label: 'Today', Icon: CalendarCheck, match: p => p === '/team-dashboard' },
  { href: '/team-dashboard/jobs?type=pickup&scope=today', label: 'Tasks', Icon: ListChecks, match: p => p.startsWith('/team-dashboard/job') },
  { href: '/team-dashboard/locations?type=pickup', label: 'By city', Icon: MapPin, match: p => p.endsWith('/locations') },
  { href: '/team-dashboard/profile', label: 'Profile', Icon: UserRound, match: p => p.endsWith('/profile') },
]

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase() || 'B'
}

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

  if (!staff) return <div className="min-h-screen bg-[#F4F5F7]"><Spinner label="Opening…" /></div>

  return (
    <StaffContext.Provider value={{ staff, handleError, signOut }}>
      <div className="min-h-screen bg-[#F4F5F7] pb-24 font-[family-name:var(--font-inter)] text-[#0B1426]">
        <header className="sticky top-0 z-30 border-b border-[#EAEAEA] bg-white">
          <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-2">
            <Link href="/team-dashboard" aria-label="Bagdrop, today">
              {/* The full Bagdrop logo, only scaled. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/bagdrop-logo-full.png" alt="Bagdrop" className="h-12 w-auto" />
            </Link>
            <div className="flex items-center gap-2">
              <span title={staff.full_name} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0B1426] text-sm font-bold text-white">{initials(staff.full_name)}</span>
              <button onClick={() => setMenuOpen(o => !o)} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#EAEAEA] text-[#0B1426]">
                {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
              </button>
            </div>
          </div>
          {staff.is_test && <div className="bg-amber-400 py-1 text-center text-xs font-bold text-black">TEST ACCOUNT: you only see test bookings</div>}
          {menuOpen && (
            <nav className="border-t border-[#EAEAEA] bg-white">
              <ul className="mx-auto max-w-3xl divide-y divide-[#EAEAEA]">
                {MENU.map(m => (
                  <li key={m.href}>
                    <Link href={m.href} className="block px-5 py-3.5 text-base font-semibold text-[#0B1426] active:bg-slate-50">{m.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </header>

        <main className="mx-auto max-w-3xl px-4 py-4">{children}</main>

        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[#EAEAEA] bg-white pb-[env(safe-area-inset-bottom)]">
          <ul className="mx-auto grid max-w-3xl grid-cols-4">
            {TABS.map(t => {
              const on = t.match(pathname)
              return (
                <li key={t.label}>
                  <Link href={t.href} aria-current={on ? 'page' : undefined}
                    className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] ${on ? 'font-bold text-[#FF6300]' : 'font-semibold text-slate-500'}`}>
                    <t.Icon size={22} aria-hidden="true" />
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
