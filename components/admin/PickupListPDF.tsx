import React from 'react'
import { Document, Page, Text, View, StyleSheet, Image } from '@react-pdf/renderer'
import { LOGO_FULL_WHITE_DATA_URI } from '@/lib/quote-pdf-images'
import type { PickupItem } from '@/lib/pickups'

// Daily pickup list as a printable / shareable A4 (landscape) PDF, made for
// the phone admin app's Pickups tab (GET /api/admin/pickups/pdf). Built-in
// Helvetica only, so it renders on the server with no font downloads. The
// Bagdrop logo is the same white full logo the LR uses, only scaled.

const ORANGE = '#FF6300'

const s = StyleSheet.create({
  page: { paddingBottom: 30, fontFamily: 'Helvetica', fontSize: 9, color: '#0B1426' },
  band: { backgroundColor: ORANGE, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 10 },
  logo: { width: 30, height: 43.6 },
  bandText: { marginLeft: 14, flexGrow: 1 },
  title: { color: '#fff', fontSize: 18, fontFamily: 'Helvetica-Bold' },
  sub: { color: '#fff', fontSize: 10, marginTop: 2 },
  totals: { color: '#fff', fontSize: 10, fontFamily: 'Helvetica-Bold', textAlign: 'right' },
  body: { paddingHorizontal: 24, paddingTop: 12 },
  head: { flexDirection: 'row', backgroundColor: '#0B1426', color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 8.5, paddingVertical: 5 },
  row: { flexDirection: 'row', borderBottomWidth: 0.6, borderBottomColor: '#D4D4D4', paddingVertical: 6 },
  rowAlt: { backgroundColor: '#FAFAF8' },
  cell: { paddingHorizontal: 4 },
  cNo: { width: '3%' },
  cTime: { width: '8%' },
  cCust: { width: '17%' },
  cFrom: { width: '24%' },
  cTo: { width: '20%' },
  cBags: { width: '5%', textAlign: 'center' },
  cExec: { width: '12%' },
  cCheck: { width: '11%' },
  bold: { fontFamily: 'Helvetica-Bold' },
  small: { fontSize: 8, color: '#545454', marginTop: 1.5 },
  warn: { fontSize: 8, color: '#DC2626', fontFamily: 'Helvetica-Bold', marginTop: 1.5 },
  ok: { fontSize: 8, color: '#059669', marginTop: 1.5 },
  empty: { marginTop: 30, textAlign: 'center', fontSize: 12, color: '#545454' },
  footer: { position: 'absolute', bottom: 12, left: 24, right: 24, flexDirection: 'row', justifyContent: 'space-between', fontSize: 8, color: '#747474' },
})

function longDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export interface PickupListPDFProps {
  date: string
  pickups: PickupItem[]
  generatedAt: string
}

export default function PickupListPDF({ date, pickups, generatedAt }: PickupListPDFProps) {
  const bags = pickups.reduce((n, p) => n + (p.bags ?? 0), 0)
  const done = pickups.filter(p => p.picked_up).length
  return (
    <Document title={`Bagdrop Pickup List ${date}`} author="Bagdrop Logistics Solutions Pvt. Ltd.">
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={s.band} fixed>
          <Image style={s.logo} src={LOGO_FULL_WHITE_DATA_URI} />
          <View style={s.bandText}>
            <Text style={s.title}>Pickup List</Text>
            <Text style={s.sub}>{longDate(date)}</Text>
          </View>
          <View>
            <Text style={s.totals}>{pickups.length} pickup{pickups.length === 1 ? '' : 's'} · {bags} bag{bags === 1 ? '' : 's'}</Text>
            <Text style={[s.sub, { textAlign: 'right' }]}>{done} picked up</Text>
          </View>
        </View>

        <View style={s.body}>
          {pickups.length === 0 ? (
            <Text style={s.empty}>No confirmed pickups on this day.</Text>
          ) : (
            <>
              <View style={s.head} fixed>
                <Text style={[s.cell, s.cNo]}>#</Text>
                <Text style={[s.cell, s.cTime]}>Time</Text>
                <Text style={[s.cell, s.cCust]}>Customer</Text>
                <Text style={[s.cell, s.cFrom]}>Pickup address</Text>
                <Text style={[s.cell, s.cTo]}>To</Text>
                <Text style={[s.cell, s.cBags]}>Bags</Text>
                <Text style={[s.cell, s.cExec]}>Executive</Text>
                <Text style={[s.cell, s.cCheck]}>Checks</Text>
              </View>
              {pickups.map((p, i) => (
                <View key={p.id} style={[s.row, i % 2 === 1 ? s.rowAlt : {}]} wrap={false}>
                  <Text style={[s.cell, s.cNo]}>{i + 1}</Text>
                  <View style={[s.cell, s.cTime]}>
                    <Text style={s.bold}>{p.pickup_time || 'No time'}</Text>
                  </View>
                  <View style={[s.cell, s.cCust]}>
                    <Text style={s.bold}>{p.name}</Text>
                    {p.phone ? <Text style={s.small}>{p.phone}</Text> : null}
                    {p.tracking_id ? <Text style={s.small}>{p.tracking_id}</Text> : null}
                  </View>
                  <View style={[s.cell, s.cFrom]}>
                    <Text>{p.pickup_address || p.from_city || '—'}</Text>
                    {p.instructions ? <Text style={s.small}>Note: {p.instructions}</Text> : null}
                  </View>
                  <View style={[s.cell, s.cTo]}>
                    <Text>{p.to_city || '—'}</Text>
                    {p.drop_address ? <Text style={s.small}>{p.drop_address}</Text> : null}
                    {p.flight ? <Text style={s.small}>Flight {p.flight}</Text> : null}
                  </View>
                  <Text style={[s.cell, s.cBags, s.bold]}>{p.bags ?? '—'}</Text>
                  <View style={[s.cell, s.cExec]}>
                    <Text>{p.executive_name || 'Not assigned'}</Text>
                    {p.executive_phone ? <Text style={s.small}>{p.executive_phone}</Text> : null}
                  </View>
                  <View style={[s.cell, s.cCheck]}>
                    <Text style={p.picked_up ? s.ok : s.small}>{p.picked_up ? 'Picked up' : 'Not picked up'}</Text>
                    <Text style={p.bond === 'signed' ? s.ok : s.warn}>{p.bond === 'signed' ? 'Bond signed' : 'Bond not signed'}</Text>
                    {!p.paid ? <Text style={s.warn}>Payment pending</Text> : null}
                  </View>
                </View>
              ))}
            </>
          )}
        </View>

        <View style={s.footer} fixed>
          <Text>Bagdrop Logistics Solutions Pvt. Ltd. · Confirmed bookings from the admin · {generatedAt}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
