import React, { useCallback, useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, Pressable } from 'react-native'
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen } from '@/components/Screen'
import { Card } from '@/components/Card'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/Button'
import { BackHeader } from '@/components/BackHeader'
import { colors, radius } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { fetchLr, updateLr, lrPdfUrl, lrLabelsPdfUrl, AdminLr } from '@/lib/api'
import { LR_STATUSES, lrStatusMeta, lrFileName, lrLabelsFileName, shortDate } from '@/shared/lr'
import { getAdminPdf, pdfResultMessage } from '@/shared/pdfShare'
import { rupeesDecimal } from '@/shared/quotes'

// Phone version of the website's LR page (app/(admin)/admin/lrs/[id]/page.tsx):
// view the LR, preview it and its bag labels as they will print, share /
// download the PDFs (same 2-copies-per-A4 GC note the website prints), move
// its status, fill in the vehicle / driver details the team usually only
// knows on the day, and open Edit LR for every other field and the charges.
export default function LrDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { adminKey } = useAdminAuth()
  const [lr, setLr] = useState<AdminLr | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [pdfBusy, setPdfBusy] = useState<'share' | 'download' | null>(null)
  const [labelsBusy, setLabelsBusy] = useState<'share' | 'download' | null>(null)
  const [labelsNote, setLabelsNote] = useState<{ ok: boolean; text: string } | null>(null)

  const [pendingStatus, setPendingStatus] = useState<string | null>(null)
  const [statusSaving, setStatusSaving] = useState(false)

  const [vehicle, setVehicle] = useState('')
  const [driverName, setDriverName] = useState('')
  const [driverMobile, setDriverMobile] = useState('')
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)

  const fill = (l: AdminLr) => {
    setLr(l)
    setVehicle(l.vehicle_number ?? '')
    setDriverName(l.driver_name ?? '')
    setDriverMobile(l.driver_mobile ?? '')
    setRemarks(l.remarks ?? '')
  }

  const load = useCallback(async () => {
    if (!adminKey || !id) return
    setError('')
    try {
      const res = await fetchLr(adminKey, id)
      fill(res.lr)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this LR.')
    } finally {
      setLoading(false)
    }
  }, [adminKey, id])

  // Load again whenever the screen comes back into view, e.g. after Edit LR.
  useFocusEffect(useCallback(() => { load() }, [load]))

  async function pdf(mode: 'share' | 'download') {
    if (!adminKey || !lr) return
    setPdfBusy(mode); setError(''); setMsg('')
    try {
      const r = await getAdminPdf(adminKey, lrPdfUrl(lr.id), lrFileName(lr), mode)
      setMsg(pdfResultMessage(r, `LR ${lr.lr_number}`))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the LR PDF.')
    } finally {
      setPdfBusy(null)
    }
  }

  // GC bag labels: one A4 label per bag, same as the website's Bag labels button.
  async function labels(mode: 'share' | 'download') {
    if (!adminKey || !lr) return
    setLabelsBusy(mode); setLabelsNote(null)
    try {
      const r = await getAdminPdf(adminKey, lrLabelsPdfUrl(lr.id), lrLabelsFileName(lr), mode)
      const text = pdfResultMessage(r, `Bag labels for ${lr.lr_number}`)
      setLabelsNote(text ? { ok: true, text } : null)
    } catch (e) {
      setLabelsNote({ ok: false, text: e instanceof Error ? e.message : 'Could not get the bag labels.' })
    } finally {
      setLabelsBusy(null)
    }
  }

  async function changeStatus() {
    if (!adminKey || !lr || !pendingStatus) return
    setStatusSaving(true); setError(''); setMsg('')
    try {
      await updateLr(adminKey, lr.id, { status: pendingStatus, note: 'Changed from the phone app' })
      setMsg(`Status changed to ${lrStatusMeta(pendingStatus).label}.`)
      setPendingStatus(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the status.')
    } finally {
      setStatusSaving(false)
    }
  }

  async function saveDetails() {
    if (!adminKey || !lr) return
    setSaving(true); setError(''); setMsg('')
    try {
      const res = await updateLr(adminKey, lr.id, {
        vehicle_number: vehicle.trim().toUpperCase() || null,
        driver_name: driverName.trim() || null,
        driver_mobile: driverMobile.trim() || null,
        remarks: remarks.trim() || null,
      })
      fill({ ...lr, ...res.lr })
      setMsg('Saved.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Screen><BackHeader /><ActivityIndicator color={colors.brand} /></Screen>
  if (!lr) return <Screen><BackHeader /><Text style={styles.errorText}>{error || 'LR not found.'}</Text></Screen>

  const meta = lrStatusMeta(lr.status)
  const changed =
    vehicle.trim().toUpperCase() !== (lr.vehicle_number ?? '') ||
    driverName.trim() !== (lr.driver_name ?? '') ||
    driverMobile.trim() !== (lr.driver_mobile ?? '') ||
    remarks.trim() !== (lr.remarks ?? '')

  const kv = (k: string, v: React.ReactNode) => (
    <View style={styles.kv}><Text style={styles.k}>{k}</Text><Text style={styles.v}>{v ?? '—'}</Text></View>
  )

  return (
    <Screen>
      <BackHeader />
      <Text style={styles.caption}>GC NO.</Text>
      <Text style={styles.title}>{lr.lr_number}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
        <View style={[styles.badge, { backgroundColor: meta.bg }]}>
          <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
        </View>
        <Text style={styles.sub}>LR date {shortDate(lr.lr_date)}</Text>
      </View>

      <View style={styles.actions}>
        <Button label="Preview LR" variant="secondary" onPress={() => router.push(`/lrs/preview/${lr.id}?kind=lr`)} style={{ flex: 1 }} />
        <Button label="Edit LR" variant="outline" onPress={() => router.push(`/lrs/edit/${lr.id}`)} style={{ flex: 1 }} />
      </View>
      <View style={styles.actions}>
        <Button label="Share PDF" onPress={() => pdf('share')} loading={pdfBusy === 'share'} disabled={!!pdfBusy} style={{ flex: 1 }} />
        <Button label="Download" variant="outline" onPress={() => pdf('download')} loading={pdfBusy === 'download'} disabled={!!pdfBusy} style={{ flex: 1 }} />
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {msg ? <Text style={styles.successText}>{msg}</Text> : null}

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Bag labels</Text>
        <Text style={styles.partySub}>
          {Math.max(1, Number(lr.total_bags) || 1)} label{Math.max(1, Number(lr.total_bags) || 1) === 1 ? '' : 's'}, one A4 page per bag, with the GC barcode and delivery address.
        </Text>
        <Button label="Preview labels" variant="secondary" onPress={() => router.push(`/lrs/preview/${lr.id}?kind=labels`)} style={{ marginTop: 12 }} />
        <View style={styles.actions}>
          <Button label="Share labels" onPress={() => labels('share')} loading={labelsBusy === 'share'} disabled={!!labelsBusy} style={{ flex: 1 }} />
          <Button label="Download" variant="outline" onPress={() => labels('download')} loading={labelsBusy === 'download'} disabled={!!labelsBusy} style={{ flex: 1 }} />
        </View>
        {labelsNote ? <Text style={labelsNote.ok ? styles.successText : styles.errorText}>{labelsNote.text}</Text> : null}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Shipment</Text>
        {kv('Route', `${lr.from_city || '—'} to ${lr.to_city || '—'}`)}
        {kv('Pickup', shortDate(lr.booking_pickup_date ?? lr.lr_date))}
        {kv('Delivery', shortDate(lr.booking_delivery_date))}
        {kv('Bags', lr.total_bags)}
        {kv('Content', lr.content_description)}
        {lr.actual_weight != null ? kv('Weight', `${lr.actual_weight} kg`) : null}
        {kv('Mode', lr.mode)}
        {lr.ti_tag ? kv('Ti-Tag', lr.ti_tag) : null}
        {lr.branch_name || lr.branch_code ? kv('Branch', lr.branch_name || lr.branch_code) : null}
        {lr.booking_id ? (
          <Pressable style={styles.linkRow} onPress={() => router.push(`/bookings/${lr.booking_id}`)}>
            <Ionicons name="open-outline" size={16} color={colors.brand} />
            <Text style={styles.linkText}>Open booking</Text>
          </Pressable>
        ) : null}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Consignor (sender)</Text>
        <Text style={styles.party}>{lr.consignor_name || '—'}</Text>
        {lr.consignor_mobile ? <Text style={styles.partySub}>{lr.consignor_mobile}</Text> : null}
        {lr.consignor_address ? <Text style={styles.partySub}>{lr.consignor_address}</Text> : null}
        <View style={styles.divider} />
        <Text style={styles.sectionTitle}>Consignee (receiver)</Text>
        <Text style={styles.party}>{lr.consignee_name || '—'}</Text>
        {lr.consignee_mobile ? <Text style={styles.partySub}>{lr.consignee_mobile}</Text> : null}
        {(lr.delivery_address || lr.consignee_address) ? <Text style={styles.partySub}>{lr.delivery_address || lr.consignee_address}</Text> : null}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Charges</Text>
        {kv('Sub total', rupeesDecimal(Number(lr.sub_total ?? 0)))}
        {Number(lr.cgst_amount ?? 0) > 0 ? kv('CGST + SGST', rupeesDecimal(Number(lr.cgst_amount ?? 0) + Number(lr.sgst_amount ?? 0))) : null}
        {Number(lr.igst_amount ?? 0) > 0 ? kv('IGST', rupeesDecimal(Number(lr.igst_amount ?? 0))) : null}
        <View style={styles.kv}>
          <Text style={[styles.k, { fontWeight: '700', color: colors.textPrimary }]}>Total</Text>
          <Text style={[styles.v, { fontWeight: '800', color: colors.brand, fontSize: 16 }]}>{rupeesDecimal(Number(lr.total_amount ?? 0))}</Text>
        </View>
        {kv('Payment terms', lr.payment_terms)}
        {kv('LR type', lr.lr_type)}
        <Pressable style={styles.linkRow} onPress={() => router.push(`/lrs/edit/${lr.id}`)}>
          <Ionicons name="create-outline" size={16} color={colors.brand} />
          <Text style={styles.linkText}>Edit charges, parties and other details</Text>
        </Pressable>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.sectionTitle}>Status</Text>
        <View style={styles.statusRow}>
          {LR_STATUSES.map(s => {
            const m = lrStatusMeta(s)
            const active = lr.status === s
            const picked = pendingStatus === s
            return (
              <Pressable
                key={s}
                disabled={active || statusSaving}
                onPress={() => setPendingStatus(s)}
                style={[styles.statusChip, active && { backgroundColor: m.bg, borderColor: m.color }, picked && { borderColor: m.color, borderWidth: 2 }]}
              >
                <Text style={[styles.statusChipText, (active || picked) && { color: m.color, fontWeight: '700' }]}>{m.label}</Text>
              </Pressable>
            )
          })}
        </View>
        {pendingStatus ? (
          <View style={styles.confirmBox}>
            <Text style={styles.confirmText}>Change this LR to {lrStatusMeta(pendingStatus).label}?</Text>
            <View style={styles.actions}>
              <Button label="Change status" onPress={changeStatus} loading={statusSaving} style={{ flex: 1 }} />
              <Button label="Cancel" variant="outline" onPress={() => setPendingStatus(null)} disabled={statusSaving} style={{ flex: 1 }} />
            </View>
          </View>
        ) : null}
      </Card>

      <Card style={{ ...styles.card, marginBottom: 32 }}>
        <Text style={styles.sectionTitle}>Vehicle and driver</Text>
        <TextField label="Vehicle number" value={vehicle} onChangeText={setVehicle} autoCapitalize="characters" placeholder="e.g. MH01AB1234" />
        <TextField label="Driver name" value={driverName} onChangeText={setDriverName} />
        <TextField label="Driver mobile" value={driverMobile} onChangeText={setDriverMobile} keyboardType="phone-pad" />
        <TextField label="Remarks" value={remarks} onChangeText={setRemarks} multiline style={{ minHeight: 70, textAlignVertical: 'top' }} />
        <Button label="Save" onPress={saveDetails} loading={saving} disabled={!changed} />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: colors.textMuted },
  title: { ...type.displaySm, color: colors.textPrimary },
  sub: { ...type.small, color: colors.textMuted },
  badge: { borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { ...type.caption, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  card: { marginTop: 12 },
  sectionTitle: { ...type.smallBold, color: colors.textSecondary, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, gap: 12 },
  k: { ...type.small, color: colors.textMuted },
  v: { ...type.smallBold, color: colors.textPrimary, flexShrink: 1, textAlign: 'right' },
  party: { ...type.bodyBold, color: colors.textPrimary },
  partySub: { ...type.small, color: colors.textSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 12 },
  hint: { ...type.small, color: colors.textMuted, marginTop: 8 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  linkText: { ...type.smallBold, color: colors.brand },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusChip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  statusChipText: { ...type.small, color: colors.textSecondary },
  confirmBox: { marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.warningBg },
  confirmText: { ...type.smallBold, color: colors.textPrimary },
  errorText: { ...type.small, color: colors.error, marginTop: 10 },
  successText: { ...type.small, color: colors.success, marginTop: 10 },
})
