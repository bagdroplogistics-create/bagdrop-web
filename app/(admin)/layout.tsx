import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'Bagdrop Admin',
  robots: 'noindex, nofollow',
  // Lets the team install /admin on their phone's home screen as
  // "Bagdrop Admin" (opens full screen, like an app).
  manifest: '/admin.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Bagdrop Admin',
    statusBarStyle: 'default',
  },
  icons: {
    icon: '/admin-app/icon-192.png',
    apple: '/admin-app/apple-touch-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#FF6300',
  width: 'device-width',
  initialScale: 1,
}

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[#F5F7FA]">{children}</div>
}
