'use client'
// BAGDROP — Field staff sign-in (phase 2). Each staff member has their own account.
import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase'

export default function TeamLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error: authError } = await supabaseBrowser.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (authError) {
      setError('Email or password is incorrect.')
      return
    }
    router.replace('/team-dashboard')
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F7FA] px-5">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-[#E5EAF0] bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-orange-600">Bagdrop Field Team</p>
        <h1 className="mt-1 text-2xl font-bold text-[#172334]">Sign in</h1>
        <label className="mt-5 block text-sm font-semibold text-[#172334]">
          Email
          <input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[#E5EAF0] px-3 py-2.5 text-base focus:border-orange-400 focus:outline-none" />
        </label>
        <label className="mt-4 block text-sm font-semibold text-[#172334]">
          Password
          <input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[#E5EAF0] px-3 py-2.5 text-base focus:border-orange-400 focus:outline-none" />
        </label>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={busy}
          className="mt-6 w-full rounded-lg bg-orange-500 py-3 text-base font-semibold text-white shadow-sm hover:bg-orange-600 disabled:opacity-60">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
