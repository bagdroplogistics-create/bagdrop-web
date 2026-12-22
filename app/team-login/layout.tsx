import type { ReactNode } from 'react'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Field Team Sign in',
  robots: { index: false, follow: false },
}

export default function TeamLoginLayout({ children }: { children: ReactNode }) {
  return children
}
