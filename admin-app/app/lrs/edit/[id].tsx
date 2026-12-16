import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native'
import { useLocalSearchParams, router } from 'expo-router'
import { Screen } from '@/components/Screen'
import { Card } from '@/components/Card'
import { TextField } from '@/components/TextField'
import { SelectField } from '@/components/SelectField'
import { DateField } from '@/components/DateField'
import { Button } from '@/components/Button'
import { BackHeader } from '@/components/BackHeader'
import { colors } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { fetchLr, updateLr, AdminLr } from '@/lib/api'
import { rupeesDecimal } from '@/shared/quotes'

// Phone version of the website LR page's Edit / Edit Charges (app/(admin)/
// admin/lrs/[id]/page.tsx). Same fields, same option lists, and it saves
// through the same PATCH /api/admin/lrs/[id], which recalculates GST and the
// total when a charge changes. Only the fields that were changed are sent.
// Changing the LR number stays on the website (admin only).

type Kind = 'text' | 'multiline' | 'number' | 'phone' | 'upper' | 'date' | 'select'
interface F { key: string; label: string; kind?: Kind; options?: readonly string[]; placeholder?: string }

// Kept the same as lib/lr-constants.ts on the website.
const MODE_OPTIONS = ['Air', 'Road', 'Rail', 'Other'] as const
const PAYMENT_TERMS_OPTIONS = ['To Pay', 'Paid', 'To Be Billed'] as const
const GST_PAYABLE_BY_OPTIONS = ['Consignor', 'Consignee', 'Transporter'] as const
const LR_TYPE_OPTIONS = ['At Branch', 'TBB (MANUAL)', 'Door Delivery'] as const
const CHARGE_FIELDS: F[] = [
  { key: 'freight', label: 'Freight' },
  { key: 'surcharge', label: 'Surcharge' },
  { key: 'local_cartage', label: 'Local Cartage' },
  { key: 'last_mile_frt', label: 'Last Mile Frt' },
  { key: 'fov', label: 'FOV' },
  { key: 'loading_chg', label: 'Loading Chg' },
  { key: 'unloading_chg', label: 'Unloading Chg' },
  { key: 'handling_chg', label: 'Handling Chg' },
  { key: 'gc_charge', label: 'GC Charge' },
  { key: 'other_charge', label: 'Other Charge' },
  { key: 'eway_bill_chg', label: 'Eway Bill Chg' },
  { key: 'aoc', label: 'AOC' },
]
const CHARGE_KEYS = new Set(CHARGE_FIELDS.map(f => f.key))

const SECTIONS: { title: string; fields: F[] }[] = [
  { title: 'Route and vehicle', fields: [
    { key: 'lr_date', label: 'LR date', kind: 'date' },
    { key: 'from_city', label: 'From' },
    { key: 'to_city', label: 'To' },
    { key: 'booking_office', label: 'Booking office' },
    { key: 'mode', label: 'Mode', kind: 'select', options: MODE_OPTIONS },
    { key: 'vehicle_number', label: 'Vehicle number', kind: 'upper', placeholder: 'e.g. MH01AB1234' },
    { key: 'vehicle_type', label: 'Vehicle type' },
    { key: 'driver_name', label: 'Driver name' },
    { key: 'driver_mobile', label: 'Driver mobile', kind: 'phone' },
  ] },
  { title: 'Bags', fields: [
    { key: 'total_bags', label: 'Total bags (also the number of bag labels)', kind: 'number' },
    { key: 'content_description', label: 'Content' },
    { key: 'actual_weight', label: 'Actual weight (kg)', kind: 'number' },
    { key: 'chargeable_weight', label: 'Chargeable weight (kg)', kind: 'number' },
    { key: 'size_l', label: 'Size L (cm)', kind: 'number' },
    { key: 'size_w', label: 'Size W (cm)', kind: 'number' },
    { key: 'size_h', label: 'Size H (cm)', kind: 'number' },
    { key: 'private_mark', label: 'Private mark' },
    { key: 'ti_tag', label: 'Ti-Tag', kind: 'upper' },
  ] },
  { title: 'Consignor (sender)', fields: [
    { key: 'consignor_name', label: 'Name' },
    { key: 'consignor_mobile', label: 'Mobile', kind: 'phone' },
    { key: 'consignor_email', label: 'Email' },
    { key: 'consignor_address', label: 'Address', kind: 'multiline' },
    { key: 'consignor_gstin', label: 'GSTIN', kind: 'upper' },
  ] },
  { title: 'Consignee (receiver)', fields: [
    { key: 'consignee_name', label: 'Name' },
    { key: 'consignee_mobile', label: 'Mobile', kind: 'phone' },
    { key: 'consignee_address', label: 'Address', kind: 'multiline' },
    { key: 'consignee_gstin', label: 'GSTIN', kind: 'upper' },
  ] },
  { title: 'Delivery and billing', fields: [
    { key: 'delivery_address', label: 'Delivery address (printed on the bag labels)', kind: 'multiline' },
    { key: 'billed_to_name', label: 'Billed to' },
    { key: 'billed_to_gstin', label: 'Billed to GSTIN', kind: 'upper' },
    { key: 'invoice_number', label: 'Invoice number' },
    { key: 'invoice_value', label: 'Invoice value (Rs)', kind: 'number' },
    { key: 'eway_bill_number', label: 'E-way bill number' },
  ] },
  { title: 'Charges (GST and total recalculate when you save)', fields: CHARGE_FIELDS.map(f => ({ ...f, kind: 'number' as Kind })) },
  { title: 'Terms and remarks', fields: [
    { key: 'gst_payable_by', label: 'GST payable by', kind: 'select', options: GST_PAYABLE_BY_OPTIONS },
    { key: 'payment_terms', label: 'Payment terms', kind: 'select', options: PAYMENT_TERMS_OPTIONS },
    { key: 'lr_type', label: 'LR type', kind: 'select', options: LR_TYPE_OPTIONS },
    { key: 'delivery_at', label: 'Delivery at' },
    { key: 'remarks', label: 'Remarks', kind: 'multiline' },
    { key: 'prepared_by', label: 'Prepared by' },
  ] },
]
const ALL_FIELDS = SECTIONS.flatMap(s => s.fields)

