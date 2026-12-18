// Shared admin button styles. Every admin page should use these instead of
// hand-written button classes, so primary / secondary / danger look the same
// everywhere in the admin module.
export type AdminButtonVariant = 'primary' | 'secondary' | 'danger' | 'danger-solid' | 'ghost'
export type AdminButtonSize = 'sm' | 'md'

const BASE =
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap ' +
  'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ' +
  'focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50'

const VARIANT: Record<AdminButtonVariant, string> = {
  primary: 'bg-orange-500 text-white shadow-sm hover:bg-orange-600',
  secondary: 'border border-[#E5EAF0] bg-white text-[#172334] shadow-sm hover:bg-[#F5F7FA]',
  danger: 'border border-red-200 bg-white text-red-600 hover:bg-red-50',
  'danger-solid': 'bg-red-600 text-white shadow-sm hover:bg-red-700',
  ghost: 'text-[#758195] hover:bg-[#F5F7FA] hover:text-[#172334]',
}

const SIZE: Record<AdminButtonSize, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
}

export function adminButtonClass(
  variant: AdminButtonVariant = 'secondary',
  size: AdminButtonSize = 'md',
  extra = ''
): string {
  return [BASE, SIZE[size], VARIANT[variant], extra].filter(Boolean).join(' ')
}
