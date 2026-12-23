import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  View, Text, StyleSheet, Pressable, RefreshControl, ScrollView, Modal, TextInput, ActivityIndicator,
} from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen } from '@/components/Screen'
import { InstallAppHint } from '@/components/InstallAppHint'
import { Card } from '@/components/Card'
import { AppHeader, ProfileButton } from '@/components/AppHeader'
import { colors, radius, shadow } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import {
  fetchDashboardV2, fetchDashboardDrilldown, fetchOperations,
  DashboardV2Data, DashboardRange, DrilldownKey, DrilldownRecord, OpsData, OpsRange,
} from '@/lib/api'
import { statusLabel } from '@/shared/statuses'

// Today screen (admin app new look, Dec 2026). Same endpoints and figures as
// before (/api/admin/dashboard-v2 and /api/admin/reports/operations, which
// mirror the website admin dashboard); only the order and look changed:
// what needs the admin today comes first, the rest of the numbers follow,
// and trips and service types sit under "More numbers". No data changes.

const DASH_RANGES: { value: DashboardRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_year', label: 'This year' },
  { value: 'all_time', label: 'All time' },
  { value: 'custom', label: 'Custom' },
]
const OPS_RANGES: { value: OpsRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'next3', label: 'Next 3 days' },
  { value: 'next7', label: 'Next 7 days' },
  { value: 'custom', label: 'Custom' },
]
const DRILL_TITLES: Record<DrilldownKey, string> = {
  total_inquiries: 'Total Inquiries', quotes_sent: 'Quotes Sent', confirmed_bookings: 'Confirmed Bookings',
  payments_received: 'Payments Received', completed: 'Completed',
}

const inr = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const dateOnly = (d: string | null | undefined) => {
  if (!d) return '—'
  const dt = new Date(d.length <= 10 ? d + 'T00:00:00' : d)
  return isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
const shortDate = (d: string | null | undefined) => {
  if (!d) return ''
  const dt = new Date(d.length <= 10 ? d + 'T00:00:00' : d)
  return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}
const daysLeft = (pickup: string | null) => {
  if (!pickup) return '—'
  const d = Math.ceil((new Date(pickup + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()) / 86400000)
  return d < 0 ? 'Overdue' : d === 0 ? 'Today' : `${d}d`
}
function istGreeting() {
  const h = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }))
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
const istDateLine = () =>
  new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })

