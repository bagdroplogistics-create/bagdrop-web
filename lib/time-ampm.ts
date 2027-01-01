// Pure helpers for the AM/PM time picker.
export interface TimeParts { h: string; m: string; p: '' | 'AM' | 'PM' }

/** "13:30" → { h: '1', m: '30', p: 'PM' } */
export function from24(v: string | null | undefined): TimeParts {
  const x = /^([01]\d|2[0-3]):([0-5]\d)/.exec(v ?? '')
  if (!x) return { h: '', m: '', p: '' }
  const n = Number(x[1])
  return { h: String(n % 12 || 12), m: x[2], p: n < 12 ? 'AM' : 'PM' }
}

/** { h: '1', m: '30', p: 'PM' } → "13:30"; '' while anything is still unchosen. */
export function to24(t: TimeParts): string {
  if (!t.h || !t.m || !t.p) return ''
  return `${String((Number(t.h) % 12) + (t.p === 'PM' ? 12 : 0)).padStart(2, '0')}:${t.m}`
}
