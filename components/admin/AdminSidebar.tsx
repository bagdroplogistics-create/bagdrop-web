'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard, Package, Users, UserCheck, FileText,
  Receipt, CreditCard, BarChart3, Settings, LogOut,
  ChevronRight, Menu, X, Truck, Map, ClipboardList, Building2, Users2, Contact, Route, AlertTriangle, Plane,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { clearAdminSession } from '@/lib/admin-session'

// Founder spec, 2026-08-21: the CRM workflow group must appear in the
// EXACT order Lead → Payment Received → LR → Tripsheet → Invoice, matching
// the real booking pipeline (Lead → Payment Received → auto-create LR →
// Tripsheet → Invoice → Completed). Hrefs are unchanged — this is a
// reorder + relabel only, no functionality moved:
//   Leads      (/admin/leads)      → "Lead"
//   Payments   (/admin/payments)   → "Payment Received"
//   LR / GC    (/admin/lrs)        → "LR"
//   Trip Sheets(/admin/trip-sheets)→ "Tripsheet"
//   Invoices   (/admin/invoices)   → "Invoice"
const NAV = [
  {
    group: 'Operations',
    items: [
      { label: 'Dashboard & Bookings', href: '/admin',             icon: LayoutDashboard },
    ],
  },
  {
    group: 'Workflow',
    items: [
      { label: 'Lead',            href: '/admin/leads',      icon: Users      },
      // Group / Wedding Booking module (supabase/migrations/20260904_
      // group_bookings.sql) — separate from the Lead entry above since a
      // 50-150 bag group booking doesn't fit the single-guest Lead flow;
      // it still produces a normal linked Lead/Quote/Payment/LR/Tripsheet/
      // Invoice underneath, just with its own Guest & Bag manifest UI.
      { label: 'Payment Received', href: '/admin/payments',  icon: CreditCard },
      { label: 'LR',               href: '/admin/lrs',       icon: FileText   },
      { label: 'MGAS Codes',       href: '/admin/mgas',      icon: Plane      },
      { label: 'Tripsheet',        href: '/admin/trip-sheets', icon: Truck    },
      { label: 'Invoice',          href: '/admin/invoices',  icon: Receipt    },
    ],
  },
  {
    group: 'Analytics',
    items: [
      { label: 'Customers',  href: '/admin/customers', icon: UserCheck   },
      { label: 'Operations Center', href: '/admin/reports/operations', icon: ClipboardList },
      { label: 'Tracking Inspector', href: '/admin/tracking', icon: Route },
      { label: 'Reports',    href: '/admin/reports',   icon: BarChart3 },
      { label: 'Settings',   href: '/admin/settings',  icon: Settings  },
    ],
  },
  {
    group: 'Configuration',
    items: [
      { label: 'Route Pricing', href: '/admin/route-pricing', icon: Map },
      { label: 'LR Route Master', href: '/admin/lr-routes',   icon: Map },
      { label: 'Branches',       href: '/admin/branches',     icon: Building2 },
      { label: 'Vendors',        href: '/admin/vendors',      icon: Contact },
      { label: 'Field Team',     href: '/admin/field-ops',    icon: Contact },
      // Route Master / Trip Sheet Templates (founder spec BAGDROP-TRIPSHEET-
      // ROUTE-TEMPLATE-001, 2026-09-15) — "select route + enter bags" auto-
      // generation of Trip Expenses. See app/(admin)/admin/route-templates.
      { label: 'Route Templates', href: '/admin/route-templates', icon: Route },
    ],
  },
  {
    // Rare-use recovery tool, not day-to-day workflow — own small section so
    // it doesn't get lost inside Configuration, but stays visually separate
    // from the operational nav above it (2026-09-23, after a second/third
    // "Inquiry creation failed" incident made a one-click fix worth its own
    // entry — see app/(admin)/admin/repair/lost-inquiries).
    group: 'Tools',
    items: [
      { label: 'Lost Inquiries', href: '/admin/repair/lost-inquiries', icon: AlertTriangle },
    ],
  },
]

export function AdminSidebar() {
  const pathname = usePathname()
  const router   = useRouter()
  const [open, setOpen] = useState(false)

  function logout() {
    // Also forgets a "Keep me signed in" login on this device.
    clearAdminSession()
    router.replace('/admin/login')
  }

  // Name of the current section for the phone top bar.
  const currentLabel =
    NAV.flatMap(section => section.items).filter(item => isActive(item.href))
      .sort((a, b) => b.href.length - a.href.length)[0]?.label ?? 'Admin'

  function isActive(href: string) {
    if (href === '/admin') return pathname === '/admin'
    return pathname.startsWith(href)
  }

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center gap-2.5 border-b border-white/10 px-5 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-500 text-white">
          <img src="/logo-mark-white.png" alt="" aria-hidden="true" className="h-6 w-auto" />
        </div>
        <div>
          <p className="text-base font-black tracking-tight text-white">BAGDROP</p>
          <p className="text-xs font-semibold text-orange-400">Admin Panel</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV.map(section => (
          <div key={section.group}>
            <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-widest text-[#758195]">
              {section.group}
            </p>
            <ul className="space-y-0.5">
              {section.items.map(item => {
                const active = isActive(item.href)
                const Icon   = item.icon
                return (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                        active
                          ? 'bg-orange-500 text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      )}
                    >
                      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-white' : 'text-slate-400')} strokeWidth={1.75} />
                      {item.label}
                      {active && <ChevronRight className="ml-auto h-3.5 w-3.5 text-white/80" />}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Logout */}
      <div className="border-t border-white/10 p-3">
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-red-500/10 hover:text-red-300"
        >
          <LogOut className="h-4 w-4 shrink-0 text-slate-400" strokeWidth={1.75} />
          Logout
        </button>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop sidebar — print:hidden so it never appears in printed/PDF
          output from any /admin/* page (e.g. Leads "Print List", Quote
          print page). Purely additive, screen behavior unchanged. */}
      <aside className="hidden w-56 shrink-0 border-r border-[#223247] bg-[#172334] lg:flex lg:flex-col print:hidden">
        <SidebarContent />
      </aside>

      {/* Mobile: top bar (menu + current section) + drawer. A real bar
          instead of a floating button so it never covers page content. */}
      <div className="shrink-0 lg:hidden print:hidden">
        <div className="flex min-h-14 items-center gap-3 border-b border-gray-200 bg-white px-3 pt-[env(safe-area-inset-top)]">
          <button
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 bg-white"
          >
            <Menu className="h-5 w-5 text-gray-600" />
          </button>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500 text-white">
            <img src="/logo-mark-white.png" alt="" aria-hidden="true" className="h-5 w-auto" />
          </div>
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-gray-900">{currentLabel}</p>
        </div>

        {/* Overlay */}
        {open && (
          <div
            className="fixed inset-0 z-40 bg-black/40"
            onClick={() => setOpen(false)}
          />
        )}

        {/* Drawer */}
        <div className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 max-w-[85vw] bg-[#172334] shadow-xl transition-transform duration-200',
          open ? 'translate-x-0' : '-translate-x-full'
        )}>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
          <SidebarContent />
        </div>
      </div>
    </>
  )
}
