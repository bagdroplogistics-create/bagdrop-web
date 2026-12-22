'use client'
// BAGDROP — Field staff profile, password change, sign out.
import { useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { emailToUsername } from '@/lib/staff-username'
import { useStaff } from '@/components/staff/StaffShell'

export default function ProfilePage() {
  const { staff, signOut } = useStaff()
  const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)
  async function change() {
    if (pw.length < 8) { setMsg('Use at least 8 characters.'); return }
    setBusy(true)
    const { error } = await supabaseBrowser.auth.updateUser({ password: pw })
    setBusy(false); setMsg(error ? 'Could not change the password. Try signing in again.' : 'Password changed.'); if (!error) setPw('')
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">Profile</h1>
      <div className="rounded-2xl border border-[#EAEAEA] bg-white p-5 text-sm">
        <p className="text-lg font-bold">{staff.full_name}</p>{emailToUsername(staff.email) !== staff.full_name && <p className="text-gray-600">{emailToUsername(staff.email)}</p>}<p className="text-gray-600">{staff.phone ?? 'No phone on file'}</p>
      </div>
      <div className="rounded-2xl border border-[#EAEAEA] bg-white p-5">
        <label className="block text-sm font-semibold">New password
          <input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" /></label>
        {msg && <p className="mt-2 text-sm font-semibold">{msg}</p>}
        <button disabled={busy} onClick={change} className="mt-3 h-12 w-full rounded-xl bg-[#0B1426] font-bold text-white">Change password</button>
      </div>
      <button onClick={signOut} className="h-12 w-full rounded-xl border-2 border-red-200 bg-white text-base font-bold text-red-700">Sign out</button>
    </div>
  )
}
