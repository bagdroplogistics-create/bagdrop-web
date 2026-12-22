// BAGDROP — Field staff job rules (phase 2).
// Only these booking statuses count as operational jobs. Inquiries,
// quotes, cancelled and completed bookings never reach the field app.
export const OPERATIONAL_STATUSES = [
  'confirmed', 'indemnity_bond_signed', 'invoice_generated', 'invoice_sent',
  'pickup_scheduled', 'picked_up', 'in_transit', 'out_for_delivery',
  'driver_details_shared', 'delivered', 'trip_created',
] as const

export const PICKUP_STEPS = [
  'assigned', 'accepted', 'on_the_way', 'reached_pickup',
  'pickup_in_progress', 'pickup_completed',
] as const

export const DELIVERY_STEPS = [
  'assigned', 'accepted', 'on_the_way', 'reached_delivery',
  'delivery_in_progress', 'delivery_completed',
] as const

// Failure and reschedule can be reported from any step before completion.
export const EXCEPTION_STEPS = ['pickup_failed', 'delivery_failed', 'rescheduled_issue'] as const

/** Business date (Asia/Kolkata) as YYYY-MM-DD, offset by whole days. */
export function istDate(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d)
}

/** Returns an error message if moving from `current` to `next` is not allowed. */
export function checkTransition(
  steps: readonly string[],
  current: string | null,
  next: string,
): string | null {
  if (current === next) return 'Status already set. Duplicate update ignored.'
  if ((EXCEPTION_STEPS as readonly string[]).includes(next)) {
    if (current === steps[steps.length - 1]) return 'Job is already completed.'
    return null
  }
  if (!steps.includes(next as never)) return 'Unknown status for this job type.'
  // An unset status counts as the first step (assigned by admin).
  const from = current === null ? 0 : steps.indexOf(current as never)
  if (from === -1) return 'Current status is not a field step.'
  if (steps.indexOf(next as never) !== from + 1) return 'Steps must be done in order.'
  return null
}
