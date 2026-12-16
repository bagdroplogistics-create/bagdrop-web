import React, { useCallback, useEffect, useState } from 'react'
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native'
import { router } from 'expo-router'
import { Screen } from '@/components/Screen'
import { Card } from '@/components/Card'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/Button'
import { BackHeader } from '@/components/BackHeader'
import { colors, radius } from '@/theme/colors'
import { type } from '@/theme/typography'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { fetchAdminBookings, fetchLrForBooking, createLrForBooking, AdminBooking, AdminLr } from '@/lib/api'
import { formatCustomerName } from '@/shared/format'
import { shortDate } from '@/shared/lr'

// Phone version of the website's New LR → "Select Booking" mode
// (app/(admin)/admin/lrs/new/page.tsx). Same booking statuses, same
// POST /api/admin/lrs { booking_id } — which fills consignor, consignee,
// route, bags and the branch GC number from the booking, and never makes a
// second LR for a booking that already has one. A manual LR with no booking
// stays on the website, where the full form fits.
const LR_BOOKING_STATUSES = ['confirmed', 'trip_created', 'picked_up', 'in_transit', 'delivered', 'completed']

export default function NewLr() {
  const { adminKey } = useAdminAuth()
  const [search, setSearch] = useState('')
  const [bookings, setBookings] = useState<AdminBooking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selected, setSelected] = useState<AdminBooking | null>(null)
  const [checking, setChecking] = useState(false)
  const [existing, setExisting] = useState<AdminLr | null>(null)
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    if (!adminKey) return
    setLoading(true); setError('')
    try {
      const res = await fetchAdminBookings(adminKey, {
        statuses: LR_BOOKING_STATUSES,
        search: search.trim() || undefined,
        limit: 50,
      })
      setBookings(res.bookings)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load bookings.')
    } finally {
      setLoading(false)
    }
  }, [adminKey, search])

  useEffect(() => { load() }, [load])

  async function pick(b: AdminBooking) {
    if (!adminKey) return
    setSelected(b); setExisting(null); setError(''); setChecking(true)
    try {
      const res = await fetchLrForBooking(adminKey, b.id)
      setExisting(res.lrs?.[0] ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check this booking for an LR.')
    } finally {
      setChecking(false)
    }
  }

  async function create() {
    if (!adminKey || !selected) return
    setCreating(true); setError('')
    try {
      const res = await createLrForBooking(adminKey, selected.id)
      router.replace(`/lrs/${res.lr.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make the LR.')
      setCreating(false)
    }
  }

  return (
    <Screen>
      <BackHeader />
      <Text style={styles.title}>New LR</Text>
      <Text style={styles.sub}>Pick the booking. The LR is filled in from it and gets the next GC number for its branch.</Text>

      {selected ? (
        <Card style={{ marginTop: 16 }}>
          <Text style={styles.trackId}>{selected.tracking_id}</Text>
          <Text style={styles.name}>{formatCustomerName(selected.title, selected.customer_name) || selected.customer_name}</Text>
          <Text style={styles.meta}>{selected.from_city || '—'} to {selected.to_city || '—'} · {selected.total_bags ?? '—'} bags</Text>
          <Text style={styles.meta}>Pickup {shortDate(selected.pickup_date)}</Text>

          {checking ? <ActivityIndicator style={{ marginTop: 12 }} color={colors.brand} />
          : existing ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>This booking already has LR {existing.lr_number}.</Text>
              <Button label="Open LR" onPress={() => router.replace(`/lrs/${existing.id}`)} style={{ marginTop: 10 }} />
            </View>
          ) : !selected.pickup_date ? (
            <View style={[styles.infoBox, { backgroundColor: colors.errorBg }]}>
              <Text style={styles.infoText}>This booking has no pickup date. Add one on the booking first, then make the LR.</Text>
            </View>
          ) : (
            <Button label="Make LR" onPress={create} loading={creating} style={{ marginTop: 14 }} />
          )}
          <Pressable onPress={() => { setSelected(null); setExisting(null) }} style={{ marginTop: 12, alignSelf: 'center' }}>
            <Text style={styles.link}>Pick another booking</Text>
          </Pressable>
        </Card>
      ) : null}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {!selected ? (
        <>
          <View style={{ marginTop: 16 }}>
            <TextField
              placeholder="Search name, phone or tracking ID"
              value={search}
              onChangeText={setSearch}
              onSubmitEditing={load}
              returnKeyType="search"
            />
          </View>
          {loading ? <ActivityIndicator color={colors.brand} />
          : bookings.length === 0 ? <Card><Text style={styles.empty}>No confirmed bookings found.</Text></Card>
          : bookings.map(b => (
            <Pressable key={b.id} onPress={() => pick(b)}>
              <Card style={{ marginBottom: 10 }}>
                <Text style={styles.trackId}>{b.tracking_id}</Text>
                <Text style={styles.name} numberOfLines={1}>{formatCustomerName(b.title, b.customer_name) || b.customer_name}</Text>
                <Text style={styles.meta} numberOfLines={1}>{b.from_city || '—'} to {b.to_city || '—'} · {b.total_bags ?? '—'} bags · Pickup {shortDate(b.pickup_date)}</Text>
              </Card>
            </Pressable>
          ))}
        </>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  title: { ...type.displaySm, color: colors.textPrimary },
  sub: { ...type.small, color: colors.textMuted, marginTop: 4 },
  trackId: { ...type.smallBold, color: colors.brand, marginBottom: 2 },
  name: { ...type.bodyBold, color: colors.textPrimary },
  meta: { ...type.small, color: colors.textMuted, marginTop: 2 },
  infoBox: { marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.warningBg },
  infoText: { ...type.smallBold, color: colors.textPrimary },
  link: { ...type.smallBold, color: colors.brand },
  empty: { ...type.body, color: colors.textMuted, textAlign: 'center' },
  errorText: { ...type.small, color: colors.error, marginTop: 10 },
})
