'use client'

import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'

// Chrome/Edge on Android fire this before showing their own install prompt.
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISSED = 'bagdrop_admin_install_hint_dismissed'

/**
 * Small banner on phones inviting the team to install the admin as an app
 * ("Bagdrop Admin" on the home screen). Hidden on desktop, once installed,
 * and after it is closed on this device.
 */
export function InstallAppHint() {
  const [show, setShow]         = useState(false)
  const [isIos, setIsIos]       = useState(false)
  const [promptEvt, setPrompt]  = useState<InstallPromptEvent | null>(null)

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    const phone = window.matchMedia('(max-width: 1023px)').matches
    let dismissed = false
    try { dismissed = localStorage.getItem(DISMISSED) === '1' } catch { /* ignore */ }
    if (standalone || !phone || dismissed) return

    const ua = navigator.userAgent
    setIsIos(/iPhone|iPad|iPod/i.test(ua))
    setShow(true)

    function onPrompt(e: Event) {
      e.preventDefault()
      setPrompt(e as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  function dismiss() {
    try { localStorage.setItem(DISMISSED, '1') } catch { /* ignore */ }
    setShow(false)
  }

  async function install() {
    if (!promptEvt) return
    await promptEvt.prompt()
    const { outcome } = await promptEvt.userChoice
    if (outcome === 'accepted') setShow(false)
    setPrompt(null)
  }

  if (!show) return null

  return (
    <div className="m-3 flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-gray-700 print:hidden">
      <Download className="mt-0.5 h-5 w-5 shrink-0 text-orange-500" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-gray-900">Install Bagdrop Admin on this phone</p>
        {promptEvt ? (
          <button
            onClick={install}
            className="mt-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white"
          >
            Install app
          </button>
        ) : isIos ? (
          <p className="mt-1">In Safari, tap the Share button, then <b>Add to Home Screen</b>.</p>
        ) : (
          <p className="mt-1">Open your browser menu (⋮), then tap <b>Install app</b> or <b>Add to Home screen</b>.</p>
        )}
      </div>
      <button onClick={dismiss} aria-label="Close" className="p-1 text-gray-400 hover:text-gray-600">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
