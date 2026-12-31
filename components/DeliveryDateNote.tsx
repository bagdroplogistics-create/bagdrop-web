import { deliveryDateProblem } from '@/lib/date-guard'

/** Red line under a delivery date box when it does not fit the pickup date. */
export function DeliveryDateNote({ pickup, delivery }: { pickup: string; delivery: string }) {
  const problem = deliveryDateProblem({ pickup, delivery })
  return problem ? <p role="alert" className="mt-1 text-xs text-red-500">{problem}</p> : null
}