const toForm = (lr: AdminLr) => {
  const f: Record<string, string> = {}
  for (const fld of ALL_FIELDS) {
    const v = lr[fld.key]
    f[fld.key] = v == null ? '' : String(v)
  }
  f.lr_date = f.lr_date.slice(0, 10)
  f.insurance_by_customer = lr.insurance_by_customer ? 'yes' : 'no'
  return f
}

function clean(fld: F, raw: string): { value: unknown; error?: string } {
  const t = raw.trim()
  if (fld.kind === 'number') {
    if (!t) return { value: CHARGE_KEYS.has(fld.key) ? 0 : null }
    const n = Number(t.replace(/,/g, ''))
    if (!isFinite(n) || n < 0) return { value: null, error: `${fld.label}: enter a number` }
    if (fld.key === 'total_bags' && (!Number.isInteger(n) || n < 1)) return { value: null, error: 'Total bags must be a whole number, 1 or more' }
    return { value: n }
  }
  if (fld.kind === 'upper') {
    const up = t.toUpperCase()
    const u = fld.key === 'ti_tag' || fld.key === 'vehicle_number' ? up.replace(/\s+/g, '') : up
    if (fld.key === 'ti_tag' && u && !/^[A-Z0-9]+$/.test(u)) return { value: null, error: 'Ti-Tag must be letters and numbers only' }
    return { value: u || null }
  }
  return { value: t || null }
}

