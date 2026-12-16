import React, { useEffect, useState } from 'react'
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { colors, radius } from '@/theme/colors'
import { type } from '@/theme/typography'

// Small banner inviting the team to install this app on their phone's home
// screen (public/manifest.webmanifest + icons), so it opens full screen like
// a normal app instead of from a browser tab. Same behaviour as the website
// admin's banner (components/admin/InstallAppHint.tsx): web only, phones
// only, hidden once installed or after it's closed on this device.

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISSED = 'bagdrop_app_install_hint_dismissed'

// Chrome may fire this before the banner mounts, so it is caught once, early.
let earlyPrompt: InstallPromptEvent | null = null
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    earlyPrompt = e as InstallPromptEvent
  })
}

export function InstallAppHint() {
  const [show, setShow] = useState(false)
  const [isIos, setIsIos] = useState(false)
  const [promptEvt, setPromptEvt] = useState<InstallPromptEvent | null>(null)

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    const phone = window.matchMedia?.('(max-width: 1023px)').matches
    let dismissed = false
    try { dismissed = localStorage.getItem(DISMISSED) === '1' } catch { /* ignore */ }
    if (standalone || !phone || dismissed) return

    setIsIos(/iPhone|iPad|iPod/i.test(navigator.userAgent))
    if (earlyPrompt) setPromptEvt(earlyPrompt)
    setShow(true)

    const onPrompt = (e: Event) => { e.preventDefault(); earlyPrompt = e as InstallPromptEvent; setPromptEvt(earlyPrompt) }
    const onInstalled = () => setShow(false)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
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
    earlyPrompt = null
    setPromptEvt(null)
  }

  if (!show) return null

  return (
    <View style={styles.box}>
      <Ionicons name="download-outline" size={20} color={colors.brand} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Install the Bagdrop app on this phone</Text>
        {promptEvt ? (
          <Pressable style={styles.btn} onPress={install}>
            <Text style={styles.btnText}>Install app</Text>
          </Pressable>
        ) : isIos ? (
          <Text style={styles.body}>In Safari, tap the Share button, then <Text style={styles.bold}>Add to Home Screen</Text>.</Text>
        ) : (
          <Text style={styles.body}>Open the browser menu (⋮), then tap <Text style={styles.bold}>Install app</Text> or <Text style={styles.bold}>Add to Home screen</Text>.</Text>
        )}
      </View>
      <Pressable onPress={dismiss} hitSlop={10} accessibilityLabel="Close">
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    marginHorizontal: 20, marginTop: 8, marginBottom: 4, padding: 12,
    borderRadius: radius.lg, borderWidth: 1, borderColor: '#fed7aa', backgroundColor: colors.brandLight,
  },
  title: { ...type.smallBold, color: colors.textPrimary },
  body: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  bold: { fontWeight: '700', color: colors.textPrimary },
  btn: { alignSelf: 'flex-start', marginTop: 8, backgroundColor: colors.brand, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 16 },
  btnText: { ...type.smallBold, color: '#fff' },
})
