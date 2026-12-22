// BAGDROP — temporary password for a new / reset field staff login (shown to admin once).
import { randomBytes } from 'crypto'

/** 12 characters, no look-alikes (0/O, 1/l/I). Staff are asked to change it on first use. */
export function tempPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  return Array.from(randomBytes(12), b => alphabet[b % alphabet.length]).join('')
}
