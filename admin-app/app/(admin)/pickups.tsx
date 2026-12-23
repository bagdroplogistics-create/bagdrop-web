import React, { useCallback, useMemo, useState } from 'react'
import { View, Text, StyleSheet, Pressable, FlatList, RefreshControl, ActivityIndicator, Linking, Platform } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen } from '@/components/Screen'
import { Card } from '@/components/Card'
import { TextField } from '@/components/TextField'
import { DateField } from '@/components/DateField'
import { Button } from '@/components/Button'
import { colors, radius, shadow } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { fetchPickups, pickupsPdfUrl, updateBooking, fetchAdminBookings, PickupItem, AdminBooking } from '@/lib/api'
import { getAdminPdf, pdfResultMessage } from '@/shared/pdfShare'
import { statusLabel } from '@/shared/statuses'

// Daily pickup list for the team, from confirmed bookings in the admin
// (payment received / admin approved through completed — the same range the
// admin calls a live booking). Read from GET /api/admin/pickups, earliest
// first, dates in India time. Picked up and the executive save through the
// normal booking PATCH, exactly like the booking page: Picked up moves the
// booking to Picked Up (the customer gets the usual Bags Picked Up message),
// and the executive is the booking's driver name and phone.

type Mode = 'today' | 'tomorrow' | 'week' | 'date'
type Kind = 'pickups' | 'deliveries'

// Deliveries (admin app new look, Dec 2026): read only, from the same
// GET /api/admin/bookings list the Bookings screen uses, live statuses
// only, then kept to bookings whose delivery date falls in the chosen days.
// No status buttons here: delivery status still changes on the booking page.
const DELIVERY_STATUSES = [
  'payment_received', 'payment_approved', 'confirmed', 'indemnity_bond_sent', 'indemnity_bond_signed',
  'pickup_scheduled', 'picked_up', 'in_transit', 'out_for_delivery', 'driver_details_shared', 'delivered',
]

function istToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}
function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
function dayLabel(iso: string, today: string) {
  const base = new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
  if (iso === today) return `Today, ${base}`
  if (iso === addDays(today, 1)) return `Tomorrow, ${base}`
  return base
}
const mapUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
const telUrl = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`

function openLink(url: string) {
  if (Platform.OS === 'web') window.open(url, url.startsWith('tel:') ? '_self' : '_blank')
  else Linking.openURL(url)
}

function listText(items: PickupItem[], title: string, multiDay: boolean) {
  const bags = items.reduce((n, p) => n + (p.bags ?? 0), 0)
  const lines = [`*Bagdrop pickups: ${title}*`, `${items.length} pickup${items.length === 1 ? '' : 's'}, ${bags} bag${bags === 1 ? '' : 's'}`]
  let day = ''
  items.forEach((p, i) => {
    if (p.pickup_date !== day) {
      day = p.pickup_date
      if (multiDay) lines.push('', `*${new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}*`)
    }
    lines.push(
      '',
      `${i + 1}. ${p.pickup_time || 'No time'} · ${p.name} · ${p.bags ?? '?'} bag${p.bags === 1 ? '' : 's'}${p.tracking_id ? ` · ${p.tracking_id}` : ''}`,
      `Pickup: ${p.pickup_address || p.from_city || '-'}`,
      `To: ${[p.to_city, p.drop_address].filter(Boolean).join(', ') || '-'}${p.flight ? ` (Flight ${p.flight})` : ''}`,
    )
    if (p.phone) lines.push(`Phone: ${p.phone}`)
    lines.push(`Executive: ${p.executive_name ? `${p.executive_name}${p.executive_phone ? ` ${p.executive_phone}` : ''}` : 'Not assigned'}`)
    const flags = [p.picked_up ? 'Picked up' : '', p.bond !== 'signed' ? 'Bond not signed' : '', !p.paid ? 'Payment pending' : ''].filter(Boolean)
    if (flags.length) lines.push(flags.join(' · '))
    if (p.instructions) lines.push(`Note: ${p.instructions}`)
  })
  return lines.join('\n')
}

export default function Pickups() {
  const { adminKey } = useAdminAuth()
  const [mode, setMode] = useState<Mode>('today')
  const [pickDate, setPickDate] = useState(istToday())
  const [items, setItems] = useState<PickupItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [pdfBusy, setPdfBusy] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [rowNote, setRowNote] = useState<{ id: string; ok: boolean; text: string } | null>(null)
  const [execEdit, setExecEdit] = useState<{ id: string; name: string; phone: string } | null>(null)
  const [kind, setKind] = useState<Kind>('pickups')
  const [deliveries, setDeliveries] = useState<AdminBooking[]>([])
  const [delLoading, setDelLoading] = useState(false)

  const today = istToday()
  const range = useMemo(() => {
    if (mode === 'today') return { from: today, to: today }
    if (mode === 'tomorrow') return { from: addDays(today, 1), to: addDays(today, 1) }
    if (mode === 'week') return { from: today, to: addDays(today, 6) }
    return { from: pickDate, to: pickDate }
  }, [mode, pickDate, today])
  const singleDay = range.from === range.to
  const title = singleDay ? dayLabel(range.from, today) : `${dayLabel(range.from, today)} to ${dayLabel(range.to, today)}`

  const load = useCallback(async () => {
    if (!adminKey) return
    setLoading(true); setError('')
    try {
      const res = await fetchPickups(adminKey, range.from, range.to)
      setItems(res.pickups)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load pickups.')
    } finally {
      setLoading(false)
    }
  }, [adminKey, range.from, range.to])

  const loadDeliveries = useCallback(async () => {
    if (!adminKey) return
    setDelLoading(true); setError('')
    try {
      const res = await fetchAdminBookings(adminKey, { statuses: DELIVERY_STATUSES, limit: 200 })
      const list = (res.bookings ?? [])
        .filter(b => !!b.delivery_date && String(b.delivery_date).slice(0, 10) >= range.from && String(b.delivery_date).slice(0, 10) <= range.to)
        .sort((a, b) => String(a.delivery_date).localeCompare(String(b.delivery_date)))
      setDeliveries(list)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load deliveries.')
    } finally {
      setDelLoading(false)
    }
  }, [adminKey, range.from, range.to])

  // Reload whenever the tab comes into view, so bookings confirmed since
  // show up without a manual refresh.
  useFocusEffect(useCallback(() => { load(); loadDeliveries() }, [load, loadDeliveries]))
  const delivered = deliveries.filter(b => b.status === 'delivered').length

  const bags = items.reduce((n, p) => n + (p.bags ?? 0), 0)
  const done = items.filter(p => p.picked_up).length
  const bondsOpen = items.filter(p => p.bond !== 'signed' && !p.picked_up).length
  const noExec = items.filter(p => !p.executive_name && !p.picked_up).length

  async function sharePdf() {
    if (!adminKey) return
    setPdfBusy(true); setError(''); setMsg('')
    try {
      const r = await getAdminPdf(adminKey, pickupsPdfUrl(range.from), `Bagdrop_Pickups_${range.from}.pdf`, 'share')
      setMsg(pdfResultMessage(r, 'Pickup list PDF'))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the PDF.')
    } finally {
      setPdfBusy(false)
    }
  }

  function shareWhatsApp() {
    openLink(`https://wa.me/?text=${encodeURIComponent(listText(items, title, !singleDay))}`)
  }

  async function markPickedUp(p: PickupItem) {
    if (!adminKey) return
    setSavingId(p.id); setRowNote(null)
    try {
      await updateBooking(adminKey, p.id, { status: 'picked_up', reason: 'Marked picked up from the phone app Pickups list' })
      setItems(list => list.map(x => (x.id === p.id ? { ...x, picked_up: true, status: 'picked_up' } : x)))
      setRowNote({ id: p.id, ok: true, text: 'Marked picked up.' })
      setConfirmId(null)
    } catch (e) {
      setRowNote({ id: p.id, ok: false, text: e instanceof Error ? e.message : 'Could not mark it picked up.' })
    } finally {
      setSavingId(null)
    }
  }

  async function saveExecutive() {
    if (!adminKey || !execEdit) return
    const { id, name, phone } = execEdit
    setSavingId(id); setRowNote(null)
    try {
      await updateBooking(adminKey, id, { driver_name: name.trim(), driver_phone: phone.trim() })
      setItems(list => list.map(x => (x.id === id ? { ...x, executive_name: name.trim() || null, executive_phone: phone.trim() || null } : x)))
      setRowNote({ id, ok: true, text: 'Executive saved.' })
      setExecEdit(null)
    } catch (e) {
      setRowNote({ id, ok: false, text: e instanceof Error ? e.message : 'Could not save the executive.' })
    } finally {
      setSavingId(null)
    }
  }

  const header = (
    <View>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Moves</Text>
          <Text style={styles.sub}>Pickups and deliveries, earliest first</Text>
        </View>
        <Pressable style={styles.refresh} onPress={() => { load(); loadDeliveries() }} disabled={loading || delLoading} hitSlop={6} accessibilityLabel="Refresh">
          {loading || delLoading ? <ActivityIndicator size="small" color={colors.textSecondary} /> : <Ionicons name="refresh" size={18} color={colors.textSecondary} />}
        </Pressable>
      </View>

      <View style={styles.segment}>
        {([['pickups', `Pickups · ${items.length}`], ['deliveries', `Deliveries · ${deliveries.length}`]] as [Kind, string][]).map(([k, label]) => (
          <Pressable key={k} style={[styles.segBtn, kind === k && styles.segBtnOn]} onPress={() => setKind(k)}>
            <Text style={[styles.segText, kind === k && styles.segTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.chips}>
        {([['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', '7 days'], ['date', 'Date']] as [Mode, string][]).map(([k, label]) => (
          <Pressable key={k} style={[styles.chip, mode === k && styles.chipOn]} onPress={() => setMode(k)}>
            <Text style={[styles.chipText, mode === k && styles.chipTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {mode === 'date' ? (
        <View style={{ paddingHorizontal: 20 }}>
          <DateField value={pickDate} onChange={v => v && setPickDate(v)} />
        </View>
      ) : null}

      {kind === 'pickups' ? (
        <>
          <View style={styles.summary}>
            <Text style={styles.summaryDay}>{title}</Text>
            <Text style={styles.summaryText}>
              {loading && !items.length ? 'Loading…' : `${items.length} pickup${items.length === 1 ? '' : 's'} · ${bags} bag${bags === 1 ? '' : 's'} · ${done} picked up`}
            </Text>
            {bondsOpen || noExec ? (
              <View style={styles.flags}>
                {bondsOpen ? <View style={[styles.flag, { backgroundColor: '#fee2e2' }]}><Text style={[styles.flagText, { color: '#b91c1c' }]}>{bondsOpen} bond{bondsOpen === 1 ? '' : 's'} not signed</Text></View> : null}
                {noExec ? <View style={[styles.flag, { backgroundColor: '#fef3c7' }]}><Text style={[styles.flagText, { color: '#92400e' }]}>{noExec} without an executive</Text></View> : null}
              </View>
            ) : null}
          </View>

          <View style={styles.topActions}>
            <Button label="WhatsApp list" variant="outline" onPress={shareWhatsApp} disabled={loading || !items.length} style={{ flex: 1 }} />
            {singleDay ? (
              <Button label="Share PDF" variant="outline" onPress={sharePdf} loading={pdfBusy} disabled={loading || pdfBusy} style={{ flex: 1 }} />
            ) : null}
          </View>
        </>
      ) : (
        <View style={styles.summary}>
          <Text style={styles.summaryDay}>{title}</Text>
          <Text style={styles.summaryText}>
            {delLoading && !deliveries.length ? 'Loading…' : `${deliveries.length} deliver${deliveries.length === 1 ? 'y' : 'ies'} · ${delivered} delivered`}
          </Text>
        </View>
      )}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {msg ? <Text style={styles.successText}>{msg}</Text> : null}
    </View>
  )

  if (kind === 'deliveries') {
    return (
      <Screen scroll={false} padded={false}>
        <FlatList
          data={deliveries}
          keyExtractor={b => b.id}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListHeaderComponent={header}
          refreshControl={<RefreshControl refreshing={delLoading && deliveries.length > 0} onRefresh={loadDeliveries} tintColor={colors.brand} />}
          ListEmptyComponent={
            delLoading ? <ActivityIndicator style={{ marginTop: 24 }} color={colors.brand} />
              : <Card style={{ marginHorizontal: 20, marginTop: 12 }}><Text style={styles.emptyText}>No deliveries {singleDay ? 'on this day' : 'in these days'}.</Text></Card>
          }
          renderItem={({ item: b, index }) => {
            const day = String(b.delivery_date).slice(0, 10)
            const showDay = !singleDay && (index === 0 || String(deliveries[index - 1].delivery_date).slice(0, 10) !== day)
            const done = b.status === 'delivered'
            const driver = (b.driver_name as string | null | undefined) || null
            const dropTo = [b.to_city, b.drop_address].filter(Boolean).join(', ')
            return (
              <View style={{ paddingHorizontal: 20 }}>
                {showDay ? <Text style={styles.dayHead}>{dayLabel(day, today)}</Text> : null}
                <Card style={done ? { ...styles.card, ...styles.cardDone } : styles.card}>
                  <View style={styles.topRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{b.customer_name || '—'}</Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {b.tracking_id}{b.total_bags != null ? ` · ${b.total_bags} bag${b.total_bags === 1 ? '' : 's'}` : ''}{b.service_label ? ` · ${b.service_label}` : ''}
                      </Text>
                    </View>
                    <View style={[styles.flag, { backgroundColor: done ? '#dcfce7' : colors.cream }]}>
                      <Text style={[styles.flagText, { color: done ? '#15803d' : colors.textSecondary }]}>{statusLabel(b.status)}</Text>
                    </View>
                  </View>
                  <View style={styles.line}>
                    <Ionicons name="location-outline" size={15} color={colors.brand} />
                    <Text style={styles.lineText}>From {b.from_city || '—'}</Text>
                  </View>
                  <View style={styles.line}>
                    <Ionicons name="flag-outline" size={15} color={colors.textPrimary} />
                    <Text style={styles.lineText}>{dropTo || 'No drop address'}</Text>
                  </View>
                  <View style={styles.execRow}>
                    <Ionicons name="person-outline" size={15} color={driver ? colors.textSecondary : '#b45309'} />
                    <Text style={[styles.execText, !driver && { color: '#b45309', fontWeight: '700' }]}>
                      {driver ? `Executive: ${driver}` : 'No executive yet'}
                    </Text>
                  </View>
                  <View style={styles.btnRow}>
                    {b.customer_phone ? (
                      <Pressable style={styles.smallBtn} onPress={() => openLink(telUrl(b.customer_phone!))}>
                        <Ionicons name="call-outline" size={16} color={colors.textPrimary} /><Text style={styles.smallBtnText}>Call</Text>
                      </Pressable>
                    ) : null}
                    {dropTo ? (
                      <Pressable style={styles.smallBtn} onPress={() => openLink(mapUrl(b.drop_address || b.to_city || ''))}>
                        <Ionicons name="navigate-outline" size={16} color={colors.textPrimary} /><Text style={styles.smallBtnText}>Map</Text>
                      </Pressable>
                    ) : null}
                    <Pressable style={styles.smallBtn} onPress={() => router.push(`/bookings/${b.id}`)}>
                      <Ionicons name="open-outline" size={16} color={colors.textPrimary} /><Text style={styles.smallBtnText}>Booking</Text>
                    </Pressable>
                  </View>
                </Card>
              </View>
            )
          }}
        />
      </Screen>
    )
  }

  return (
    <Screen scroll={false} padded={false}>
      <FlatList
        data={items}
        keyExtractor={p => p.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading && items.length > 0} onRefresh={load} tintColor={colors.brand} />}
        ListEmptyComponent={
          loading ? <ActivityIndicator style={{ marginTop: 24 }} color={colors.brand} />
            : <Card style={{ marginHorizontal: 20, marginTop: 12 }}><Text style={styles.emptyText}>No confirmed pickups {singleDay ? 'on this day' : 'in these days'}.</Text></Card>
        }
        renderItem={({ item: p, index }) => {
          const showDay = !singleDay && (index === 0 || items[index - 1].pickup_date !== p.pickup_date)
          const editing = execEdit?.id === p.id
          const confirming = confirmId === p.id
          return (
            <View style={{ paddingHorizontal: 20 }}>
              {showDay ? <Text style={styles.dayHead}>{dayLabel(p.pickup_date, today)}</Text> : null}
              <Card style={p.picked_up ? { ...styles.card, ...styles.cardDone } : styles.card}>
                <View style={styles.topRow}>
                  <View style={styles.timeBox}>
                    <Text style={styles.timeText} numberOfLines={2}>{p.pickup_time || 'No time'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {p.tracking_id ?? ''}{p.tracking_id ? ' · ' : ''}{p.bags ?? '?'} bag{p.bags === 1 ? '' : 's'}{p.service ? ` · ${p.service}` : ''}
                    </Text>
                  </View>
                  {p.picked_up ? (
                    <View style={[styles.badge, { backgroundColor: '#dcfce7' }]}><Text style={[styles.badgeText, { color: '#15803d' }]}>Picked up</Text></View>
                  ) : null}
                </View>

                <View style={styles.line}>
                  <Ionicons name="location-outline" size={15} color={colors.brand} />
                  <Text style={styles.lineText}>{p.pickup_address || p.from_city || 'No pickup address'}</Text>
                </View>
                <View style={styles.line}>
                  <Ionicons name="arrow-forward" size={15} color={colors.neutralMid} />
                  <Text style={styles.lineText}>
                    {[p.to_city, p.drop_address].filter(Boolean).join(', ') || 'No drop address'}
                    {p.flight ? ` · Flight ${p.flight}` : ''}
                  </Text>
                </View>
                {p.instructions ? (
                  <View style={styles.line}>
                    <Ionicons name="information-circle-outline" size={15} color={colors.neutralMid} />
                    <Text style={styles.lineText}>{p.instructions}</Text>
                  </View>
                ) : null}

                <View style={styles.flags}>
                  <View style={[styles.flag, { backgroundColor: p.bond === 'signed' ? '#dcfce7' : '#fee2e2' }]}>
                    <Text style={[styles.flagText, { color: p.bond === 'signed' ? '#15803d' : '#b91c1c' }]}>
                      {p.bond === 'signed' ? 'Bond signed' : p.bond === 'sent' ? 'Bond sent, not signed' : 'Bond not signed'}
                    </Text>
                  </View>
                  {!p.paid ? (
                    <View style={[styles.flag, { backgroundColor: '#fef3c7' }]}><Text style={[styles.flagText, { color: '#b45309' }]}>Payment pending</Text></View>
                  ) : null}
                  <View style={[styles.flag, { backgroundColor: colors.cream }]}><Text style={[styles.flagText, { color: colors.textSecondary }]}>{statusLabel(p.status)}</Text></View>
                </View>

                {editing ? (
                  <View style={styles.execBox}>
                    <TextField label="Executive name" value={execEdit!.name} onChangeText={v => setExecEdit(x => (x ? { ...x, name: v } : x))} />
                    <TextField label="Executive phone" value={execEdit!.phone} onChangeText={v => setExecEdit(x => (x ? { ...x, phone: v } : x))} keyboardType="phone-pad" />
                    <View style={styles.actions}>
                      <Button label="Save" onPress={saveExecutive} loading={savingId === p.id} style={{ flex: 1 }} />
                      <Button label="Cancel" variant="outline" onPress={() => setExecEdit(null)} disabled={savingId === p.id} style={{ flex: 1 }} />
                    </View>
                  </View>
                ) : (
                  <Pressable style={styles.execRow} onPress={() => setExecEdit({ id: p.id, name: p.executive_name ?? '', phone: p.executive_phone ?? '' })}>
                    <Ionicons name="person-outline" size={15} color={p.executive_name ? colors.textSecondary : '#b45309'} />
                    <Text style={[styles.execText, !p.executive_name && { color: '#b45309', fontWeight: '700' }]}>
                      {p.executive_name ? `Executive: ${p.executive_name}${p.executive_phone ? ` · ${p.executive_phone}` : ''}` : 'No executive yet'}
                    </Text>
                    <Text style={styles.execEdit}>{p.executive_name ? 'Change' : 'Assign'}</Text>
                  </Pressable>
                )}

                <View style={styles.btnRow}>
                  {p.phone ? (
                    <Pressable style={styles.smallBtn} onPress={() => openLink(telUrl(p.phone!))}>
                      <Ionicons name="call-outline" size={16} color={colors.textPrimary} /><Text style={styles.smallBtnText}>Call</Text>
                    </Pressable>
                  ) : null}
                  {p.pickup_address || p.from_city ? (
                    <Pressable style={styles.smallBtn} onPress={() => openLink(mapUrl(p.pickup_address || p.from_city || ''))}>
                      <Ionicons name="navigate-outline" size={16} color={colors.textPrimary} /><Text style={styles.smallBtnText}>Map</Text>
                    </Pressable>
                  ) : null}
                  <Pressable style={styles.smallBtn} onPress={() => router.push(`/bookings/${p.id}`)}>
                    <Ionicons name="open-outline" size={16} color={colors.textPrimary} /><Text style={styles.smallBtnText}>Booking</Text>
                  </Pressable>
                </View>
                {!p.picked_up && !confirming ? (
                  <Button label="Mark picked up" onPress={() => setConfirmId(p.id)} style={{ marginTop: 10 }} />
                ) : null}

                {confirming ? (
                  <View style={styles.confirmBox}>
                    <Text style={styles.confirmText}>
                      Mark {p.name} as picked up? The booking moves to Picked Up and the customer gets the usual Bags Picked Up message, the same as changing it on the website.
                    </Text>
                    <View style={styles.actions}>
                      <Button label="Yes, picked up" onPress={() => markPickedUp(p)} loading={savingId === p.id} style={{ flex: 1 }} />
                      <Button label="Cancel" variant="outline" onPress={() => setConfirmId(null)} disabled={savingId === p.id} style={{ flex: 1 }} />
                    </View>
                  </View>
                ) : null}
                {rowNote && rowNote.id === p.id ? <Text style={rowNote.ok ? styles.rowOk : styles.rowErr}>{rowNote.text}</Text> : null}
              </Card>
            </View>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, marginBottom: 10 },
  segment: { flexDirection: 'row', marginHorizontal: 20, marginBottom: 12, padding: 4, gap: 4, borderRadius: radius.lg, backgroundColor: '#E9EAEE' },
  segBtn: { flex: 1, height: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segBtnOn: { backgroundColor: colors.surface, ...shadow.card },
  segText: { ...type.smallBold, color: colors.textSecondary },
  segTextOn: { color: colors.textPrimary },
  chip: { height: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { ...type.small, color: colors.textSecondary },
  chipTextOn: { color: '#fff', fontWeight: '700' },
  summary: { marginHorizontal: 20, padding: 14, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginTop: 2 },
  summaryDay: { ...type.bodyBold, color: colors.textPrimary },
  summaryText: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  summaryWarn: { ...type.smallBold, color: '#b91c1c', marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 20 },
  refresh: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dayHead: { ...type.smallBold, color: colors.textSecondary, marginTop: 14, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.4 },
  card: { marginTop: 10 },
  cardDone: { opacity: 0.75 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timeBox: { minWidth: 62, maxWidth: 84, paddingVertical: 6, paddingHorizontal: 6, borderRadius: radius.md, backgroundColor: colors.brandLight, alignItems: 'center' },
  timeText: { ...type.smallBold, color: colors.brandDark, textAlign: 'center' },
  name: { ...type.bodyBold, color: colors.textPrimary },
  meta: { ...type.caption, color: colors.textMuted, marginTop: 2 },
  badge: { borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { ...type.caption, fontWeight: '700' },
  line: { flexDirection: 'row', gap: 6, marginTop: 8, alignItems: 'flex-start' },
  lineText: { ...type.small, color: colors.textSecondary, flex: 1 },
  flags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  flag: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  flagText: { fontSize: 11, fontWeight: '700' },
  execRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingVertical: 6 },
  execText: { ...type.small, color: colors.textSecondary, flex: 1 },
  execEdit: { ...type.smallBold, color: colors.brand },
  execBox: { marginTop: 10 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  smallBtn: {
    flex: 1, minWidth: 90, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface,
  },
  pickBtn: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  smallBtnText: { ...type.smallBold, color: colors.textPrimary },
  confirmBox: { marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.warningBg },
  confirmText: { ...type.small, color: colors.textPrimary },
  rowOk: { ...type.small, color: colors.success, marginTop: 8 },
  rowErr: { ...type.small, color: colors.error, marginTop: 8 },
  emptyText: { ...type.body, color: colors.textMuted, textAlign: 'center' },
  errorText: { ...type.small, color: colors.error, marginTop: 8, paddingHorizontal: 20 },
  successText: { ...type.small, color: colors.success, marginTop: 8, paddingHorizontal: 20 },
})