function Chips<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
      {options.map(o => (
        <Pressable key={o.value} onPress={() => onChange(o.value)}
          style={[styles.chip, value === o.value && styles.chipActive]}>
          <Text style={[styles.chipText, value === o.value && styles.chipTextActive]}>{o.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}

function DateRangeInputs({ from, to, setFrom, setTo }: {
  from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void
}) {
  return (
    <View style={styles.dateRow}>
      <TextInput value={from} onChangeText={setFrom} placeholder="YYYY-MM-DD" style={styles.dateInput} placeholderTextColor={colors.neutralLight} />
      <Text style={styles.label}>to</Text>
      <TextInput value={to} onChangeText={setTo} placeholder="YYYY-MM-DD" style={styles.dateInput} placeholderTextColor={colors.neutralLight} />
    </View>
  )
}

function Stat({ label, value, sub, tone, onPress }: {
  label: string; value: string | number; sub?: string; tone?: string; onPress?: () => void
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={styles.statCell}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.statValue, tone ? { color: tone } : null]}>{value}</Text>
      {sub ? <Text style={styles.small}>{sub}</Text> : null}
    </Pressable>
  )
}

type NeedRow = { key: string; icon: keyof typeof Ionicons.glyphMap; tint: string; bg: string; title: string; detail: string; action: string; go: () => void }

export default function Dashboard() {
  const { adminKey, role } = useAdminAuth()
  const [range, setRange] = useState<DashboardRange>('this_month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [dash, setDash] = useState<DashboardV2Data | null>(null)
  const [opsRange, setOpsRange] = useState<OpsRange>('next7')
  const [opsFrom, setOpsFrom] = useState('')
  const [opsTo, setOpsTo] = useState('')
  const [ops, setOps] = useState<OpsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [opsLoading, setOpsLoading] = useState(true)
  const [error, setError] = useState('')
  const [showMore, setShowMore] = useState(false)

  const [drillKey, setDrillKey] = useState<DrilldownKey | null>(null)
  const [drillRecords, setDrillRecords] = useState<DrilldownRecord[]>([])
  const [drillLoading, setDrillLoading] = useState(false)

  const loadDash = useCallback(async () => {
    if (!adminKey) return
    if (range === 'custom' && (!from || !to)) return
    setLoading(true); setError('')
    try { setDash(await fetchDashboardV2(adminKey, range, from, to)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load dashboard data.') }
    finally { setLoading(false) }
  }, [adminKey, range, from, to])

  const loadOps = useCallback(async () => {
    if (!adminKey) return
    if (opsRange === 'custom' && (!opsFrom || !opsTo)) return
    setOpsLoading(true)
    try { setOps(await fetchOperations(adminKey, opsRange, opsFrom, opsTo)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load operations data.') }
    finally { setOpsLoading(false) }
  }, [adminKey, opsRange, opsFrom, opsTo])

  useEffect(() => { loadDash() }, [loadDash])
  useEffect(() => { loadOps() }, [loadOps])

  const refresh = () => { loadDash(); loadOps() }

  const openDrill = async (key: DrilldownKey) => {
    if (!adminKey) return
    setDrillKey(key); setDrillRecords([]); setDrillLoading(true)
    try {
      const d = await fetchDashboardDrilldown(adminKey, range, key, from, to)
      setDrillRecords(d.drilldown_records ?? [])
    } catch { /* shown as empty */ }
    setDrillLoading(false)
  }

  const bo = dash?.business_overview
  const rc = dash?.revenue_collection
  const tp = dash?.trip_profitability
  const st = dash?.funnel.stages
  const v = (x: number | undefined) => (loading || x === undefined ? '…' : x)
  const m = (x: number | undefined) => (loading || x === undefined ? '…' : inr(x))
  const rangeLabel = DASH_RANGES.find(r => r.value === range)?.label.toLowerCase() ?? ''

  const totalBags = (dash?.service_types ?? []).reduce((s, r) => s + r.bags, 0)
  const totalBookings = (dash?.service_types ?? []).reduce((s, r) => s + r.bookings, 0)
  const totalRevenue = (dash?.service_types ?? []).reduce((s, r) => s + r.revenue, 0)

  // "Needs you": the website's Needs Attention reasons, grouped, plus
  // payments waiting for verification and quotes made but not sent.
  const needs: NeedRow[] = useMemo(() => {
    const rows: NeedRow[] = []
    const od = ops?.overdue ?? []
    const by = (code: string) => od.filter(b => (b.overdue_reasons ?? []).some(r => r.code === code))
    const first = (list: typeof od, dateKey: 'pickup_date' | 'delivery_date') => {
      const b = [...list].sort((a, c) => String(a[dateKey]).localeCompare(String(c[dateKey])))[0]
      return b ? `${b.customer_name || b.tracking_id}${b[dateKey] ? ` · ${shortDate(b[dateKey])}` : ''}${b.total_bags != null ? ` · ${b.total_bags} bags` : ''}` : ''
    }
    const more = (n: number) => (n > 1 ? ` and ${n - 1} more` : '')
    const noDriver = by('driver_unassigned')
    if (noDriver.length) rows.push({ key: 'driver', icon: 'person-add-outline', tint: '#b91c1c', bg: '#fef2f2',
      title: noDriver.length === 1 ? 'Assign an executive' : `Assign executives (${noDriver.length})`,
      detail: first(noDriver, 'pickup_date') + more(noDriver.length), action: 'Assign', go: () => router.push('/pickups') })
    const bond = by('indemnity_pending')
    if (bond.length) rows.push({ key: 'bond', icon: 'document-text-outline', tint: '#b45309', bg: '#fffbeb',
      title: `Bonds not signed yet (${bond.length})`, detail: first(bond, 'pickup_date') + more(bond.length), action: 'Open', go: () => router.push('/bookings') })
    const pOver = by('pickup_overdue')
    if (pOver.length) rows.push({ key: 'pover', icon: 'time-outline', tint: '#b91c1c', bg: '#fef2f2',
      title: `Pickups past their date (${pOver.length})`, detail: 'Status not moved to Picked Up yet', action: 'Open', go: () => router.push('/bookings') })
    const dOver = by('delivery_overdue')
    if (dOver.length) rows.push({ key: 'dover', icon: 'flag-outline', tint: '#b91c1c', bg: '#fef2f2',
      title: `Deliveries past their date (${dOver.length})`, detail: 'Status not moved to Delivered yet', action: 'Open', go: () => router.push('/bookings') })
    const drv = by('driver_details_not_shared')
    if (drv.length) rows.push({ key: 'drv', icon: 'car-outline', tint: '#b45309', bg: '#fffbeb',
      title: `Driver details not shared (${drv.length})`, detail: first(drv, 'pickup_date') + more(drv.length), action: 'Open', go: () => router.push('/pickups') })
    if (rc && rc.pending_verification > 0) rows.push({ key: 'pay', icon: 'card-outline', tint: '#15803d', bg: '#ecfdf5',
      title: 'Payments to check', detail: `${inr(rc.pending_verification)} waiting for verification`, action: 'Review', go: () => router.push('/payments') })
    const unsent = st ? Math.max(0, st.quotes_generated - st.quotes_sent) : 0
    if (unsent > 0) rows.push({ key: 'quotes', icon: 'paper-plane-outline', tint: colors.brandDark, bg: colors.brandLight,
      title: 'Quotes made, not sent', detail: `${unsent} ${rangeLabel === 'today' ? 'today' : `in ${rangeLabel}`}`, action: 'Send', go: () => router.push('/inquiries') })
    return rows
  }, [ops, rc, st, rangeLabel])

  const w = ops?.widgets

  return (
    <Screen scroll={false} padded={false}>
      <InstallAppHint />
      <AppHeader
        logo
        right={
          <>
            {role ? <View style={styles.roleBadge}><Text style={styles.roleBadgeText}>{role}</Text></View> : null}
            <Pressable onPress={refresh} hitSlop={6} style={styles.iconBtn} accessibilityLabel="Refresh">
              {loading || opsLoading ? <ActivityIndicator size="small" color={colors.textSecondary} /> : <Ionicons name="refresh" size={18} color={colors.textPrimary} />}
            </Pressable>
            <ProfileButton />
          </>
        }
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 16 }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} tintColor={colors.brand} />}
        showsVerticalScrollIndicator={false}
      >
        <View>
          <Text style={styles.dateLine}>{istDateLine()}</Text>
          <Text style={styles.hello}>{istGreeting()}</Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/* ── Needs you ── */}
        <View style={styles.needsCard}>
          <View style={styles.needsBar}>
            <Text style={styles.needsBarText}>NEEDS YOU</Text>
            {!opsLoading ? <View style={styles.needsCount}><Text style={styles.needsCountText}>{needs.length}</Text></View> : null}
          </View>
          {opsLoading && !ops ? (
            <ActivityIndicator style={{ padding: 16 }} color={colors.brand} />
          ) : needs.length === 0 ? (
            <Text style={[styles.small, { padding: 16 }]}>Nothing waiting on you right now.</Text>
          ) : (
            needs.map((n, i) => (
              <Pressable key={n.key} onPress={n.go} style={({ pressed }) => [styles.needRow, i < needs.length - 1 && styles.needRowLine, pressed && { opacity: 0.8 }]}>
                <View style={[styles.needIcon, { backgroundColor: n.bg }]}>
                  <Ionicons name={n.icon} size={18} color={n.tint} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.needTitle}>{n.title}</Text>
                  {n.detail ? <Text style={styles.small} numberOfLines={2}>{n.detail}</Text> : null}
                </View>
                <Text style={styles.needAction}>{n.action}</Text>
              </Pressable>
            ))
          )}
        </View>

        {/* ── Today's moves ── */}
        <View>
          <Text style={styles.sectionLabel}>TODAY'S MOVES</Text>
          <View style={styles.tiles}>
            <Pressable style={styles.tile} onPress={() => router.push('/pickups')}>
              <Text style={styles.label}>Pickups</Text>
              <Text style={styles.tileValue}>{opsLoading ? '…' : w?.todays_pickups ?? '—'}</Text>
            </Pressable>
            <Pressable style={styles.tile} onPress={() => router.push('/pickups')}>
              <Text style={styles.label}>Deliveries</Text>
              <Text style={styles.tileValue}>{opsLoading ? '…' : w?.todays_deliveries ?? '—'}</Text>
            </Pressable>
            <View style={styles.tile}>
              <Text style={styles.label}>Delivered</Text>
              <Text style={[styles.tileValue, { color: colors.success }]}>{opsLoading ? '…' : w?.delivered_today ?? '—'}</Text>
            </View>
          </View>
          <Text style={[styles.small, { marginTop: 8 }]}>
            {opsLoading ? ' ' : `${w?.upcoming_pickups_7d ?? 0} pickups in the next 7 days`}
          </Text>
        </View>

        {/* ── Money ── */}
        <Card style={{ padding: 16 }}>
          <Text style={styles.sectionLabel}>MONEY</Text>
          <Chips options={DASH_RANGES} value={range} onChange={setRange} />
          {range === 'custom' ? <DateRangeInputs from={from} to={to} setFrom={setFrom} setTo={setTo} /> : null}
          <Pressable onPress={() => openDrill('payments_received')}>
            <Text style={styles.label}>Collected</Text>
            <Text style={styles.bigValue}>{m(bo?.payments_received_amount)}</Text>
            <Text style={styles.small}>{loading || !bo ? ' ' : `${bo.payments_received_count} payments · tap to see them`}</Text>
          </Pressable>
          <View style={styles.statGrid}>
            <Stat label="Revenue" value={m(bo?.revenue)} />
            <Stat label="Outstanding now" value={m(bo?.outstanding_amount)} tone={colors.warning} />
            <Stat label="To verify" value={m(rc?.pending_verification)} onPress={() => router.push('/payments')} />
            <Stat label="Net revenue" value={m(rc?.net_revenue)} sub={rc ? `Refunds ${inr(rc.refunds)}` : undefined} />
          </View>
          <Text style={[styles.small, { marginTop: 10 }]}>
            {dash ? `${dateOnly(dash.range.from)} to ${dateOnly(dash.range.to)}. Outstanding is always today's balance.` : ''}
          </Text>
        </Card>

        {/* ── Funnel ── */}
        <Card style={{ padding: 16 }}>
          <Text style={styles.sectionLabel}>FROM INQUIRY TO DONE</Text>
          <View style={styles.funnel}>
            {([
              ['Inquiries', st?.total_inquiries, 'total_inquiries', colors.brand],
              ['Quotes sent', st?.quotes_sent, 'quotes_sent', '#FF8A3D'],
              ['Confirmed', st?.confirmed, 'confirmed_bookings', colors.textPrimary],
              ['Completed', st?.completed, 'completed', colors.success],
            ] as [string, number | undefined, DrilldownKey, string][]).map(([label, val, key, c]) => (
              <Pressable key={key} style={styles.funnelStep} onPress={() => openDrill(key)}>
                <View style={[styles.funnelBar, { backgroundColor: c }]} />
                <Text style={styles.funnelValue}>{v(val)}</Text>
                <Text style={styles.small}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.small, { marginTop: 10 }]}>
            {st ? `Quotes made ${st.quotes_generated} · Approved ${st.accepted} · Paid ${st.payment_received}` : ' '}
          </Text>
        </Card>

        {/* ── Upcoming confirmed bookings ── */}
        <View>
          <Text style={styles.sectionLabel}>UPCOMING BOOKINGS</Text>
          <Chips options={OPS_RANGES} value={opsRange} onChange={setOpsRange} />
          {opsRange === 'custom' ? <DateRangeInputs from={opsFrom} to={opsTo} setFrom={setOpsFrom} setTo={setOpsTo} /> : null}
          {opsLoading ? (
            <ActivityIndicator color={colors.brand} />
          ) : (ops?.upcoming_bookings ?? []).length === 0 ? (
            <Card><Text style={styles.emptyText}>No upcoming confirmed bookings in this window</Text></Card>
          ) : (
            <View style={styles.listCard}>
              {(ops?.upcoming_bookings ?? []).slice(0, 50).map((b, i, arr) => (
                <Pressable key={b.id} onPress={() => router.push(`/bookings/${b.id}`)}
                  style={({ pressed }) => [styles.listRow, i < arr.length - 1 && styles.needRowLine, pressed && { opacity: 0.8 }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.needTitle} numberOfLines={1}>{b.customer_name || '—'}</Text>
                    <Text style={styles.pickupWhen}>{daysLeft(b.pickup_date)}</Text>
                  </View>
                  <Text style={styles.small} numberOfLines={1}>
                    {b.from_city} → {b.to_city} · {b.total_bags ?? '—'} bags · Pickup {shortDate(b.pickup_date)}
                  </Text>
                  <View style={[styles.rowBetween, { marginTop: 6 }]}>
                    <Text style={styles.statusPill}>{statusLabel(b.status)}</Text>
                    <Text style={[styles.small, !b.driver_name && { color: '#b45309', fontWeight: '700' }]}>
                      {b.driver_name ? `Executive: ${b.driver_name}` : 'No executive yet'}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* ── Quick links ── */}
        <View style={styles.tiles}>
          {([['Bookings', '/bookings', 'cube-outline'], ['Invoices', '/invoices', 'receipt-outline'], ['Customers', '/customers', 'people-outline']] as [string, string, keyof typeof Ionicons.glyphMap][]).map(([label, href, icon]) => (
            <Pressable key={href} style={styles.linkTile} onPress={() => router.push(href as never)}>
              <Ionicons name={icon} size={18} color={colors.textPrimary} />
              <Text style={styles.linkTileText}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {/* ── More numbers: trips and service types ── */}
        <Pressable style={styles.moreBtn} onPress={() => setShowMore(x => !x)}>
          <Text style={styles.moreText}>{showMore ? 'Hide more numbers' : 'More numbers: trips and service types'}</Text>
          <Ionicons name={showMore ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
        </Pressable>

        {showMore ? (
          <>
            <Card style={{ padding: 16 }}>
              <Text style={styles.sectionLabel}>TRIPS ({rangeLabel.toUpperCase()})</Text>
              <View style={styles.statGrid}>
                <Stat label="Total trips" value={v(tp?.total_trips)} />
                <Stat label="Active trips" value={v(tp?.active_trips)} />
                <Stat label="Delivered trips" value={v(tp?.delivered_trips)} />
                <Stat label="Profit margin" value={loading || !tp ? '…' : tp.profit_margin.toFixed(1) + '%'} />
                <Stat label="Total income" value={m(tp?.total_income)} />
                <Stat label="Total expense" value={m(tp?.total_expense)} />
                <Stat label="Net profit" value={m(tp?.net_profit)} tone={(tp?.net_profit ?? 0) >= 0 ? colors.success : colors.error} />
                <Stat label="Avg revenue / trip" value={m(tp?.avg_revenue_per_trip)} sub={tp ? `Avg expense ${inr(tp.avg_expense_per_trip)}` : undefined} />
              </View>
            </Card>

            <Card style={{ padding: 16 }}>
              <Text style={styles.sectionLabel}>BOOKINGS BY SERVICE TYPE</Text>
              <Text style={styles.small}>All completed bookings, all time. Not affected by the period above.</Text>
              {!loading && (dash?.service_types ?? []).length > 0 ? (
                <Text style={[styles.needTitle, { marginTop: 8 }]}>
                  {totalBags.toLocaleString('en-IN')} bags across {totalBookings.toLocaleString('en-IN')} bookings · {inr(totalRevenue)}
                </Text>
              ) : null}
              <View style={[styles.tableRow, { marginTop: 8 }]}>
                <Text style={[styles.th, { flex: 2 }]}>SERVICE</Text>
                <Text style={styles.th}>BAGS</Text>
                <Text style={styles.th}>BOOKINGS</Text>
                <Text style={[styles.th, { flex: 1.3, textAlign: 'right' }]}>REVENUE</Text>
              </View>
              {loading ? (
                <ActivityIndicator color={colors.brand} />
              ) : (dash?.service_types ?? []).length === 0 ? (
                <Text style={styles.emptyText}>No completed bookings yet</Text>
              ) : (
                <>
                  {(dash?.service_types ?? []).map(s => (
                    <View key={s.service_label} style={styles.tableRow}>
                      <Text style={[styles.td, { flex: 2 }]}>{s.service_label}</Text>
                      <Text style={[styles.td, styles.bold]}>{s.bags}</Text>
                      <Text style={styles.td}>{s.bookings}</Text>
                      <Text style={[styles.td, { flex: 1.3, textAlign: 'right' }]}>{inr(s.revenue)}</Text>
                    </View>
                  ))}
                  <View style={[styles.tableRow, styles.totalRow]}>
                    <Text style={[styles.td, styles.bold, { flex: 2 }]}>Total</Text>
                    <Text style={[styles.td, styles.bold]}>{totalBags}</Text>
                    <Text style={[styles.td, styles.bold]}>{totalBookings}</Text>
                    <Text style={[styles.td, styles.bold, { flex: 1.3, textAlign: 'right' }]}>{inr(totalRevenue)}</Text>
                  </View>
                </>
              )}
            </Card>
          </>
        ) : null}
      </ScrollView>

      {/* Drill-down: exact records behind a figure, same as the website modal */}
      <Modal visible={!!drillKey} animationType="slide" onRequestClose={() => setDrillKey(null)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.needTitle}>{drillKey ? DRILL_TITLES[drillKey] : ''}</Text>
              <Text style={styles.small}>
                {drillLoading ? '…' : drillRecords.length} record{drillRecords.length === 1 ? '' : 's'}
              </Text>
            </View>
            <Pressable onPress={() => setDrillKey(null)} hitSlop={10} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.textPrimary} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            {drillLoading ? (
              <ActivityIndicator color={colors.brand} />
            ) : drillRecords.length === 0 ? (
              <Text style={styles.emptyText}>No records in this range.</Text>
            ) : (
              drillRecords.map(r => (
                <Card key={r.id} style={{ marginBottom: 10 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.needTitle}>{r.customer_name ?? '—'}</Text>
                    <Text style={styles.bold}>{r.amount != null ? inr(r.amount) : '—'}</Text>
                  </View>
                  <Text style={styles.small}>{dateOnly(r.date)} · {r.tracking_id ?? '—'}</Text>
                  <Text style={styles.small}>{r.route ?? '—'} · {r.status ?? '—'}</Text>
                </Card>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  )
}

const styles = StyleSheet.create({
  roleBadge: { backgroundColor: colors.brandLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  roleBadgeText: { ...type.caption, color: colors.brandDark, fontWeight: '700', textTransform: 'capitalize' },
  iconBtn: {
    width: 40, height: 40, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface,
  },
  dateLine: { ...type.small, color: colors.textSecondary },
  hello: { ...type.displaySm, fontSize: 24, lineHeight: 30, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.4 },
  error: { ...type.small, color: colors.error, textAlign: 'center' },
  sectionLabel: { ...type.caption, fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.textSecondary, marginBottom: 10 },
  label: { ...type.small, color: colors.textSecondary },
  small: { ...type.small, color: colors.textSecondary },

  needsCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', ...shadow.card },
  needsBar: { backgroundColor: colors.textPrimary, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  needsBarText: { ...type.caption, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: '#fff' },
  needsCount: { backgroundColor: colors.brand, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  needsCountText: { ...type.caption, fontWeight: '700', color: '#fff' },
  needRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  needRowLine: { borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
  needIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  needTitle: { ...type.bodyBold, color: colors.textPrimary, flexShrink: 1 },
  needAction: { ...type.smallBold, color: colors.brandDark },

  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12 },
  tileValue: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: colors.textPrimary, marginTop: 2 },

  chip: { height: 34, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { ...type.smallBold, color: colors.textSecondary },
  chipTextActive: { color: '#fff' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  dateInput: {
    flex: 1, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.lg, height: 40,
    paddingHorizontal: 10, color: colors.textPrimary, backgroundColor: '#fff',
  },

  bigValue: { fontSize: 30, lineHeight: 36, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.5, marginTop: 2 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, borderTopWidth: 1, borderTopColor: '#F0F0F0', paddingTop: 4 },
  statCell: { width: '50%', paddingTop: 10, paddingRight: 8 },
  statValue: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.textPrimary, marginTop: 2 },

  funnel: { flexDirection: 'row', gap: 8 },
  funnelStep: { flex: 1, gap: 6 },
  funnelBar: { height: 6, borderRadius: 3 },
  funnelValue: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: colors.textPrimary },

  listCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  listRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pickupWhen: { ...type.smallBold, color: colors.brandDark },
  statusPill: {
    ...type.caption, color: '#1d4ed8', backgroundColor: '#dbeafe', paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 999, overflow: 'hidden', fontWeight: '700',
  },
  emptyText: { ...type.body, color: colors.textMuted, textAlign: 'center' },

  linkTile: {
    flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
  },
  linkTileText: { ...type.smallBold, color: colors.textPrimary },
  moreBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48, paddingHorizontal: 16,
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
  },
  moreText: { ...type.smallBold, color: colors.textSecondary },

  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 6 },
  totalRow: { borderTopWidth: 2, borderTopColor: colors.border },
  th: { flex: 1, ...type.caption, color: colors.textMuted, fontWeight: '700' },
  td: { flex: 1, ...type.small, color: colors.textSecondary },
  bold: { fontWeight: '700', color: colors.textPrimary },
  modalWrap: { flex: 1, backgroundColor: colors.ground },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', padding: 20, paddingTop: 24,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: '#fff',
  },
})
