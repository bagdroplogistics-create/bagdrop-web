'use client'

// Home page: every section respects the visitor's "reduce motion" setting.
import { MotionConfig } from 'framer-motion'

export function HomeMotion({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}
