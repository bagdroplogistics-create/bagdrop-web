'use client'

import { usePathname } from 'next/navigation'
import { AdminSidebar } from '@/components/admin/AdminSidebar'
import { InstallAppHint } from '@/components/admin/InstallAppHint'
import { restoreAdminSession } from '@/lib/admin-session'

// Runs in the browser as soon as the admin shell loads, before any admin
// page reads its key: brings back a "Keep me signed in" login after the
// phone app was closed.
restoreAdminSession()

// Wraps all /admin/* pages with the sidebar shell.
// Login page bypasses the shell and renders standalone.
export default function AdminShellLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isLogin  = pathname === '/admin/login'

  if (isLogin) {
    return <>{children}</>
  }

  return (
    // print:h-auto print:overflow-visible on both wrapper and <main> — the
    // screen layout pins this to exactly one viewport height with internal
    // scrolling (h-screen overflow-hidden), which would clip a printed
    // multi-page document (e.g. Leads "Print List") to a single page.
    // Screen behavior is unchanged; this only relaxes the constraint for
    // @media print.
    // On phones (below lg) the shell stacks: a slim top bar with the menu
    // button, then the page. On desktop it is the sidebar + page as before.
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#F5F7FA] lg:h-screen lg:flex-row print:h-auto print:overflow-visible">
      <AdminSidebar />
      <main className="admin-shell min-w-0 flex-1 overflow-y-auto overscroll-contain print:h-auto print:overflow-visible print:w-full">
        <InstallAppHint />
        {children}
      </main>
    </div>
  )
}
