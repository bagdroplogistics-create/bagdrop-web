'use client'

// "Bags delivered" goes up by one every day by itself: 12,000 on 2 January 2027, 12,001 the next day, and so on.
// It changes at midnight India time. To correct the number, change START.
import * as React from 'react'

const START = { bags: 12000, day: '2027-01-02' }
const DAY = 86_400_000
const IST = 5.5 * 3_600_000

export function bagsOn(now: number) {
  const days = Math.floor((now + IST) / DAY) - Math.floor(Date.parse(START.day) / DAY)
  return START.bags + Math.max(0, days)
}
const show = (n: number) => `${n.toLocaleString('en-IN')}+`

/** Today's figure. Pages are built ahead of time, so the day is worked out in the visitor's browser. */
export function useBagsDelivered() {
  const [n, setN] = React.useState(START.bags)
  React.useEffect(() => {
    const set = () => setN(bagsOn(Date.now()))
    set()
    const t = setInterval(set, 60_000)
    return () => clearInterval(t)
  }, [])
  return show(n)
}

export const BagsDelivered = () => <>{useBagsDelivered()}</>
