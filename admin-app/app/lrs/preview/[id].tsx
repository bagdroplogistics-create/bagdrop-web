import React, { useCallback, useRef, useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, Pressable, Image, ScrollView } from 'react-native'
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen } from '@/components/Screen'
import { Button } from '@/components/Button'
import { BackHeader } from '@/components/BackHeader'
import { colors, radius } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { fetchLr, lrPdfUrl, lrLabelsPdfUrl, AdminLr } from '@/lib/api'
import { lrFileName, lrLabelsFileName } from '@/shared/lr'
import { getAdminPdf, pdfResultMessage } from '@/shared/pdfShare'
import { renderPdfPreview, canPreviewPdf, PreviewPage } from '@/shared/pdfPreview'

type Kind = 'lr' | 'labels'

// See the LR or its bag labels exactly as they will print, before sharing.
// The pictures are drawn from the same PDF the Share and Download buttons
// send, so what the team sees here is what the customer and driver get.
// Edit LR opens the edit form; coming back here draws the preview again with
// the saved changes.
export default function LrPreview() {
  const { id, kind: kindParam } = useLocalSearchParams<{ id: string; kind?: string }>()
  const { adminKey } = useAdminAuth()
  const [kind, setKind] = useState<Kind>(kindParam === 'labels' ? 'labels' : 'lr')
  const [lr, setLr] = useState<AdminLr | null>(null)
  const [pages, setPages] = useState<PreviewPage[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState<'share' | 'download' | null>(null)
  const [zoomed, setZoomed] = useState<number | null>(null)
  const [boxWidth, setBoxWidth] = useState(0)
  const runRef = useRef(0)

  const draw = useCallback(() => {
    if (!adminKey || !id) return () => {}
    const run = ++runRef.current
    const cancelled = () => runRef.current !== run
    setLoading(true); setError(''); setPages([]); setTotal(0); setZoomed(null)
    ;(async () => {
      try {
        const res = await fetchLr(adminKey, id)
        if (cancelled()) return
        setLr(res.lr)
        const url = kind === 'labels' ? lrLabelsPdfUrl(id) : lrPdfUrl(id)
        await renderPdfPreview(adminKey, url, (page, i, n) => {
          if (cancelled()) return
          setTotal(n)
          setPages(prev => { const next = prev.slice(); next[i] = page; return next })
        }, cancelled)
      } catch (e) {
        if (!cancelled()) setError(e instanceof Error ? e.message : 'Could not show the preview.')
      } finally {
        if (!cancelled()) setLoading(false)
      }
    })()
    return () => { runRef.current++ }
  }, [adminKey, id, kind])

  // Draw again every time this screen comes back into view, so changes saved
  // on the Edit LR screen show up straight away.
  useFocusEffect(draw)

  async function send(mode: 'share' | 'download') {
    if (!adminKey || !lr) return
    setBusy(mode); setMsg(''); setError('')
    try {
      const r = kind === 'labels'
        ? await getAdminPdf(adminKey, lrLabelsPdfUrl(lr.id), lrLabelsFileName(lr), mode)
        : await getAdminPdf(adminKey, lrPdfUrl(lr.id), lrFileName(lr), mode)
      setMsg(pdfResultMessage(r, kind === 'labels' ? `Bag labels for ${lr.lr_number}` : `LR ${lr.lr_number}`))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the PDF.')
    } finally {
      setBusy(null)
    }
  }

  const what = kind === 'labels' ? 'bag labels' : 'LR'

  return (
    <Screen>
      <BackHeader />
      <Text style={styles.caption}>PREVIEW</Text>
      <Text style={styles.title}>{lr?.lr_number ?? 'LR'}</Text>

      <View style={styles.tabs}>
        {(['lr', 'labels'] as Kind[]).map(k => (
          <Pressable key={k} onPress={() => setKind(k)} style={[styles.tab, kind === k && styles.tabOn]}>
            <Text style={[styles.tabText, kind === k && styles.tabTextOn]}>{k === 'lr' ? 'LR' : 'Bag labels'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.actions}>
        <Button label="Edit LR" variant="outline" onPress={() => router.push(`/lrs/edit/${id}`)} style={{ flex: 1 }} />
        <Button label="Share" onPress={() => send('share')} loading={busy === 'share'} disabled={!lr || !!busy} style={{ flex: 1 }} />
        <Button label="Download" variant="outline" onPress={() => send('download')} loading={busy === 'download'} disabled={!lr || !!busy} style={{ flex: 1 }} />
      </View>
      {msg ? <Text style={styles.successText}>{msg}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {canPreviewPdf ? (
        <Text style={styles.hint}>
          {total > 0
            ? `${total} page${total === 1 ? '' : 's'}. Tap a page to zoom in. If anything is wrong, tap Edit LR, save, and come back here to check it.`
            : `Drawing the ${what}…`}
        </Text>
      ) : null}

      <View style={{ marginTop: 12, marginBottom: 32 }} onLayout={e => setBoxWidth(e.nativeEvent.layout.width)}>
        {pages.map((p, i) => {
          if (!p || !boxWidth) return null
          const isZoomed = zoomed === i
          const inner = boxWidth - 2
          const w = isZoomed ? inner * 2.2 : inner
          const h = w * (p.height / p.width)
          const img = (
            <Pressable onPress={() => setZoomed(isZoomed ? null : i)}>
              <Image source={{ uri: p.uri }} style={{ width: w, height: h }} resizeMode="contain" />
            </Pressable>
          )
          return (
            <View key={i} style={styles.page}>
              {total > 1 ? <Text style={styles.pageNo}>Page {i + 1} of {total}{isZoomed ? '  ·  tap to zoom out' : ''}</Text> : null}
              {isZoomed ? <ScrollView horizontal showsHorizontalScrollIndicator>{img}</ScrollView> : img}
            </View>
          )
        })}
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.brand} />
            <Text style={styles.hint}>{total > 0 ? `Page ${Math.min(pages.filter(Boolean).length + 1, total)} of ${total}…` : 'Loading…'}</Text>
          </View>
        ) : null}
        {!loading && !error && pages.length === 0 && !canPreviewPdf ? (
          <View style={styles.loadingBox}>
            <Ionicons name="document-outline" size={28} color={colors.neutralMid} />
            <Text style={styles.hint}>Preview works in the installed phone app. Use Share or Download here.</Text>
          </View>
        ) : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: colors.textMuted },
  title: { ...type.displaySm, color: colors.textPrimary },
  tabs: { flexDirection: 'row', marginTop: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.brand },
  tabText: { ...type.smallBold, color: colors.textSecondary },
  tabTextOn: { color: '#fff' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  hint: { ...type.small, color: colors.textMuted, marginTop: 10 },
  page: { marginBottom: 14, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff', overflow: 'hidden' },
  pageNo: { ...type.caption, color: colors.textMuted, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.cream },
  loadingBox: { alignItems: 'center', paddingVertical: 28, gap: 6 },
  errorText: { ...type.small, color: colors.error, marginTop: 10 },
  successText: { ...type.small, color: colors.success, marginTop: 10 },
})
