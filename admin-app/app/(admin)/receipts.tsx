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
import { fetchPayments, receiptPdfUrl, AdminPayment } from '@/lib/api'
import { PAYMENT_METHOD_LABELS } from '@/shared/statuses'
import { rupees } from '@/shared/quotes'
import { formatCustomerName } from '@/shared/format'
import { shortDate } from '@/shared/lr'
import { getAdminPdf, pdfResultMessage } from '@/shared/pdfShare'

// Payment receipts the team can hand to a customer: every payment Accounts
// has approved (payment_status 'paid', same rule as the emailed receipt),
// each with its receipt PDF — the same Payment Receipt layout the customer
// gets by email (GET /api/admin/payments/[id]/receipt-pdf). Nothing is sent
// from here; the team shares the PDF themselves.
const PAGE_SIZE = 100

function receiptFileName(p: AdminPayment) {
  return `Payment-Receipt-${p.payment_id.replace(/\//g, '-')}.pdf`
}

export default function Receipts() {
  const { adminKey } = useAdminAuth()
  const [rows, setRows] = useState<AdminPayment[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async (pageNum = 1) => {
    if (!adminKey) return
    setError('')
    if (pageNum === 1) setLoading(true)
    else setLoadingMore(true)
    try {
      const res = await fetchPayments(adminKey, {
        status: 'paid',
        search: search.trim() || undefined,
        page: pageNum,
        limit: PAGE_SIZE,
      })
      // Only real, approved payments with an amount have a receipt.
      const real = res.payments.filter(p => !p.is_synthetic && p.payment_status === 'paid' && Number(p.amount) > 0)
      setRows(prev => (pageNum === 1 ? real : [...prev, ...real]))
      setTotal(res.total)
      setPage(pageNum)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load receipts.')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [adminKey, search])

  useEffect(() => { load(1) }, [load])

  const hasMore = page * PAGE_SIZE < total
  const loadMore = () => { if (!loadingMore && !loading && hasMore) load(page + 1) }

  async function share(p: AdminPayment) {
    if (!adminKey) return
    setBusyId(p.id); setError(''); setMsg('')
    try {
      const r = await getAdminPdf(adminKey, receiptPdfUrl(p.id), receiptFileName(p))
      setMsg(pdfResultMessage(r, `Receipt ${p.payment_id}`))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the receipt PDF.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Screen scroll={false} padded={false}>
      <View style={styles.header}>
        <Text style={styles.title}>Payment receipts</Text>
        <Text style={styles.sub}>Approved payments. Tap PDF to send a receipt.</Text>
      </View>

      <View style={{ paddingHorizontal: 20 }}>
        <TextField
          placeholder="Search name, phone or receipt no."
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => load(1)}
          returnKeyType="search"
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}

      <FlatList
        data={rows}
        keyExtractor={p => p.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 20, paddingTop: 4 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(1)} tintColor={colors.brand} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={!loading ? <Card><Text style={styles.emptyText}>No approved payments found.</Text></Card> : null}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={colors.brand} />
          : hasMore ? (
            <Pressable style={styles.loadMoreBtn} onPress={loadMore}>
              <Text style={styles.loadMoreText}>Load More</Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/payments/${item.id}`)}>
            <Card style={{ marginBottom: 10 }}>
              <View style={styles.row}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.receiptNo}>{item.payment_id}</Text>
                  <Text style={styles.name} numberOfLines={1}>{formatCustomerName(item.title, item.customer_name) || item.customer_name}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {PAYMENT_METHOD_LABELS[item.payment_method] ?? item.payment_method} · {shortDate(item.created_at)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.total}>{rupees(Number(item.amount ?? 0))}</Text>
                  <Pressable style={styles.shareBtn} onPress={() => share(item)} disabled={busyId === item.id} hitSlop={6}>
                    {busyId === item.id
                      ? <ActivityIndicator size="small" color={colors.brand} />
                      : <><Ionicons name="share-social" size={15} color={colors.brand} /><Text style={styles.shareText}>PDF</Text></>}
                  </Pressable>
                </View>
              </View>
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  title: { ...type.displaySm, color: colors.textPrimary },
  sub: { ...type.small, color: colors.textMuted, marginTop: 2 },
  error: { ...type.small, color: colors.error, textAlign: 'center', marginTop: 4, paddingHorizontal: 20 },
  success: { ...type.small, color: colors.success, textAlign: 'center', marginTop: 4, paddingHorizontal: 20 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  receiptNo: { ...type.smallBold, color: colors.brand, marginBottom: 2 },
  name: { ...type.bodyBold, color: colors.textPrimary },
  meta: { ...type.small, color: colors.textMuted, marginTop: 2 },
  total: { ...type.bodyBold, color: colors.textPrimary },
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brand, minWidth: 64, justifyContent: 'center' },
  shareText: { ...type.smallBold, color: colors.brand },
  emptyText: { ...type.body, color: colors.textMuted, textAlign: 'center' },
  loadMoreBtn: { alignSelf: 'center', marginVertical: 16, paddingVertical: 10, paddingHorizontal: 20, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  loadMoreText: { ...type.smallBold, color: colors.brand },
})
