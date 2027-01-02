'use client'

// One entrance for lists on inner pages: items settle in one after another, once.
import { MotionConfig, motion } from 'framer-motion'

const FROM = { up: { opacity: 0, y: 26 }, left: { opacity: 0, x: -36 }, right: { opacity: 0, x: 36 }, flip: { opacity: 0, rotateX: -75 } } as const

export function Reveal({ children, from = 'up', order = 0, className, as = 'div' }: { children: React.ReactNode; from?: keyof typeof FROM; order?: number; className?: string; as?: 'div' | 'li' }) {
  const Tag = as === 'li' ? motion.li : motion.div
  return (
    <MotionConfig reducedMotion="user">
      <Tag className={className} style={from === 'flip' ? { transformPerspective: 900, transformOrigin: 'top' } : undefined} initial={FROM[from]} whileInView={{ opacity: 1, x: 0, y: 0, rotateX: 0 }} viewport={{ once: true, margin: '-50px' }}
        transition={{ duration: 0.55, delay: order * 0.07, ease: [0.22, 1, 0.36, 1] }}>{children}</Tag>
    </MotionConfig>
  )
}
