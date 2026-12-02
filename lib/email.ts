// BAGDROP — lib/email.ts
// Transactional email via Resend REST API.

import { formatCustomerName } from './constants'

const RESEND_API   = 'https://api.resend.com/emails'
const FROM         = 'Bagdrop <info@bagdrop.co>'
const BRAND        = '#FF6300'

// Both admins receive every inquiry notification. Exported (2026-09-14) so
// every inquiry-creation route uses this ONE list instead of each keeping
// its own local admin-recipient constant — that's exactly how the Contact
// Form route (app/api/contact/route.ts) ended up only ever emailing
// info@bagdrop.co: it had its own separate `const ADMIN = 'info@bagdrop.co'`
// that never got updated when aditya@bagdrop.co was added here for the
// Website Booking Form. A single shared source of truth means adding or
// changing an admin recipient here now fixes every inquiry source at once.
export const ADMIN_EMAILS = ['info@bagdrop.co', 'aditya@bagdrop.co']

export interface EmailAttachment {
  filename: string
  content:  string // base64-encoded file content — Resend's expected format
}

// ── Core send function ────────────────────────────────────────────────
// Exported (in addition to the templated senders below) so other internal-
// only notifiers — e.g. lib/sales-followup-reminders.ts's ops email
// reminders — can send a plain subject/html email without duplicating the
// Resend fetch call. Behavior is unchanged for every existing caller in
// this file, all of which still call it the same way.
export async function sendEmail(
  to:      string | string[],
  subject: string,
  html:    string,
  context: string = '',
  attachments?: EmailAttachment[],
): Promise<{ success: boolean; id?: string; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    const msg = '[Email] RESEND_API_KEY not set — skipping: ' + subject
    console.warn(msg)
    return { success: false, error: 'RESEND_API_KEY not configured' }
  }

  const recipients = Array.isArray(to) ? to : [to]

  try {
    const res = await fetch(RESEND_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        from: FROM, to: recipients, subject, html,
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
      }),
    })

    const data = await res.json().catch(() => ({})) as Record<string, unknown>

    if (!res.ok) {
      console.error(
        `[Email] FAILED ${context ? '(' + context + ') ' : ''}"${subject}"`,
        '| status:', res.status,
        '| error:', JSON.stringify(data),
      )
      return { success: false, error: JSON.stringify(data) }
    }

    console.log(
      `[Email] SENT ${context ? '(' + context + ') ' : ''}"${subject}"`,
      '| to:', recipients.join(', '),
      '| id:', data.id,
    )
    return { success: true, id: data.id as string }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[Email] EXCEPTION ${context ? '(' + context + ') ' : ''}"${subject}"`, msg)
    return { success: false, error: msg }
  }
}

// ── HTML helpers ──────────────────────────────────────────────────────
function baseTemplate(body: string) {
  return '<!DOCTYPE html>' +
    '<html lang="en"><head>' +
    '<meta charset="UTF-8"/>' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"/>' +
    '<title>Bagdrop</title>' +
    '</head>' +
    '<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 0;">' +
    '<tr><td align="center">' +
    '<table width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;">' +
    '<tr><td style="background:' + BRAND + ';border-radius:12px 12px 0 0;padding:24px 32px;">' +
    '<span style="font-size:22px;font-weight:900;color:#fff;letter-spacing:-0.5px;">BAGDROP</span>' +
    '<span style="font-size:9px;font-weight:600;color:rgba(255,255,255,0.7);letter-spacing:2px;margin-left:8px;vertical-align:middle;">BAG. BOX. DELIVERED.</span>' +
    '</td></tr>' +
    '<tr><td style="background:#fff;padding:32px;border-radius:0 0 12px 12px;">' +
    body +
    '</td></tr>' +
    '<tr><td style="padding:18px 32px;text-align:center;">' +
    '<p style="margin:0;font-size:11px;color:#aaa;">Bagdrop &middot; Premium Baggage Infrastructure &middot; India<br/>' +
    '<a href="https://www.bagdrop.co" style="color:' + BRAND + ';text-decoration:none;">www.bagdrop.co</a>' +
    ' &middot; ' +
    '<a href="mailto:info@bagdrop.co" style="color:' + BRAND + ';text-decoration:none;">info@bagdrop.co</a>' +
    '</p></td></tr>' +
    '</table></td></tr></table>' +
    '</body></html>'
}

function row(label: string, value: string | null | undefined) {
  if (!value) return ''
  return (
    '<tr style="border-bottom:1px solid #f3f3f3;">' +
    '<td style="padding:8px 12px 8px 0;font-size:12px;color:#888;white-space:nowrap;vertical-align:top;width:160px;">' +
    label + '</td>' +
    '<td style="padding:8px 0;font-size:13px;color:#111;font-weight:500;">' +
    value + '</td>' +
    '</tr>'
  )
}

function badge(text: string, color = BRAND) {
  return (
    '<span style="display:inline-block;background:' + color + ';color:#fff;' +
    'font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;' +
    'padding:3px 8px;border-radius:4px;">' + text + '</span>'
  )
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return null
  try {
    return new Date(iso.includes('T') ? iso : iso + 'T00:00:00')
      .toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
  } catch { return iso }
}

function formatDateTime(iso: string) {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    }) + ' IST'
  } catch { return iso }
}

export const SOURCE_LABELS: Record<string, string> = {
  website:      'Website Booking Form',
  'mobile-app': 'Mobile App',
  admin:        'Admin — Manual Entry',
  whatsapp:     'WhatsApp',
  instagram:    'Instagram',
  facebook:     'Facebook',
  phone:        'Phone Call',
  'walk-in':    'Walk-in Customer',
  b2b:          'B2B Partner',
  b2c:        'B2C Direct',
  referral:   'Referral',
  'contact-form': 'Contact Form',
  email:      'Email Inquiry',
}

// ── Inquiry Notification (to both admins) ─────────────────────────────

export interface InquiryEmailData {
  inquiryNumber:    string          // lead_number or tracking_id
  source:           string          // website / admin / whatsapp / etc.
  customerTitle?:   string | null
  customerName:     string
  customerPhone:    string
  customerEmail?:   string | null
  serviceType?:     string | null
  fromCity?:        string | null
  toCity?:          string | null
  pickupAddress?:   string | null
  deliveryAddress?: string | null
  bagsCount?:       number | null
  travelDate?:      string | null
  pickupDate?:      string | null
  deliveryDate?:    string | null
  flightNumber?:    string | null
  pnr?:             string | null
  notes?:           string | null
  submittedAt:      string          // ISO timestamp
}

export async function sendInquiryNotification(data: InquiryEmailData) {
  const sourceLabel = SOURCE_LABELS[data.source?.toLowerCase() ?? ''] ?? data.source ?? 'Unknown'
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName

  const serviceMap: Record<string, string> = {
    'airport-to-doorstep':  'Airport → Doorstep',
    'airport-to-door':      'Airport → Doorstep',
    'doorstep-to-airport':  'Doorstep → Airport',
    'door-to-airport':      'Doorstep → Airport',
    'doorstep-to-doorstep': 'Doorstep → Doorstep',
    'airport-to-airport':   'Airport → Airport',
  }
  const serviceLabel = data.serviceType
    ? (serviceMap[data.serviceType] ?? data.serviceType)
    : null

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">🔔 New Inquiry Received</h2>' +
    '<p style="margin:0 0 24px;font-size:13px;color:#777;">' +
    formatDateTime(data.submittedAt) +
    ' &nbsp;|&nbsp; ' +
    badge(sourceLabel) +
    '</p>' +

    // Inquiry number highlight
    '<div style="background:#fff7f0;border-left:4px solid ' + BRAND + ';border-radius:6px;padding:14px 18px;margin-bottom:24px;">' +
    '<p style="margin:0;font-size:11px;color:#999;letter-spacing:1px;text-transform:uppercase;">Inquiry Number</p>' +
    '<p style="margin:4px 0 0;font-size:26px;font-weight:900;color:' + BRAND + ';letter-spacing:2px;">' + data.inquiryNumber + '</p>' +
    '</div>' +

    // Details table
    '<h3 style="margin:0 0 10px;font-size:12px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:0.5px;">Inquiry Details</h3>' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">' +
    row('Customer Name',    displayName) +
    row('Contact Number',   data.customerPhone) +
    row('Email Address',    data.customerEmail || '—') +
    row('Source',           sourceLabel) +
    row('Service Type',     serviceLabel) +
    row('From',             data.fromCity) +
    row('To',               data.toCity) +
    row('Pickup Address',   data.pickupAddress) +
    row('Delivery Address', data.deliveryAddress) +
    row('No. of Bags',      data.bagsCount ? String(data.bagsCount) : null) +
    row('Travel Date',      formatDate(data.travelDate)) +
    row('Pickup Date',      formatDate(data.pickupDate)) +
    row('Delivery Date',    formatDate(data.deliveryDate)) +
    row('Flight Number',    data.flightNumber) +
    row('PNR',              data.pnr) +
    row('Notes',            data.notes) +
    row('Submitted At',     formatDateTime(data.submittedAt)) +
    '</table>' +

    // CTA
    '<div style="text-align:center;margin-bottom:8px;">' +
    '<a href="https://www.bagdrop.co/admin/leads" style="display:inline-block;background:' + BRAND + ';color:#fff;' +
    'font-size:13px;font-weight:700;padding:12px 28px;border-radius:8px;text-decoration:none;">View in Admin Panel</a>' +
    '</div>'

  const subject =
    'New Inquiry ' + data.inquiryNumber +
    ' — ' + displayName +
    (data.fromCity && data.toCity ? ' — ' + data.fromCity + ' → ' + data.toCity : '') +
    ' [' + sourceLabel + ']'

  // Send one independent email per admin — Resend can silently drop array recipients
  await Promise.allSettled(
    ADMIN_EMAILS.map(addr => sendEmail(addr, subject, baseTemplate(body), data.inquiryNumber))
  )
}

// ── Customer Confirmation ─────────────────────────────────────────────

export interface BookingEmailData {
  customerTitle?: string | null
  customerName:  string
  customerEmail: string
  customerPhone: string
  trackingId:    string
  serviceLabel:  string
  fromCity:      string
  toCity:        string
  date:          string
  timeSlot:      string
  totalBags:     number
  orderId:       string
}

export async function sendCustomerConfirmation(data: BookingEmailData) {
  const dateFormatted = formatDate(data.date) ?? data.date
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName

  const steps = [
    'Request Review — our team will review your baggage delivery request and the details you submitted.',
    'Availability & Quote — we will check the requested service and route and provide the applicable quotation.',
    'Customer Approval — you can review the quotation and let us know if you would like to proceed.',
    'Booking Confirmation — your booking is only confirmed once you approve the quotation and complete the required confirmation/payment process.',
  ]

  const stepsHtml = steps.map((step, i) =>
    '<tr>' +
    '<td style="width:30px;padding:6px 10px 6px 0;vertical-align:top;">' +
    '<span style="display:inline-block;width:22px;height:22px;border-radius:50%;background:' + BRAND + ';color:#fff;font-size:11px;font-weight:700;text-align:center;line-height:22px;">' + (i + 1) + '</span>' +
    '</td>' +
    '<td style="font-size:13px;color:#444;padding:6px 0;">' + step + '</td>' +
    '</tr>'
  ).join('')

  const body =
    '<h1 style="margin:0 0 4px;font-size:22px;font-weight:800;color:#111;">Booking Request Received</h1>' +
    '<p style="margin:0 0 12px;font-size:15px;color:#555;">Hi ' + displayName + ', we have received your booking request. Our team will review the details and contact you regarding availability, quotation, and next steps.</p>' +
    '<p style="margin:0 0 28px;font-size:13px;font-weight:600;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 14px;">Please note: submission of this form does not confirm your booking. Your booking will only be confirmed after you approve the quotation and complete the required confirmation/payment process.</p>' +

    '<div style="background:#fff7f0;border:2px solid ' + BRAND + ';border-radius:10px;padding:16px 20px;margin-bottom:28px;text-align:center;">' +
    '<p style="margin:0;font-size:12px;color:#888;letter-spacing:1px;text-transform:uppercase;">Request ID</p>' +
    '<p style="margin:4px 0 0;font-size:28px;font-weight:900;color:' + BRAND + ';letter-spacing:2px;">' + data.trackingId + '</p>' +
    '<p style="margin:6px 0 0;font-size:12px;color:#888;">Please quote this ID when contacting us on WhatsApp or email.</p>' +
    '</div>' +

    '<h3 style="margin:0 0 12px;font-size:13px;font-weight:700;color:#111;text-transform:uppercase;letter-spacing:0.5px;">Request Summary</h3>' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;">' +
    row('Service', data.serviceLabel) +
    row('Route', data.fromCity + ' → ' + data.toCity) +
    row('Date', dateFormatted) +
    row('Time slot', data.timeSlot || 'To be confirmed') +
    row('Total bags', String(data.totalBags)) +
    (data.customerPhone ? row('Contact', data.customerPhone) : '') +
    '</table>' +

    '<h3 style="margin:0 0 14px;font-size:13px;font-weight:700;color:#111;text-transform:uppercase;letter-spacing:0.5px;">What Happens Next</h3>' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px;">' +
    stepsHtml +
    '</table>' +

    '<div style="text-align:center;margin-bottom:20px;">' +
    '<a href="https://wa.me/916357115711?text=Hi! My Bagdrop request ID is ' + data.trackingId + '. I\'d like to follow up on my booking request." style="display:inline-block;background:' + BRAND + ';color:#fff;font-size:14px;font-weight:700;padding:14px 32px;border-radius:8px;text-decoration:none;">WhatsApp Us</a>' +
    '</div>' +

    '<p style="margin:20px 0 0;font-size:12px;color:#aaa;text-align:center;">Questions? WhatsApp us or email <a href="mailto:info@bagdrop.co" style="color:' + BRAND + ';">info@bagdrop.co</a></p>'

  if (!data.customerEmail) return
  await sendEmail(data.customerEmail, 'Booking Request Received | Bagdrop', baseTemplate(body), data.trackingId)
}

// ── Inquiry Acknowledgment (to customer) ───────────────────────────────
// Sent automatically the moment ANY inquiry is saved, regardless of source
// (website contact form, booking forms, mobile app, admin/partner/API lead
// creation). See lib/lead-acknowledgment.ts for the orchestration —
// idempotency, WhatsApp, and communication_log — that calls this.

export interface InquiryAcknowledgmentEmailData {
  customerTitle?: string | null
  customerName:  string
  customerEmail: string
}

export async function sendInquiryAcknowledgmentEmail(data: InquiryAcknowledgmentEmailData) {
  if (!data.customerEmail) return { success: false, error: 'No customer email' }
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">Thank You for Your Inquiry</h2>' +
    '<p style="margin:20px 0 0;font-size:14px;color:#333;line-height:1.6;">Dear ' + displayName + ',</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">Thank you for contacting Bagdrop.</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">' +
    'We have successfully received your inquiry. Our team will review the details and get in touch with you shortly ' +
    'to discuss your requirements and provide a customized quotation based on the information you have shared.' +
    '</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">' +
    'If you have any additional information or questions, feel free to reply to this message.' +
    '</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">Thank you for choosing Bagdrop. We look forward to assisting you.</p>' +
    '<p style="margin:24px 0 0;font-size:14px;color:#333;line-height:1.6;">Regards,<br/>Bagdrop Team</p>' +

    '<div style="text-align:center;margin:28px 0 4px;">' +
    '<a href="https://wa.me/916357115711" style="display:inline-block;background:#25D366;color:#fff;font-size:13px;font-weight:700;padding:12px 28px;border-radius:8px;text-decoration:none;">WhatsApp Us</a>' +
    '</div>'

  return sendEmail(data.customerEmail, 'Thank You for Your Inquiry', baseTemplate(body), 'ack:' + data.customerName)
}

// ── Quote Email (to customer) ─────────────────────────────────────────

export interface QuoteEmailData {
  customerTitle?:  string | null
  customerName:    string
  customerEmail:   string
  quoteNumber:     string
  fromCity:        string
  toCity:          string
  bagsCount:       number
  pickupDate?:     string | null
  deliveryDate?:   string | null
  lineItems:       { name: string; quantity: number; rate: number; amount: number }[]
  subtotal:        number
  discountAmt?:    number | null
  discountPct?:    number | null
  tax:             number
  total:           number
  notes?:          string | null
  terms?:          string | null
  salesperson?:    string | null
}

export async function sendQuoteEmail(data: QuoteEmailData) {
  if (!data.customerEmail) return { success: false, error: 'No customer email' }
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName

  const fmt = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')

  // Line items rows
  const itemRows = data.lineItems.map(item =>
    '<tr style="border-bottom:1px solid #f3f3f3;">' +
    '<td style="padding:10px 12px 10px 0;font-size:13px;color:#222;vertical-align:top;">' +
      '<strong>' + item.name + '</strong>' +
    '</td>' +
    '<td style="padding:10px 8px;font-size:13px;color:#555;text-align:center;white-space:nowrap;">' + item.quantity + '</td>' +
    '<td style="padding:10px 8px;font-size:13px;color:#555;text-align:right;white-space:nowrap;">' + fmt(item.rate) + '</td>' +
    '<td style="padding:10px 0 10px 8px;font-size:13px;font-weight:600;color:#111;text-align:right;white-space:nowrap;">' + fmt(item.amount) + '</td>' +
    '</tr>'
  ).join('')

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">Your Quote from Bagdrop</h2>' +
    '<p style="margin:0 0 24px;font-size:14px;color:#555;">Hi ' + displayName + ', please find your estimate below. Contact us to confirm your booking.</p>' +

    // Quote number highlight
    '<div style="background:#fff7f0;border-left:4px solid ' + BRAND + ';border-radius:6px;padding:14px 18px;margin-bottom:24px;">' +
    '<p style="margin:0;font-size:11px;color:#999;letter-spacing:1px;text-transform:uppercase;">Quote Number</p>' +
    '<p style="margin:4px 0 0;font-size:26px;font-weight:900;color:' + BRAND + ';letter-spacing:2px;">' + data.quoteNumber + '</p>' +
    '</div>' +

    // Journey summary
    '<h3 style="margin:0 0 10px;font-size:12px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:0.5px;">Journey Details</h3>' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">' +
    row('Customer Name', displayName) +
    row('Route',         data.fromCity + ' → ' + data.toCity) +
    row('No. of Bags',  String(data.bagsCount)) +
    row('Pickup Date',  data.pickupDate   ? formatDate(data.pickupDate)   ?? data.pickupDate   : null) +
    row('Delivery Date',data.deliveryDate ? formatDate(data.deliveryDate) ?? data.deliveryDate : null) +
    row('Salesperson',  data.salesperson) +
    '</table>' +

    // Line items table
    '<h3 style="margin:0 0 10px;font-size:12px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:0.5px;">Items</h3>' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px;">' +
    '<thead><tr style="border-bottom:2px solid #eee;">' +
    '<th style="padding:6px 12px 6px 0;font-size:11px;color:#888;text-align:left;font-weight:600;text-transform:uppercase;">Description</th>' +
    '<th style="padding:6px 8px;font-size:11px;color:#888;text-align:center;font-weight:600;text-transform:uppercase;">Qty</th>' +
    '<th style="padding:6px 8px;font-size:11px;color:#888;text-align:right;font-weight:600;text-transform:uppercase;">Rate</th>' +
    '<th style="padding:6px 0 6px 8px;font-size:11px;color:#888;text-align:right;font-weight:600;text-transform:uppercase;">Amount</th>' +
    '</tr></thead>' +
    '<tbody>' + itemRows + '</tbody>' +
    '</table>' +

    // Totals
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">' +
    '<tr><td style="padding:6px 0;font-size:13px;color:#666;text-align:right;padding-right:8px;">Sub Total</td><td style="padding:6px 0;font-size:13px;color:#333;text-align:right;width:120px;">' + fmt(data.subtotal) + '</td></tr>' +
    ((data.discountAmt ?? 0) > 0
      ? '<tr><td style="padding:6px 0;font-size:13px;color:#dc2626;text-align:right;padding-right:8px;">' +
        (data.discountPct ? 'Discount (' + data.discountPct + '%)' : 'Discount') +
        '</td><td style="padding:6px 0;font-size:13px;color:#dc2626;font-weight:700;text-align:right;">−' + fmt(data.discountAmt!) + '</td></tr>'
      : '') +
    '<tr><td style="padding:6px 0;font-size:13px;color:#666;text-align:right;padding-right:8px;">GST 5% (CGST 2.5% + SGST 2.5%)</td><td style="padding:6px 0;font-size:13px;color:#333;text-align:right;">' + fmt(data.tax) + '</td></tr>' +
    '<tr style="border-top:2px solid #eee;"><td style="padding:10px 0 6px;font-size:15px;font-weight:800;color:#111;text-align:right;padding-right:8px;">Total</td><td style="padding:10px 0 6px;font-size:18px;font-weight:900;color:' + BRAND + ';text-align:right;">' + fmt(data.total) + '</td></tr>' +
    '</table>' +

    // Payment details
    '<div style="background:#f8f9fa;border-radius:8px;padding:16px 20px;margin-bottom:24px;">' +
    '<h3 style="margin:0 0 12px;font-size:12px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:0.5px;">Payment Details</h3>' +
    '<table width="100%" cellpadding="0" cellspacing="0">' +
    row('Bank Name',    'Indian Overseas Bank') +
    row('Account Name', 'Bagdrop Logistics Solutions Pvt. Ltd.') +
    row('Account No.',  '171702000001297') +
    row('IFSC Code',    'IOBA0001717') +
    row('Branch',       'Gotri Road, Vadodara') +
    row('UPI',          'BAGDROP1717@IOB') +
    '</table>' +
    '<div style="text-align:center;margin-top:14px;">' +
    '<img src="https://api.qrserver.com/v1/create-qr-code/?size=130x130&data=upi%3A%2F%2Fpay%3Fpa%3DBAGDROP1717%40IOB%26pn%3DBagdrop%26cu%3DINR" width="130" height="130" alt="UPI QR Code" style="display:block;margin:0 auto 6px;border-radius:6px;border:1px solid #e5e7eb;" />' +
    '<p style="margin:0;font-size:11px;color:#666;">Scan with any UPI app to pay</p>' +
    '</div>' +
    '</div>' +

    // Notes
    (data.notes ? '<div style="background:#fff7f0;border-radius:8px;padding:14px 18px;margin-bottom:20px;"><p style="margin:0;font-size:13px;color:#555;">' + data.notes + '</p></div>' : '') +

    // CTA
    '<div style="text-align:center;margin-bottom:20px;">' +
    '<a href="mailto:info@bagdrop.co" style="display:inline-block;background:' + BRAND + ';color:#fff;font-size:13px;font-weight:700;padding:12px 28px;border-radius:8px;text-decoration:none;margin-right:8px;">Confirm Booking</a>' +
    '<a href="https://wa.me/916357115711" style="display:inline-block;background:#25D366;color:#fff;font-size:13px;font-weight:700;padding:12px 28px;border-radius:8px;text-decoration:none;">WhatsApp Us</a>' +
    '</div>' +

    '<p style="margin:0;font-size:11px;color:#aaa;text-align:center;">This quote is valid for 7 days from the date of issue. Payment confirms your booking.</p>'

  return sendEmail(
    data.customerEmail,
    'Quote ' + data.quoteNumber + ' for ' + displayName + ' — ' + data.fromCity + ' → ' + data.toCity + ' | Bagdrop',
    baseTemplate(body),
    data.quoteNumber,
  )
}

// ── Driver Details (Airport Delivery only) ─────────────────────────────
// Sent automatically when a trip sheet's status is set to
// "Driver Details Shared" — either immediately (if within 4 hours of the
// customer's flight arrival) or later via the cron job in
// app/api/cron/send-driver-details/route.ts. See lib/driver-details.ts
// for the orchestration (dedup guard, WhatsApp, history logging).

export interface DriverDetailsEmailData {
  customerTitle?: string | null
  customerName:  string
  customerEmail: string
  trackingId:    string
  driverName:    string
  driverPhone:   string
}

const SUPPORT_PHONE_DISPLAY = '+91 63571 15711'
const SUPPORT_PHONE_TEL     = '+916357115711'

export async function sendDriverDetailsEmail(data: DriverDetailsEmailData) {
  if (!data.customerEmail) return { success: false, error: 'No customer email' }
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">Your Driver Details</h2>' +
    '<p style="margin:0 0 24px;font-size:14px;color:#555;">Hi ' + displayName + ', your driver is on the way. Details below.</p>' +

    '<div style="background:#fff7f0;border:2px solid ' + BRAND + ';border-radius:10px;padding:20px;margin-bottom:24px;">' +
    '<p style="margin:0 0 4px;font-size:11px;color:#888;letter-spacing:1px;text-transform:uppercase;">Booking ID</p>' +
    '<p style="margin:0 0 16px;font-size:20px;font-weight:900;color:' + BRAND + ';letter-spacing:1px;">' + data.trackingId + '</p>' +
    '<table width="100%" cellpadding="0" cellspacing="0">' +
    row('Driver Name',   data.driverName) +
    row('Driver Mobile', data.driverPhone) +
    '</table>' +
    '</div>' +

    '<p style="margin:0 0 8px;font-size:14px;color:#374151;">Need help? Call Bagdrop Support:</p>' +
    '<p style="margin:0 0 24px;font-size:16px;font-weight:700;color:' + BRAND + ';">' +
    '<a href="tel:' + SUPPORT_PHONE_TEL + '" style="color:' + BRAND + ';text-decoration:none;">' + SUPPORT_PHONE_DISPLAY + '</a></p>' +

    '<div style="text-align:center;margin-bottom:8px;">' +
    '<a href="https://wa.me/916357115711" style="display:inline-block;background:#25D366;color:#fff;font-size:13px;font-weight:700;padding:12px 28px;border-radius:8px;text-decoration:none;">WhatsApp Us</a>' +
    '</div>'

  return sendEmail(
    data.customerEmail,
    'Your Driver Details — Booking ' + data.trackingId + ' | Bagdrop',
    baseTemplate(body),
    'driver-details:' + data.trackingId,
  )
}

// ── Indemnity Bond — Send link (Step 1) ────────────────────────────────
// Sent automatically when admin clicks "Send Indemnity Bond" on a
// Booking Confirmed booking. Email is the channel that works immediately
// (Resend is already configured); WhatsApp is additive once a Meta-approved
// Fast2SMS template exists — see lib/indemnity-notifications.ts.

export interface IndemnityBondSentEmailData {
  customerTitle?: string | null
  customerName:  string
  customerEmail: string
  trackingId:    string
  secureLink:    string
  expiryDays:    number
}

export async function sendIndemnityBondEmail(data: IndemnityBondSentEmailData) {
  if (!data.customerEmail) return { success: false, error: 'No customer email' }
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">Complete Your Indemnity Bond</h2>' +
    '<p style="margin:0 0 24px;font-size:14px;color:#555;">Hi ' + displayName + ', before we schedule your pickup, please review and digitally sign your indemnity bond. It only takes a couple of minutes.</p>' +

    '<div style="background:#fff7f0;border:2px solid ' + BRAND + ';border-radius:10px;padding:20px;margin-bottom:24px;">' +
    '<p style="margin:0 0 4px;font-size:11px;color:#888;letter-spacing:1px;text-transform:uppercase;">Booking ID</p>' +
    '<p style="margin:0;font-size:20px;font-weight:900;color:' + BRAND + ';letter-spacing:1px;">' + data.trackingId + '</p>' +
    '</div>' +

    '<div style="text-align:center;margin-bottom:20px;">' +
    '<a href="' + data.secureLink + '" style="display:inline-block;background:' + BRAND + ';color:#fff;font-size:15px;font-weight:700;padding:14px 32px;border-radius:8px;text-decoration:none;">Sign Indemnity Bond →</a>' +
    '</div>' +

    '<p style="margin:0 0 8px;font-size:13px;color:#111;font-weight:700;">What is an Indemnity Bond, and why are we sending it?</p>' +
    '<p style="margin:0 0 12px;font-size:13px;color:#555;">It is a short declaration that your bags contain no prohibited or restricted items. It protects you, our team and every other traveller. Please check the list below before you sign.</p>' +
    '<div style="text-align:center;margin-bottom:20px;"><img src="https://www.bagdrop.co/images/prohibited-items.jpg" alt="Items not allowed with Bagdrop travelling" width="520" style="max-width:100%;height:auto;border-radius:8px;border:1px solid #eee;" /></div>' +

    '<p style="margin:0 0 8px;font-size:13px;color:#6B7280;">You will be asked to verify a one-time code sent to your registered mobile/email before signing. This link is unique to your booking and expires in ' + data.expiryDays + ' days, or as soon as you submit the bond.</p>' +
    '<p style="margin:0;font-size:12px;color:#9CA3AF;">If the button above does not work, copy and paste this link into your browser:<br/>' +
    '<a href="' + data.secureLink + '" style="color:' + BRAND + ';word-break:break-all;">' + data.secureLink + '</a></p>'

  return sendEmail(
    data.customerEmail,
    'Action Required: Sign Your Indemnity Bond — Booking ' + data.trackingId + ' | Bagdrop',
    baseTemplate(body),
    'indemnity-bond-sent:' + data.trackingId,
  )
}

// ── Indemnity Bond — generic status notifications (Step 9) ─────────────
// One shared template for the remaining customer-facing indemnity events —
// OTP verified, documents submitted, approved, resubmission requested.
// Kept generic (headline + message) rather than one function per event
// since the only thing that differs is the wording, not the layout.

export interface IndemnityBondStatusEmailData {
  customerTitle?: string | null
  customerName:  string
  customerEmail: string
  trackingId:    string
  headline:      string
  message:       string
  secureLink?:   string | null   // included for resubmission-requested
}

export async function sendIndemnityBondStatusEmail(data: IndemnityBondStatusEmailData) {
  if (!data.customerEmail) return { success: false, error: 'No customer email' }
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">' + data.headline + '</h2>' +
    '<p style="margin:0 0 20px;font-size:14px;color:#555;">Hi ' + displayName + ', ' + data.message + '</p>' +
    '<div style="background:#fff7f0;border:2px solid ' + BRAND + ';border-radius:10px;padding:16px 20px;margin-bottom:20px;">' +
    '<p style="margin:0 0 4px;font-size:11px;color:#888;letter-spacing:1px;text-transform:uppercase;">Booking ID</p>' +
    '<p style="margin:0;font-size:18px;font-weight:900;color:' + BRAND + ';letter-spacing:1px;">' + data.trackingId + '</p>' +
    '</div>' +
    (data.secureLink
      ? '<div style="text-align:center;margin-bottom:8px;">' +
        '<a href="' + data.secureLink + '" style="display:inline-block;background:' + BRAND + ';color:#fff;font-size:15px;font-weight:700;padding:14px 32px;border-radius:8px;text-decoration:none;">Resubmit Documents →</a>' +
        '</div>'
      : '')

  return sendEmail(
    data.customerEmail,
    data.headline + ' — Booking ' + data.trackingId + ' | Bagdrop',
    baseTemplate(body),
    'indemnity-bond-status:' + data.trackingId,
  )
}

// ── Indemnity Bond — admin notification (Step 9, admin side) ───────────
// The customer-facing sendIndemnityBondStatusEmail() above only reaches
// the customer. Nothing previously notified info@bagdrop.co when a
// customer actually signed and submitted their bond — the admin team had
// no way to know a submission was waiting for review. Sent once, from the
// submit route, alongside the customer confirmation — never blocks the
// customer-facing response if it fails.
//
// The signed bond PDF + every uploaded document (Aadhaar, passport, flight
// ticket, extra) are attached directly to this email — not just linked —
// so the admin has the actual files in their inbox, in addition to the
// "Review in Admin Panel" link (which also works via the Documents card on
// the Booking Workflow page for viewing/approving later). If the combined
// attachment size is too large for Resend's request limit, the submit
// route falls back to sending without attachments and the link still
// works either way — see ATTACHMENT_SIZE_LIMIT_BYTES in the submit route.

export interface IndemnityBondAdminNotifyData {
  trackingId:      string
  leadId:          string | null
  customerTitle?:  string | null
  customerName:    string | null
  customerPhone:   string | null
  documentStatus:  string
  aadhaarNumber:   string | null
  passportNumber:  string | null
  licenceNumber:   string | null
  submittedAt:     string
  attachmentsIncluded?: boolean // false when skipped for size — changes the email copy
}

export async function sendIndemnityBondAdminNotification(
  data: IndemnityBondAdminNotifyData,
  attachments?: EmailAttachment[],
) {
  const adminLink = data.leadId
    ? 'https://www.bagdrop.co/admin/quotes/view/' + data.leadId
    : 'https://www.bagdrop.co/admin/leads'
  const displayName = data.customerName
    ? (formatCustomerName(data.customerTitle, data.customerName) || data.customerName)
    : null

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">Indemnity Bond Signed & Submitted</h2>' +
    '<p style="margin:0 0 24px;font-size:14px;color:#555;">A customer has completed and submitted their indemnity bond. ' +
    (data.attachmentsIncluded === false
      ? 'The documents were too large to attach directly — please view/download them from the admin panel.'
      : 'The signed bond and uploaded documents are attached to this email.') +
    ' Please review and approve or request resubmission.</p>' +

    '<div style="background:#fff7f0;border-left:4px solid ' + BRAND + ';border-radius:6px;padding:14px 18px;margin-bottom:24px;">' +
    '<p style="margin:0;font-size:11px;color:#999;letter-spacing:1px;text-transform:uppercase;">Booking ID</p>' +
    '<p style="margin:4px 0 0;font-size:26px;font-weight:900;color:' + BRAND + ';letter-spacing:2px;">' + data.trackingId + '</p>' +
    '</div>' +

    '<h3 style="margin:0 0 10px;font-size:12px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:0.5px;">Submission Details</h3>' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">' +
    row('Customer Name',   displayName) +
    row('Contact Number',  data.customerPhone) +
    row('Document Status', data.documentStatus) +
    row('Aadhaar Number',  data.aadhaarNumber) +
    row('Passport Number', data.passportNumber) +
    row('Licence Number',  data.licenceNumber) +
    row('Submitted At',    formatDateTime(data.submittedAt)) +
    '</table>' +

    '<div style="text-align:center;margin-bottom:8px;">' +
    '<a href="' + adminLink + '" style="display:inline-block;background:' + BRAND + ';color:#fff;' +
    'font-size:13px;font-weight:700;padding:12px 28px;border-radius:8px;text-decoration:none;">Review in Admin Panel</a>' +
    '</div>'

  const subject = 'Indemnity Bond Submitted — ' + data.trackingId + ' — ' + (displayName ?? 'Customer')

  // Send one independent email per admin — Resend can silently drop array recipients
  return Promise.allSettled(
    ADMIN_EMAILS.map(addr =>
      sendEmail(addr, subject, baseTemplate(body), 'indemnity-bond-submitted:' + data.trackingId, attachments)
    )
  )
}

// ── Payment Received — Acknowledgement + Receipt (to customer) ─────────
// Sent automatically once Accounts approves a payment's verification (NOT
// when payment is merely submitted/pending — see
// lib/payment-receipt-notification.ts's orchestration and
// app/api/admin/payments/[id]/route.ts's `verificationStatus === 'verified'`
// trigger, which is the existing Payment Verification workflow's own
// approval step, left completely unmodified). The Payment Receipt PDF is
// attached directly (not just linked), per spec — built by
// lib/payment-receipt-pdf.ts from the exact same data as the admin's own
// Payment Receipt panel, so the customer's copy can never drift from
// what Accounts sees internally.

export interface PaymentReceiptEmailData {
  customerTitle?: string | null
  customerName:  string
  customerEmail: string
  trackingId:    string
  amount:        number
}

export async function sendPaymentReceiptEmail(data: PaymentReceiptEmailData, attachment: EmailAttachment) {
  if (!data.customerEmail) return { success: false, error: 'No customer email' }
  const displayName = formatCustomerName(data.customerTitle, data.customerName) || data.customerName
  const fmt = (n: number) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const body =
    '<h2 style="margin:0 0 20px;font-size:20px;font-weight:800;color:#111;">Payment Received</h2>' +
    '<p style="margin:0 0 0;font-size:14px;color:#333;line-height:1.6;">Dear ' + displayName + ',</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">Thank you for your payment.</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">' +
    'We confirm that your payment of <strong>' + fmt(data.amount) + '</strong> for your Bagdrop booking <strong>' + data.trackingId + '</strong> ' +
    'has been successfully received and verified.' +
    '</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">Your booking will now proceed to the next stage of the Bagdrop baggage delivery process.</p>' +
    '<p style="margin:14px 0 0;font-size:14px;color:#333;line-height:1.6;">Thank you for choosing Bagdrop.</p>' +
    '<p style="margin:24px 0 0;font-size:14px;color:#333;line-height:1.6;">Regards,<br/>Bagdrop Team</p>' +

    '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 18px;margin:24px 0 4px;">' +
    '<p style="margin:0;font-size:12px;color:#166534;">📎 Your Payment Receipt is attached to this email as a PDF for your records.</p>' +
    '</div>'

  return sendEmail(
    data.customerEmail,
    'Payment Received & Receipt – ' + data.trackingId,
    baseTemplate(body),
    'payment-receipt:' + data.trackingId,
    [attachment],
  )
}

// ── Trip Sheet PDF — email to admin (Route Master follow-up, 2026-09-15) ──
// Founder request: from a Trip Sheet's detail page, "Email PDF to Admin"
// sends the same PDF the Download button produces straight to
// ADMIN_EMAILS as an attachment — for internal recordkeeping, NOT the
// customer. The PDF itself is generated client-side (browser, via
// @react-pdf/renderer — same code the Download button already uses) and
// handed to this function as a ready base64 attachment, rather than this
// function re-rendering the PDF server-side, so there's only ever one PDF-
// generation code path to keep correct.

export interface TripSheetPDFEmailData {
  tripNumber:   string
  customerName: string | null
  fromCity:     string | null
  toCity:       string | null
  totalIncome:  number
  totalExpense: number
  netProfit:    number
}

export async function sendTripSheetPDFToAdmin(data: TripSheetPDFEmailData, attachment: EmailAttachment) {
  const fmt = (n: number) => '₹' + Number(n).toLocaleString('en-IN')

  const body =
    '<h2 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#111;">Trip Sheet PDF</h2>' +
    '<p style="margin:0 0 24px;font-size:13px;color:#777;">Sent from the admin panel — Trip Sheet detail page.</p>' +

    '<div style="background:#fff7f0;border-left:4px solid ' + BRAND + ';border-radius:6px;padding:14px 18px;margin-bottom:24px;">' +
    '<p style="margin:0;font-size:11px;color:#999;letter-spacing:1px;text-transform:uppercase;">Trip Number</p>' +
    '<p style="margin:4px 0 0;font-size:26px;font-weight:900;color:' + BRAND + ';letter-spacing:2px;">' + data.tripNumber + '</p>' +
    '</div>' +

    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">' +
    row('Customer', data.customerName) +
    row('Route',    data.fromCity && data.toCity ? data.fromCity + ' → ' + data.toCity : null) +
    row('Income',   fmt(data.totalIncome)) +
    row('Expense',  fmt(data.totalExpense)) +
    row('Net Profit', fmt(data.netProfit)) +
    '</table>' +

    '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 18px;">' +
    '<p style="margin:0;font-size:12px;color:#166534;">📎 The Trip Sheet PDF is attached to this email.</p>' +
    '</div>'

  const subject = 'Trip Sheet PDF — ' + data.tripNumber + (data.customerName ? ' — ' + data.customerName : '')

  // Send one independent email per admin — Resend can silently drop array recipients
  return Promise.allSettled(
    ADMIN_EMAILS.map(addr => sendEmail(addr, subject, baseTemplate(body), 'trip-sheet-pdf:' + data.tripNumber, [attachment]))
  )
}

// ── Legacy admin notification (kept for backward compat) ──────────────
// Routes should migrate to sendInquiryNotification instead.

export async function sendAdminNotification(data: BookingEmailData) {
  await sendInquiryNotification({
    inquiryNumber:  data.trackingId,
    source:         'website',
    customerTitle:  data.customerTitle,
    customerName:   data.customerName,
    customerPhone:  data.customerPhone,
    customerEmail:  data.customerEmail,
    serviceType:    data.serviceLabel,
    fromCity:       data.fromCity,
    toCity:         data.toCity,
    bagsCount:      data.totalBags,
    travelDate:     data.date,
    submittedAt:    new Date().toISOString(),
  })
}
