// BAGDROP — Field Team portal layout. Not indexed; the shell does the sign-in gate.
import { Suspense, type ReactNode } from 'react'
import type { Metadata } from 'next'
import StaffShell from '@/components/staff/StaffShell'

export const metadata: Metadata = {
  title: 'Field Team',
  robots: { index: false, follow: false },
}

export default function TeamDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <StaffShell>{children}</StaffShell>
    </Suspense>
  )
}
