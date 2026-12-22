'use client'
// BAGDROP — Field staff sign-in. Separate from the admin login; each person has their own account.
import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { usernameToEmail } from '@/lib/staff-username'

export default function TeamLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { data, error: authError } = await supabaseBrowser.auth.signInWithPassword({ email: usernameToEmail(email), password })
      if (authError || !data.session) { setError('Username or password is incorrect.'); return }

      // The server decides whether this login is an active field staff account (and records the login).
      const res = await fetch('/api/staff/session', {
        method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}` }, cache: 'no-store',
      })
      if (!res.ok) {
        const out = await res.json().catch(() => ({})) as { error?: string }
        await supabaseBrowser.auth.signOut()
        setError(out.error ?? 'Could not sign you in. Please try again.')
        return
      }
      router.replace('/team-dashboard')
    } catch {
      setError('No connection. Please check your internet and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#FAFAF8] px-5 pb-10">
      <div className="mx-auto flex max-w-md flex-col">
        <div className="mt-14 flex flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/bagdrop-logo-full.png" alt="Bagdrop" className="h-48 w-auto" />
        </div>

        <form onSubmit={submit} className="mt-8 rounded-2xl bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold text-[#0F2040]">Sign in</h1>
          <p className="mt-1 text-sm text-gray-500">Use your own username and password to see your pickup and delivery jobs.</p>

          <label className="mt-6 block text-sm font-semibold text-[#111827]">
            Username
            <input type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-4 py-3 text-base focus:border-[#FF6300] focus:outline-none" />
          </label>

          <label className="mt-4 block text-sm font-semibold text-[#111827]">
            Password
            <div className="relative mt-1.5">
              <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-white px-4 py-3 pr-16 text-base focus:border-[#FF6300] focus:outline-none" />
              <button type="button" onClick={() => setShowPassword(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#FF6300]">
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>

          {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}

          <button type="submit" disabled={busy}
            className="mt-6 w-full rounded-lg bg-[#FF6300] py-3.5 text-base font-bold text-white shadow-sm hover:bg-[#E55A00] disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="mt-4 text-center text-xs text-gray-500">Forgot your password? Ask your supervisor to reset it.</p>
        </form>

        <p className="mt-8 text-center text-xs text-gray-500">Bagdrop · Authorised personnel only</p>
      </div>
    </main>
  )
}
