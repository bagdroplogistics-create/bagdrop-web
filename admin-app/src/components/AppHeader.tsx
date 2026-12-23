import React from 'react'
import { View, Text, Image, StyleSheet, Pressable } from 'react-native'
import { router } from 'expo-router'
import { colors } from '@/theme/colors'
import { type } from '@/theme/typography'

// One header for every tab (admin app new look, Dec 2026): white bar, thin
// bottom line and 16px of space under it, so the content never touches the
// header. With `logo`, shows the full Bagdrop logo, unaltered and only
// scaled, plus the profile button (Profile is no longer a bottom tab).

interface Props {
  title?: string
  subtitle?: string
  right?: React.ReactNode
  logo?: boolean
}

// The logo file is 1240 x 1567; keep that ratio so it is never squashed.
const LOGO_H = 52
const LOGO_W = Math.round((LOGO_H * 1240) / 1567)

export function AppHeader({ title, subtitle, right, logo }: Props) {
  return (
    <View style={headerStyles.header}>
      {logo ? (
        <Image source={require('../../assets/logo.png')} style={{ width: LOGO_W, height: LOGO_H }} resizeMode="contain" accessibilityLabel="Bagdrop" />
      ) : (
        <View style={{ flex: 1, minWidth: 0 }}>
          {title ? <Text style={headerStyles.title} numberOfLines={1}>{title}</Text> : null}
          {subtitle ? <Text style={headerStyles.sub} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
      )}
      <View style={headerStyles.right}>{right}</View>
    </View>
  )
}

export function ProfileButton() {
  return (
    <Pressable onPress={() => router.push('/profile')} style={headerStyles.avatar} accessibilityLabel="Profile" hitSlop={6}>
      <Text style={headerStyles.avatarText}>BD</Text>
    </Pressable>
  )
}

export const headerStyles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border,
    paddingHorizontal: 20, paddingVertical: 12, marginBottom: 16, minHeight: 64,
  },
  title: { ...type.displaySm, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.3 },
  sub: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colors.textPrimary,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { ...type.smallBold, color: '#fff' },
})
