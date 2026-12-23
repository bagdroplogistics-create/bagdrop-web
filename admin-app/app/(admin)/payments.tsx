import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, Pressable, FlatList, RefreshControl, ActivityIndicator, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen } from '@/components/Screen'
import { Card } from '@/components/Card'
import { TextField } from '@/components/TextField'
import { SelectField } from '@/components/SelectField'
import { Button } from '@/components/Button'
import { colors, radius } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { fetchPayments, receiptPdfUrl, scanDuplicatePayments, fixDuplicatePayments, AdminPayment, DuplicateScan } from '@/lib/api'
import { getAdminPdf, pdfResultMessage, shareOrDownloadBlob } from '@/shared/pdfShare'
import { paymentStatusMeta, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META } from '@/shared/statuses'
import { rupees } from '@/shared/quotes'
import { formatCustomerName } from '@/shared/format'

// Phone version of the website's Payment Received page
// (app/(admin)/admin/payments/page.tsx), with the same figures:
// - loads the whole list (limit 5000), as the website does, so Total,
//   Collected, Pending, Refunded and the Monthly Breakdown count every
//   payment and not just the first page;
// - Collected = status Paid; Pending = not Paid, not Refunded, not an
//   uploaded-proof row; months come from reporting_month_date (the booking's
//   month override or pickup date), exactly like the website;
// - search (name, phone, payment ID, invoice, booking, reference) runs on
//   the loaded list; status goes to the server; month narrows everything.
// Export CSV, Fix Duplicate Payments and New do what the website's buttons do.

const STATUS_FILTERS = [{ key: 'all', label: 'All' }, ...Object.values(PAYMENT_STATUS_META).map(m => ({ key: m.key, label: m.label }))]
const SHOW_STEP = 100

