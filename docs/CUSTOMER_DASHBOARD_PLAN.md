BAGDROP | Implementation Plan | 21 Dec 2026 | Version 1.0 | Confidential

# Customer Dashboard, Quotation, Payment, Indemnity Bond & ID Proof — Audit and Plan

Status: AUDIT + PLAN ONLY. No code or database change has been made. Awaiting approval (Section 6).
Assumption: the live site could not be browsed from this session, so the audit is from the source code in this repo.

## 1. Audit — what already exists

| Area | What is in the code today |
|---|---|
| Booking form | `app/(booking)/book/*` — multi-step form, OTP verify (`/api/auth/send-otp`, `verify-otp`), `POST /api/bookings`, confirmation page. Server-bound booking sessions (`booking_sessions`, `lib/booking-session.ts`). |
| Identity | **Aadhaar verification through Setu DigiLocker** (`/api/identity/*`, table `identity_verifications`, flag `identity_gate_enabled`). It stores only name, masked number (last 4) and match score. This is NOT a document upload. |
| Quotation | Admin Booking Workflow (`/admin/quotes/view/[lead_id]`): quote creation, send, revise, status flow inquiry → quote_created → quote_sent → quote_accepted → payment_received → confirmed. Auto-estimate + auto-quote engine. |
| Payment | Admin-recorded payments (`payments` table, receipts, auto-receipt WhatsApp). Customer payment-proof upload page `/payment-verification/[token]` (UTR/screenshot, multi-proof). UPI QR sent in workflow messages. |
| Razorpay | Only `POST /api/orders` (creates an order; returns a MOCK order when keys are missing). **No checkout UI, no signature verification, no webhook, no link to a booking/quote.** Not usable for live payments yet. |
| Indemnity bond | `/indemnity/[token]` page + `/api/indemnity/[token]/*`: read bond, OTP, signature, signed PDF stored in private bucket `indemnity-documents`. Admin sees it; auto-sent when the booking is confirmed. |
| Customer access | `/track` (public, tracking ID, PII-stripped) and `GET /api/my-bookings` (Bearer token; built for the mobile app). **There is no customer dashboard page.** |
| Notifications | Fast2SMS + Meta WhatsApp templates, email (`lib/email.ts`), workflow messages, notification history. |
| Admin | Leads, Group Bookings, Payments, Quotes, Booking Workflow with audit/status history. |

## 2. Gaps against the requested journey

1. No customer dashboard (login-protected page showing booking, quote, payment, documents, tracker).
2. Customer cannot accept/decline a quote online; no quote version history view for the customer.
3. Razorpay is not integrated (no checkout, verification or webhook).
4. No identity-proof **upload** (Voter ID / Aadhaar / Passport / PAN) and no admin review screen for it. The existing Setu Aadhaar check is a different mechanism.
5. Confirmation does not require verified payment + verified bond + verified ID together.
6. Admin has no "mark bond received externally (email/WhatsApp)" and no ID-proof review queue.
7. Alcohol/liquor prohibition is not shown in a dedicated dashboard card (a prohibited-items image already exists).

## 3. Decisions needed BEFORE building (blocking)

1. **Aadhaar handling.** Uploading Aadhaar copies is a compliance risk (Aadhaar Act / UIDAI rules on storing and masking). Options: (a) accept Aadhaar only as a masked copy (last 4 digits visible); (b) drop Aadhaar from the upload list and keep Setu DigiLocker as the Aadhaar route; (c) keep all four as requested. Recommended: (a) plus Setu DigiLocker as an alternative. Needs your and your lawyer's approval.
2. **Existing Setu identity gate.** Keep it, or replace it by the upload workflow? Two ID processes will confuse customers. Recommended: keep it as the optional "instant verify" and let it satisfy the ID requirement when it passes.
3. **Approved indemnity bond.** Use the bond already in `/indemnity/[token]`. Confirm whether the alcohol/liquor clause is already in it; if not, send me the wording for approval. I will not edit legal text.
4. **When does the booking become Confirmed** for bookings that already confirm today (admin Approve, Y2K, group)? The new three-check rule must be an exception-aware gate. Y2K and admin-approved bookings should keep their current behaviour unless you say otherwise.
5. **Data retention** period for ID proofs and who may view them.
6. **Razorpay:** payment link vs. checkout, and whether GST on the gateway fee is charged to the customer.

## 4. Proposed design (additive only — nothing replaced)

**URLs:** `/book` unchanged. New customer dashboard at `/my-booking/[inquiry-id]`, reached by (a) OTP login using the existing auth, or (b) a signed access link in the confirmation message.

**New tables (migration, needs approval):**
- `booking_documents` (id, booking_id, kind: `signed_bond | id_proof`, id_type: voter/aadhaar/passport/pan, storage_path in a NEW private bucket `booking-id-proofs`, status: pending/received/under_review/verified/rejected, rejection_reason, source: dashboard/email/whatsapp, uploaded_at, reviewed_by, reviewed_at).
- `booking_audit_log` (booking_id, actor, action, from, to, note, at).
- `razorpay_payments` (booking_id, quote_version, order_id, payment_id UNIQUE, amount, status, raw_event_id UNIQUE for duplicate protection).
- Columns on bookings: `quote_accepted_at`, `confirmation_override_by`, `confirmation_override_reason` (nullable).

