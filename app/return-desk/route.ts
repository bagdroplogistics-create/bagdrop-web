import html from '@/lib/return-desk-html'

// Y2K return collection checklist (Taj Aravali to Mumbai, 19 Dec 2026).
// A single self-contained page; guest data inside it is encrypted and opens
// only with the team passphrase. Saves go through /api/return-desk.
export const dynamic = 'force-static'

export function GET() {
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