function monthKey(iso: string) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}
function fmtDate(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
const reportMonth = (p: AdminPayment) => monthKey(p.reporting_month_date ?? p.created_at)
const isCollected = (p: AdminPayment) => p.payment_status === 'paid'
const isPending = (p: AdminPayment) => p.payment_method !== 'upload' && p.payment_status !== 'paid' && p.payment_status !== 'refunded'

export default function Payments() {
  const { adminKey } = useAdminAuth()
  const [raw, setRaw] = useState<AdminPayment[]>([])
  const [filter, setFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [showCount, setShowCount] = useState(SHOW_STEP)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [receiptBusyId, setReceiptBusyId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [dupBusy, setDupBusy] = useState<'scan' | 'fix' | null>(null)
  const [dupScan, setDupScan] = useState<DuplicateScan | null>(null)

  const load = useCallback(async () => {
    if (!adminKey) return
    setError('')
    setLoading(true)
    try {
      const res = await fetchPayments(adminKey, { status: filter === 'all' ? undefined : filter, limit: 5000 })
      setRaw(res.payments)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load payments.')
    } finally {
      setLoading(false)
    }
  }, [adminKey, filter])

  useEffect(() => { load() }, [load])
  useEffect(() => { setShowCount(SHOW_STEP) }, [search, filter, monthFilter])

  // Same search as the website: on the loaded list, instantly.
  const payments = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return raw
    const qd = q.replace(/\D/g, '')
    return raw.filter(p => {
      const hay = [p.customer_name, p.customer_phone, p.payment_id, p.invoice_number, p.booking_tracking_id, p.payment_reference]
        .filter(Boolean).join(' ').toLowerCase()
      return hay.includes(q) || (qd.length >= 4 && String(p.customer_phone ?? '').replace(/\D/g, '').includes(qd))
    })
  }, [raw, search])

  // Every month, whatever month is picked, so the breakdown stays complete.
  const monthly = useMemo(() => {
    const map = new Map<string, { count: number; collected: number; pending: number }>()
    for (const p of payments) {
      const key = reportMonth(p)
      const cur = map.get(key) ?? { count: 0, collected: 0, pending: 0 }
      cur.count += 1
      if (isCollected(p)) cur.collected += Number(p.amount)
      if (isPending(p)) cur.pending += Number(p.amount)
      map.set(key, cur)
    }
    return Array.from(map.entries())
      .map(([key, v]) => ({ key, label: monthLabel(key), ...v }))
      .sort((a, b) => b.key.localeCompare(a.key))
  }, [payments])

  const visible = useMemo(
    () => (monthFilter === 'all' ? payments : payments.filter(p => reportMonth(p) === monthFilter)),
    [payments, monthFilter],
  )
  const totalPaid = visible.filter(isCollected).reduce((s, p) => s + Number(p.amount), 0)
  const totalPending = visible.filter(isPending).reduce((s, p) => s + Number(p.amount), 0)
  const refundedCount = visible.filter(p => p.payment_status === 'refunded').length

  async function shareReceipt(p: AdminPayment) {
    if (!adminKey) return
    setReceiptBusyId(p.id); setError(''); setMsg('')
    try {
      const r = await getAdminPdf(adminKey, receiptPdfUrl(p.id), `Payment-Receipt-${p.payment_id.replace(/\//g, '-')}.pdf`)
      setMsg(pdfResultMessage(r, `Receipt ${p.payment_id}`))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the receipt PDF.')
    } finally {
      setReceiptBusyId(null)
    }
  }

  // Same columns and file name as the website's Export CSV, for the rows
  // shown now (month, status and search applied).
  async function exportCsv() {
    setExporting(true); setError(''); setMsg('')
    try {
      const header = ['Reporting Month', 'Date', 'Payment#', 'Customer', 'Phone', 'Amount', 'Status', 'Source', 'Booking ID']
      const rows = visible.map(p => [
        monthLabel(reportMonth(p)),
        fmtDate(p.created_at),
        p.payment_id,
        p.customer_name,
        p.customer_phone,
        String(Number(p.amount)),
        paymentStatusMeta(p.payment_status).label,
        p.is_synthetic ? 'NOT LOGGED — booking confirmed, no payment recorded' : 'Logged payment',
        p.booking_id ?? '',
      ])
      const csv = [header, ...rows].map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
      const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
      const name = `bagdrop-payments-${monthFilter === 'all' ? 'all' : monthFilter}-${new Date().toISOString().slice(0, 10)}.csv`
      const r = await shareOrDownloadBlob(blob, name, 'share')
      setMsg(r === 'shared' ? `CSV with ${visible.length} payments ready to send.` : r === 'downloaded' ? `CSV with ${visible.length} payments saved to your downloads.` : '')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export the CSV.')
    } finally {
      setExporting(false)
    }
  }

  // Step 1: look for duplicate pairs and show them. Step 2 (Merge) only runs
  // after the person taps it, same as the website's confirm box.
  async function scanDuplicates() {
    if (!adminKey) return
    setDupBusy('scan'); setDupScan(null); setError(''); setMsg('')
    try {
      const res = await scanDuplicatePayments(adminKey)
      if (!res.fixable?.length) {
        setMsg(res.ambiguousCount > 0
          ? `No duplicates that are safe to merge. ${res.ambiguousCount} booking(s) have more than 2 payments and need a manual check.`
          : 'No duplicate payments found. Nothing to fix.')
      } else {
        setDupScan(res)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check for duplicates.')
    } finally {
      setDupBusy(null)
    }
  }

  async function mergeDuplicates() {
    if (!adminKey) return
    setDupBusy('fix'); setError(''); setMsg('')
    try {
      const res = await fixDuplicatePayments(adminKey)
      setDupScan(null)
      setMsg(
        `Merged ${res.mergedCount} duplicate payment pair(s).` +
        (res.failed?.length ? ` ${res.failed.length} could not be merged.` : '') +
        (res.ambiguousCount ? ` ${res.ambiguousCount} booking(s) still need a manual check.` : ''),
      )
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not merge the duplicates.')
    } finally {
      setDupBusy(null)
    }
  }

  const monthOptions = [{ value: 'all', label: 'All months' }, ...monthly.map(m => ({ value: m.key, label: m.label }))]

  const header = (
    <View>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Payments</Text>
          <Text style={styles.sub}>
            {visible.length} transactions · {rupees(totalPaid)} collected
            {monthFilter !== 'all' ? <Text style={styles.subMonth}>{`  ${monthLabel(monthFilter)}`}</Text> : null}
          </Text>
        </View>
        <Pressable style={styles.newBtn} onPress={() => router.push('/payments/new')}>
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.newBtnText}>New</Text>
        </Pressable>
      </View>

      <View style={styles.toolRow}>
        <Pressable style={styles.toolBtn} onPress={exportCsv} disabled={exporting || loading}>
          {exporting ? <ActivityIndicator size="small" color={colors.textSecondary} />
            : <><Ionicons name="download-outline" size={16} color={colors.textSecondary} /><Text style={styles.toolText}>Export CSV</Text></>}
        </Pressable>
        <Pressable style={styles.toolBtn} onPress={scanDuplicates} disabled={!!dupBusy}>
          {dupBusy === 'scan' ? <ActivityIndicator size="small" color={colors.textSecondary} />
            : <><Ionicons name="git-merge-outline" size={16} color={colors.textSecondary} /><Text style={styles.toolText}>Fix Duplicate Payments</Text></>}
        </Pressable>
      </View>

      {dupScan ? (
        <View style={styles.confirmBox}>
          <Text style={styles.confirmTitle}>Found {dupScan.fixable.length} duplicate payment pair(s)</Text>
          {dupScan.fixable.slice(0, 15).map((d, i) => (
            <Text key={i} style={styles.confirmLine}>• {d.customer_name} · {rupees(Number(d.amount))}</Text>
          ))}
          {dupScan.fixable.length > 15 ? <Text style={styles.confirmLine}>…and {dupScan.fixable.length - 15} more</Text> : null}
          <Text style={styles.confirmText}>
            Each pair becomes one entry: the payment-proof row is kept and the extra manually recorded row is removed. No customer's paid amount changes.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
            <Button label="Merge duplicates" onPress={mergeDuplicates} loading={dupBusy === 'fix'} style={{ flex: 1 }} />
            <Button label="Cancel" variant="outline" onPress={() => setDupScan(null)} disabled={dupBusy === 'fix'} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}

      <View style={styles.summaryGrid}>
        {[
          { label: 'Total', value: String(visible.length), color: '#2563eb' },
          { label: 'Collected', value: rupees(totalPaid), color: '#16a34a' },
          { label: 'Pending', value: rupees(totalPending), color: '#d97706' },
          { label: 'Refunded', value: String(refundedCount), color: '#7c3aed' },
        ].map(c => (
          <View key={c.label} style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>{c.label}</Text>
            <Text style={[styles.summaryValue, { color: c.color }]} numberOfLines={1} adjustsFontSizeToFit>{loading && !raw.length ? '…' : c.value}</Text>
          </View>
        ))}
      </View>

      {monthly.length > 0 ? (
        <View style={styles.breakdown}>
          <View style={styles.breakdownHead}>
            <Text style={styles.breakdownTitle}>MONTHLY BREAKDOWN</Text>
            {monthFilter !== 'all' ? (
              <Pressable onPress={() => setMonthFilter('all')} hitSlop={8}><Text style={styles.clearText}>Clear month</Text></Pressable>
            ) : <Text style={styles.breakdownHint}>Tap a month to see it</Text>}
          </View>
          <View style={[styles.mRow, styles.mHeadRow]}>
            <Text style={[styles.mCell, styles.mMonth, styles.mHead]}>Month</Text>
            <Text style={[styles.mCell, styles.mCount, styles.mHead]}>Txns</Text>
            <Text style={[styles.mCell, styles.mAmt, styles.mHead]}>Collected</Text>
            <Text style={[styles.mCell, styles.mAmt, styles.mHead]}>Pending</Text>
          </View>
          {monthly.map(m => (
            <Pressable
              key={m.key}
              onPress={() => setMonthFilter(monthFilter === m.key ? 'all' : m.key)}
              style={[styles.mRow, monthFilter === m.key && styles.mRowOn]}
            >
              <Text style={[styles.mCell, styles.mMonth, styles.mMonthText]}>{m.label}</Text>
              <Text style={[styles.mCell, styles.mCount]}>{m.count}</Text>
              <Text style={[styles.mCell, styles.mAmt, { color: '#16a34a', fontWeight: '700' }]}>{rupees(m.collected)}</Text>
              <Text style={[styles.mCell, styles.mAmt, { color: '#d97706', fontWeight: '700' }]}>{m.pending > 0 ? rupees(m.pending) : '—'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ paddingHorizontal: 20, marginTop: 12 }}>
        <TextField
          placeholder="Search by name, phone, or payment ID"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          autoCorrect={false}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {STATUS_FILTERS.map(f => (
          <Pressable key={f.key} style={[styles.chip, filter === f.key && styles.chipActive]} onPress={() => setFilter(f.key)}>
            <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>{f.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.monthRow}>
        <View style={{ flex: 1 }}>
          <SelectField value={monthFilter} options={monthOptions} onChange={setMonthFilter} />
        </View>
        <Pressable style={[styles.toolBtn, { marginTop: 0, height: 46 }]} onPress={load} disabled={loading}>
          {loading ? <ActivityIndicator size="small" color={colors.textSecondary} />
            : <><Ionicons name="refresh" size={16} color={colors.textSecondary} /><Text style={styles.toolText}>Refresh</Text></>}
        </Pressable>
      </View>
    </View>
  )

  return (
    <Screen scroll={false} padded={false}>
      <FlatList
        data={visible.slice(0, showCount)}
        keyExtractor={p => p.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading && raw.length > 0} onRefresh={load} tintColor={colors.brand} />}
        ListEmptyComponent={
          loading ? <ActivityIndicator style={{ marginTop: 24 }} color={colors.brand} />
            : <Card style={{ marginHorizontal: 20 }}><Text style={styles.emptyText}>
              {monthFilter !== 'all' ? `No payments recorded for ${monthLabel(monthFilter)}.` : 'No payments found.'}
            </Text></Card>
        }
        ListFooterComponent={
          visible.length > showCount ? (
            <Pressable style={styles.loadMoreBtn} onPress={() => setShowCount(c => c + SHOW_STEP)}>
              <Text style={styles.loadMoreText}>Show more ({visible.length - showCount} left)</Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          const meta = paymentStatusMeta(item.payment_status)
          return (
            <Pressable
              style={{ paddingHorizontal: 20 }}
              onPress={() => {
                // Synthetic rows have no real payments.id — open Record
                // Payment prefilled from the booking, like the website's
                // "Log Payment".
                if (item.is_synthetic) {
                  router.push({
                    pathname: '/payments/new',
                    params: {
                      booking_id: item.booking_id ?? '',
                      customer_name: item.customer_name,
                      customer_phone: item.customer_phone,
                      amount: String(item.amount),
                    },
                  })
                } else {
                  router.push(`/payments/${item.id}`)
                }
              }}
            >
              <Card style={{ marginBottom: 10 }}>
                <View style={styles.row}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={styles.paymentId}>{item.payment_id}</Text>
                      {item.is_synthetic ? (
                        <View style={styles.syntheticBadge}><Text style={styles.syntheticBadgeText}>From Booking</Text></View>
                      ) : null}
                    </View>
                    <Text style={styles.name} numberOfLines={1}>{formatCustomerName(item.title, item.customer_name) || item.customer_name}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {fmtDate(item.created_at)} · {PAYMENT_METHOD_LABELS[item.payment_method] ?? item.payment_method}
                      {item.invoice_number ? ` · Inv ${item.invoice_number}` : ''}
                    </Text>
                    {item.booking_tracking_id || item.pickup_date ? (
                      <Text style={styles.meta} numberOfLines={1}>
                        {item.booking_tracking_id ?? ''}{item.booking_tracking_id && item.pickup_date ? ' · ' : ''}{item.pickup_date ? `Pickup ${fmtDate(item.pickup_date)}` : ''}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.total}>{rupees(Number(item.amount ?? 0))}</Text>
                    <View style={[styles.badge, { backgroundColor: meta.bg, marginTop: 6 }]}>
                      <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
                    </View>
                    {item.payment_status === 'paid' && !item.is_synthetic && Number(item.amount) > 0 ? (
                      <Pressable style={styles.receiptBtn} onPress={() => shareReceipt(item)} disabled={receiptBusyId === item.id} hitSlop={6}>
                        {receiptBusyId === item.id
                          ? <ActivityIndicator size="small" color={colors.brand} />
                          : <><Ionicons name="share-social" size={14} color={colors.brand} /><Text style={styles.receiptText}>Receipt</Text></>}
                      </Pressable>
                    ) : null}
                  </View>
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
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12,
    backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border,
    paddingHorizontal: 20, paddingVertical: 12, marginBottom: 16, minHeight: 64,
  },
  title: { ...type.displaySm, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.3 },
  sub: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  subMonth: { ...type.smallBold, color: colors.brand },
  newBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.brand, borderRadius: radius.md,
    paddingHorizontal: 14, paddingVertical: 9,
  },
  newBtnText: { ...type.smallBold, color: '#fff' },
  toolRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, flexWrap: 'wrap' },
  toolBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4,
    paddingVertical: 8, paddingHorizontal: 12, minWidth: 96,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  toolText: { ...type.smallBold, color: colors.textSecondary },
  confirmBox: { marginHorizontal: 20, marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.warningBg },
  confirmTitle: { ...type.smallBold, color: colors.textPrimary, marginBottom: 6 },
  confirmLine: { ...type.small, color: colors.textSecondary },
  confirmText: { ...type.small, color: colors.textSecondary, marginTop: 8 },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, gap: 8, marginTop: 12 },
  summaryCard: {
    flexBasis: '47%', flexGrow: 1,
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    paddingVertical: 10, paddingHorizontal: 12,
  },
  summaryLabel: { ...type.caption, color: colors.textMuted },
  summaryValue: { ...type.h1, marginTop: 2 },
  breakdown: {
    marginHorizontal: 20, marginTop: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, overflow: 'hidden',
  },
  breakdownHead: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.cream, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  breakdownTitle: { ...type.caption, fontWeight: '800', color: colors.textSecondary, letterSpacing: 0.4 },
  breakdownHint: { ...type.caption, color: colors.textMuted },
  clearText: { ...type.caption, fontWeight: '700', color: colors.brand },
  mRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#f3f3f3' },
  mHeadRow: { paddingVertical: 7 },
  mRowOn: { backgroundColor: colors.brandLight },
  mCell: { ...type.small, color: colors.textSecondary },
  mHead: { ...type.caption, fontWeight: '700', color: colors.textMuted },
  mMonth: { flex: 1.5 },
  mMonthText: { fontWeight: '700', color: colors.textPrimary },
  mCount: { flex: 0.6, textAlign: 'center' },
  mAmt: { flex: 1.1, textAlign: 'right' },
  chipRow: { paddingHorizontal: 20, gap: 8, paddingBottom: 8, alignItems: 'center' },
  chip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { ...type.small, color: colors.textSecondary },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  monthRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 20, marginBottom: 6 },
  error: { ...type.small, color: colors.error, marginTop: 10, paddingHorizontal: 20 },
  success: { ...type.small, color: colors.success, marginTop: 10, paddingHorizontal: 20 },
  receiptBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 8, minWidth: 84,
    paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brand,
  },
  receiptText: { ...type.smallBold, color: colors.brand },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  paymentId: { ...type.caption, color: colors.brand, fontWeight: '700', marginBottom: 2 },
  syntheticBadge: { backgroundColor: '#dbeafe', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  syntheticBadgeText: { fontSize: 9, fontWeight: '700', color: '#1d4ed8' },
  name: { ...type.bodyBold, color: colors.textPrimary },
  meta: { ...type.caption, color: colors.textMuted, marginTop: 2 },
  total: { ...type.bodyBold, color: colors.textPrimary },
  badge: { borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { ...type.caption, fontWeight: '700' },
  emptyText: { ...type.body, color: colors.textMuted, textAlign: 'center' },
  loadMoreBtn: {
    alignSelf: 'center', marginVertical: 16, paddingVertical: 10, paddingHorizontal: 20,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  loadMoreText: { ...type.smallBold, color: colors.brand },
})
