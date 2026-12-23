import React, { useCallback, useEffect, useState } from 'react'
import { View, Text, StyleSheet, Pressable, FlatList, RefreshControl, ActivityIndicator } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen } from '@/components/Screen'
import { Card } from '@/components/Card'
import { TextField } from '@/components/TextField'
import { colors, radius } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { fetchLrs, lrPdfUrl, lrLabelsPdfUrl, AdminLr } from '@/lib/api'
import { LR_STATUS_META, lrStatusMeta, lrFileName, lrLabelsFileName, shortDate } from '@/shared/lr'
import { getAdminPdf, pdfResultMessage } from '@/shared/pdfShare'
import { rupees } from '@/shared/quotes'

// Mirrors the website's LR / GC list (app/(admin)/admin/lrs/page.tsx): same
// GET /api/admin/lrs, same search (GC no, name, phone, vehicle, tracking ID,
// inquiry ID), same statuses. Newest first.
const FILTERS = [{ key: 'all', label: 'All' }, ...Object.entries(LR_STATUS_META).map(([key, m]) => ({ key, label: m.label }))]
const PAGE_SIZE = 50

export default function Lrs() {
  const { adminKey } = useAdminAuth()
  const [lrs, setLrs] = useState<AdminLr[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [sharingId, setSharingId] = useState<string | null>(null)

  const load = useCallback(async (pageNum = 1) => {
    if (!adminKey) return
    setError('')
    if (pageNum === 1) setLoading(true)
    else setLoadingMore(true)
    try {
      const res = await fetchLrs(adminKey, {
        status: filter,
        search: search.trim() || undefined,
        page: pageNum,
        limit: PAGE_SIZE,
      })
      setLrs(prev => (pageNum === 1 ? res.lrs : [...prev, ...res.lrs]))
      setTotal(res.total ?? 0)
      setPage(pageNum)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load LRs.')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [adminKey, filter, search])

  useEffect(() => { load(1) }, [load])

  const hasMore = lrs.length < total
  const loadMore = () => { if (!loadingMore && !loading && hasMore) load(page + 1) }

  async function share(lr: AdminLr, what: 'lr' | 'labels' = 'lr') {
    if (!adminKey) return
    setSharingId(`${what}:${lr.id}`); setError(''); setMsg('')
    try {
      const r = what === 'labels'
        ? await getAdminPdf(adminKey, lrLabelsPdfUrl(lr.id), lrLabelsFileName(lr))
        : await getAdminPdf(adminKey, lrPdfUrl(lr.id), lrFileName(lr))
      setMsg(pdfResultMessage(r, what === 'labels' ? `Bag labels for ${lr.lr_number}` : `LR ${lr.lr_number}`))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the LR PDF.')
    } finally {
      setSharingId(null)
    }
  }

  return (
    <Screen scroll={false} padded={false}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>LR / GC notes</Text>
          <Text style={styles.sub}>{total} total</Text>
        </View>
        <Pressable style={styles.newBtn} onPress={() => router.push('/lrs/new')}>
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.newBtnText}>New LR</Text>
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: 20 }}>
        <TextField
          placeholder="Search GC no, name, phone, vehicle, tracking ID"
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => load(1)}
          returnKeyType="search"
        />
      </View>

      <FlatList
        horizontal
        data={FILTERS}
        keyExtractor={f => f.key}
        showsHorizontalScrollIndicator={false}
        style={styles.filterList}
        contentContainerStyle={styles.filterListContent}
        renderItem={({ item }) => (
          <Pressable style={[styles.chip, filter === item.key && styles.chipActive]} onPress={() => setFilter(item.key)}>
            <Text style={[styles.chipText, filter === item.key && styles.chipTextActive]}>{item.label}</Text>
          </Pressable>
        )}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}

      <FlatList
        data={lrs}
        keyExtractor={l => l.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(1)} tintColor={colors.brand} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={!loading ? <Card><Text style={styles.emptyText}>No LRs found.</Text></Card> : null}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={colors.brand} />
          : hasMore ? (
            <Pressable style={styles.loadMoreBtn} onPress={loadMore}>
              <Text style={styles.loadMoreText}>Load More</Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          const meta = lrStatusMeta(item.status)
          const name = item.consignor_name || item.customer_name || item.consignee_name || '—'
          return (
            <Pressable onPress={() => router.push(`/lrs/${item.id}`)}>
              <Card style={{ marginBottom: 10 }}>
                <View style={styles.row}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.lrNo}>{item.lr_number}</Text>
                    <Text style={styles.name} numberOfLines={1}>{name}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {item.from_city || '—'} to {item.to_city || '—'} · {item.total_bags ?? '—'} bag{item.total_bags === 1 ? '' : 's'}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      Pickup {shortDate(item.pickup_date ?? item.lr_date)}{item.tracking_id ? ` · ${item.tracking_id}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.total}>{rupees(Number(item.total_amount ?? 0))}</Text>
                    <View style={[styles.badge, { backgroundColor: meta.bg, marginTop: 6 }]}>
                      <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.btnRow}>
                  <Pressable style={styles.shareBtn} onPress={() => router.push(`/lrs/preview/${item.id}?kind=lr`)} hitSlop={4}>
                    <Ionicons name="eye-outline" size={15} color={colors.brand} /><Text style={styles.shareText}>Preview</Text>
                  </Pressable>
                  <Pressable style={styles.shareBtn} onPress={() => router.push(`/lrs/edit/${item.id}`)} hitSlop={4}>
                    <Ionicons name="create-outline" size={15} color={colors.brand} /><Text style={styles.shareText}>Edit</Text>
                  </Pressable>
                  <Pressable style={styles.shareBtn} onPress={() => share(item, 'lr')} disabled={!!sharingId} hitSlop={4}>
                    {sharingId === `lr:${item.id}`
                      ? <ActivityIndicator size="small" color={colors.brand} />
                      : <><Ionicons name="share-social" size={15} color={colors.brand} /><Text style={styles.shareText}>LR</Text></>}
                  </Pressable>
                  <Pressable style={styles.shareBtn} onPress={() => share(item, 'labels')} disabled={!!sharingId} hitSlop={4}>
                    {sharingId === `labels:${item.id}`
                      ? <ActivityIndicator size="small" color={colors.brand} />
                      : <><Ionicons name="pricetags" size={15} color={colors.brand} /><Text style={styles.shareText}>Labels</Text></>}
                  </Pressable>
                </View>
              </Card>
            </Pressable>
          )
        }}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  btnRow: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12,
    backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border,
    paddingHorizontal: 20, paddingVertical: 12, marginBottom: 16, minHeight: 64,
  },
  title: { ...type.displaySm, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.3 },
  sub: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.brand, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 9 },
  newBtnText: { ...type.smallBold, color: '#fff' },
  filterList: { flexGrow: 0, flexShrink: 0 },
  filterListContent: { paddingHorizontal: 20, gap: 8, paddingBottom: 12, alignItems: 'center' },
  chip: { alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { ...type.small, color: colors.textSecondary },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  error: { ...type.small, color: colors.error, textAlign: 'center', marginTop: 4, paddingHorizontal: 20 },
  success: { ...type.small, color: colors.success, textAlign: 'center', marginTop: 4, paddingHorizontal: 20 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  lrNo: { ...type.smallBold, color: colors.brand, marginBottom: 2 },
  name: { ...type.bodyBold, color: colors.textPrimary },
  meta: { ...type.small, color: colors.textMuted, marginTop: 2 },
  total: { ...type.bodyBold, color: colors.textPrimary },
  badge: { borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { ...type.caption, fontWeight: '700' },
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brand, minWidth: 64, justifyContent: 'center' },
  shareText: { ...type.smallBold, color: colors.brand },
  emptyText: { ...type.body, color: colors.textMuted, textAlign: 'center' },
  loadMoreBtn: { alignSelf: 'center', marginVertical: 16, paddingVertical: 10, paddingHorizontal: 20, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  loadMoreText: { ...type.smallBold, color: colors.brand },
})