**API (all server-side checked):**
- `GET /api/customer/booking/[id]` — only the owner (phone/email from the verified session).
- `POST .../quote/accept|decline`.
- `POST .../documents` — type + size validation (JPG/PNG/PDF, max 5 MB), one ID proof, replace allowed, private storage, signed URLs of 5 minutes for admin only.
- `POST /api/razorpay/order` (amount taken from the DB quote, never from the client), `POST /api/razorpay/verify` (signature), `POST /api/razorpay/webhook` (raw-body signature check, idempotent).
- Admin: document review (verify / reject with reason), mark received externally, payment verify, `confirm` endpoint that refuses unless payment verified AND bond verified AND one ID proof verified (override needs reason + audit).

**Dashboard UI:** welcome + reference + status; booking details; quote card (accept/decline); payment card (UPI QR + UTR + screenshot, Razorpay); red STRICTLY PROHIBITED: ALCOHOL & LIQUOR card near booking, bags and bond sections; bond read/sign/upload; one-of-four ID upload with status and rejection reason; the 11-step tracker driven by real records; help (info@bagdrop.co, +91 6357115711). Mobile-first.

**Admin:** new counters and filters (payment awaiting verification, bond received, ID proof received, ready to confirm) inside the existing Leads / Booking Workflow; document preview; audit trail.

**Security:** RLS-style owner checks in the API, private buckets only, no document URLs in logs/notifications, no ID attachments in WhatsApp/email, service-role key server-only.

**Notifications:** reuse existing templates where possible; new events (quote accepted, document rejected, bond/ID received) are built but DISABLED behind flags until you approve.

## 5. Delivery phases

1. Migration + document storage + admin review (no customer UI) — safe, invisible.
2. Customer dashboard (read-only) + quote accept/decline.
3. Documents upload (bond + ID) + admin verification + confirmation gate.
4. Razorpay (test mode) → live after your sign-off.
5. Notifications (flagged off) → enabled after approval.
Each phase: preview deployment on Vercel, test list (your 29 scenarios), screenshots, then your approval for production.

## 6. Razorpay integration — steps for you

1. Create/log in to the Razorpay Dashboard (dashboard.razorpay.com) with the company account and complete KYC/Activation (company PAN, GST, bank account, website bagdrop.co, refund + terms pages — you already have /refund-policy and /terms).
2. Stay in **Test Mode**. Go to Account & Settings → API Keys → Generate Test Key. Copy Key ID and Key Secret (the secret is shown once).
3. In Vercel → Project → Settings → Environment Variables add: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID` (Preview + Development only for now).
4. Webhooks: Settings → Webhooks → Add. URL `https://<preview-or-prod-domain>/api/razorpay/webhook`. Choose a secret, events `payment.captured`, `payment.failed`, `order.paid`. Save the secret in Vercel as `RAZORPAY_WEBHOOK_SECRET`.
5. Tell me when 2–4 are done. I build and test with Razorpay test cards/UPI (`success@razorpay` style test VPA) on a preview deployment.
6. Go live: complete activation, generate **Live** keys, replace the Production variables, create a Live webhook with the production URL, run one real Rs.1 payment and refund it.
7. Never paste the secret in chat, email or the frontend.

## 7. Next action
Reply with the six decisions in Section 3 (or "use recommended"). Then I start Phase 1 on a preview environment. No production change until you approve.

---
QUALITY CHECK PASSED: See Notes
ERRORS FOUND: None. Live site not browsed; audit is from source.
ALTERNATIVE VERSION: Option B — keep Setu DigiLocker as the only ID route and skip document uploads (less compliance risk, less work).
SUGGESTED IMPROVEMENTS: 1) Auto-send the dashboard link in the existing inquiry confirmation. 2) Add expiry to quotes using the existing quote_validity_hours setting. 3) Add an admin "ready to confirm" queue.
NEXT ACTION RECOMMENDED: Founder approval of the Section 3 decisions.


## 8. Decisions received (21 Dec 2026)
1. Setu DigiLocker: NOT needed. Flag `identity_gate_enabled` stays false; ID proof = upload only (Voter ID / Aadhaar / Passport / PAN).
2. Alcohol clause: already in the bond; add a separate highlighted card on the dashboard and above the bond signature (wording below).
3. Y2K, group and admin-approved bookings keep their current confirmation behaviour.
4. Document access: Bagdrop team (info@bagdrop.co) only. Retention period: still to be defined.
5. Razorpay: payment link. Platform fee (~3%) added to the customer total for Razorpay payments only.

Fee notes to confirm with Razorpay/your CA: (a) UPI carries zero MDR in India, so adding a surcharge on UPI is risky; recommended: no fee on the Bagdrop UPI QR, fee only on cards/netbanking via Razorpay; (b) show the fee clearly BEFORE the customer pays; (c) 18% GST applies on the fee; (d) invoice the fee as a separate line. The fee % will be a setting, not hard-coded.

Alcohol card wording (for approval):
  Title: STRICTLY PROHIBITED: ALCOHOL & LIQUOR
  Text: "Do not pack alcohol, liquor or alcoholic beverages in your bags. Bagdrop does not carry them. By signing the indemnity bond you confirm your bags contain none."
Shown (red, warning icon) near booking details, near bag details and directly above the bond signature box.

Migration drafted, NOT applied: supabase/migrations/20261221_customer_dashboard_documents.sql