export default function LrEdit() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { adminKey } = useAdminAuth()
  const [lr, setLr] = useState<AdminLr | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  const load = useCallback(async () => {
    if (!adminKey || !id) return
    try {
      const res = await fetchLr(adminKey, id)
      setLr(res.lr)
      setForm(toForm(res.lr))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this LR.')
    } finally {
      setLoading(false)
    }
  }, [adminKey, id])

  useEffect(() => { load() }, [load])

  const original = useMemo(() => (lr ? toForm(lr) : {}), [lr])
  const changedKeys = useMemo(
    () => Object.keys(form).filter(k => (form[k] ?? '').trim() !== (original[k] ?? '').trim()),
    [form, original],
  )

  const set = (k: string) => (v: string) => { setForm(f => ({ ...f, [k]: v })); setSaved('') }

  async function save() {
    if (!adminKey || !lr || changedKeys.length === 0) return
    setError(''); setSaved('')
    const payload: Record<string, unknown> = {}
    for (const k of changedKeys) {
      if (k === 'insurance_by_customer') { payload[k] = form[k] === 'yes'; continue }
      const fld = ALL_FIELDS.find(f => f.key === k)
      if (!fld) continue
      const r = clean(fld, form[k] ?? '')
      if (r.error) { setError(r.error); return }
      payload[k] = r.value
    }
    setSaving(true)
    try {
      const res = await updateLr(adminKey, lr.id, payload)
      const next = { ...lr, ...res.lr }
      setLr(next)
      setForm(toForm(next))
      setSaved(`Saved ${changedKeys.length} change${changedKeys.length === 1 ? '' : 's'}. Preview the LR or bag labels to check them.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Screen><BackHeader /><ActivityIndicator color={colors.brand} /></Screen>
  if (!lr) return <Screen><BackHeader /><Text style={styles.errorText}>{error || 'LR not found.'}</Text></Screen>

  const renderField = (fld: F) => {
    const value = form[fld.key] ?? ''
    if (fld.kind === 'select') {
      const opts = (fld.options ?? []).map(o => ({ value: o, label: o }))
      // Keep an older value that isn't in today's list, so saving doesn't lose it.
      if (value && !fld.options?.includes(value)) opts.unshift({ value, label: value })
      return <SelectField key={fld.key} label={fld.label} value={value || null} options={opts} onChange={set(fld.key)} />
    }
    if (fld.kind === 'date') return <DateField key={fld.key} label={fld.label} value={value} onChange={set(fld.key)} />
    return (
      <TextField
        key={fld.key}
        label={fld.label}
        value={value}
        onChangeText={set(fld.key)}
        placeholder={fld.placeholder}
        keyboardType={fld.kind === 'number' ? 'decimal-pad' : fld.kind === 'phone' ? 'phone-pad' : fld.key.endsWith('email') ? 'email-address' : 'default'}
        autoCapitalize={fld.kind === 'upper' ? 'characters' : fld.key.endsWith('email') ? 'none' : 'sentences'}
        multiline={fld.kind === 'multiline'}
        style={fld.kind === 'multiline' ? { minHeight: 70, textAlignVertical: 'top' } : undefined}
      />
    )
  }

  const saveBar = (
    <View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {saved ? <Text style={styles.successText}>{saved}</Text> : null}
      <View style={styles.actions}>
        <Button
          label={changedKeys.length ? `Save ${changedKeys.length} change${changedKeys.length === 1 ? '' : 's'}` : 'No changes yet'}
          onPress={save}
          loading={saving}
          disabled={changedKeys.length === 0}
          style={{ flex: 1 }}
        />
      </View>
      <View style={styles.actions}>
        <Button label="Preview LR" variant="outline" onPress={() => router.push(`/lrs/preview/${lr.id}?kind=lr`)} disabled={saving} style={{ flex: 1 }} />
        <Button label="Preview labels" variant="outline" onPress={() => router.push(`/lrs/preview/${lr.id}?kind=labels`)} disabled={saving} style={{ flex: 1 }} />
      </View>
      {changedKeys.length > 0 ? <Text style={styles.hint}>Save first, then preview, to see your changes.</Text> : null}
    </View>
  )

  return (
    <Screen>
      <BackHeader />
      <Text style={styles.caption}>EDIT LR</Text>
      <Text style={styles.title}>{lr.lr_number}</Text>
      {saveBar}

      {SECTIONS.map(sec => (
        <Card key={sec.title} style={styles.card}>
          <Text style={styles.sectionTitle}>{sec.title}</Text>
          {sec.fields.map(renderField)}
          {sec.title === 'Delivery and billing' ? (
            <SelectField
              label="Insurance by customer"
              value={form.insurance_by_customer ?? 'no'}
              options={[{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }]}
              onChange={set('insurance_by_customer')}
            />
          ) : null}
          {sec.title.startsWith('Charges') ? (
            <Text style={styles.hint}>Saved total now: {rupeesDecimal(Number(lr.total_amount ?? 0))} (sub total {rupeesDecimal(Number(lr.sub_total ?? 0))} plus GST)</Text>
          ) : null}
        </Card>
      ))}

      <View style={{ marginTop: 4, marginBottom: 32 }}>{saveBar}</View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: colors.textMuted },
  title: { ...type.displaySm, color: colors.textPrimary },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  card: { marginTop: 12 },
  sectionTitle: { ...type.smallBold, color: colors.textSecondary, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },
  hint: { ...type.small, color: colors.textMuted, marginTop: 8 },
  errorText: { ...type.small, color: colors.error, marginTop: 10 },
  successText: { ...type.small, color: colors.success, marginTop: 10 },
})
