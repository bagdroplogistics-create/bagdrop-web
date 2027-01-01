# Booking form redesign: audit (Phase 1)

Date: 1 Jan 2027. Status: audit only. No production code has been changed.

## 1. What is live at /book today

`app/(booking)/book/page.tsx` renders `BookingHero` + `BookingEngine`. Metadata: title "Book Luggage Delivery", **`robots: { index: false }`** (the page is deliberately not indexed today; keep it that way).

`components/booking/booking-engine.tsx` chooses one of two forms at runtime:

| Mode | Component | When |
|---|---|---|
| New flow | `BookingFlow` (`booking-flow.tsx`, `flow-steps.tsx`, `flow-otp.tsx`, `wedding-inquiry.tsx`) | `/api/booking-config` returns `identityGate: true` |
| Legacy 4-step form | `LegacyBookingEngine` (`step-route`, `step-bags`, `step-schedule`, `step-review`) | identity gate off, config error, or config slower than 2.5 s |

Which mode production uses depends on a Supabase `settings` value that I cannot read from here. **To confirm with the owner.**

## 2. Existing customer journey (BookingFlow)

Six steps: **What, Where, When, Bags, Who, Price**. Then the booking is saved as an inquiry and the customer goes to `/book/confirmation?id=<trackingId>`; Aadhaar/passport verification happens later at `/book/verify`.

1. **What**: use-case cards. Customer list is `FLOW_USE_CASE_IDS`: Home to Airport (d2a), Airport to Home (a2d), Hotel to Airport (h2a), Hotel to Hotel (h2h), Door to Door (d2d), Railway station (rail), Cruise terminal (cruise), Wedding or event (wed). Each maps to a fixed `serviceId` (`airport-delivery`, `door-to-door`, `destination-weddings`...). Admin can switch use cases off through `settings` keys `use_case_enabled:<id>`.
2. **Where / When / Bags**: `flow-steps.tsx` (`FlowWhere`, `FlowWhen`, `FlowBags`) with validators `whereValid`, `whenValid`, `bagsValid`. Long-route rule: delivery at least pickup + 2 days (`LONG_ROUTE_GAP_DAYS`).
3. **Who**: title, name, mobile (`PhoneInput`, libphonenumber country rules), email, residency (Indian / international), optional payer, notes.
4. **Price**: mobile OTP (`FlowOtp` -> `/api/auth/send-otp`, `/api/auth/verify-otp`) unlocks an **estimated price** (`flowQuote`); then `POST /api/bookings` with `Authorization: Bearer <otp token>`.
5. **Wedding** opens a separate inquiry form (`WeddingInquiry`).

State type: `BookingState` in `lib/booking-types.ts` (service, cities, bags, dates, addresses, flight, wedding fields, customer, `flowStd/flowOdd/flowSlot/residency`).

## 3. Backend dependencies that must not change

- `POST /api/bookings` (482 lines): requires the verified OTP token, checks the token phone equals the booking phone, creates `bookings` row with `status: 'inquiry'`, writes `status_history`, generates the tracking ID, triggers notifications and admin visibility.
- `/api/auth/send-otp`, `/api/auth/verify-otp`: OTP expiry, resend limits, rate limits, Fast2SMS/Meta delivery.
- `/api/booking-config`: identity gate and use-case availability.
- `lib/flow-pricing.ts` (`flowQuote`, cities, airports, slots, `MODE_COPY`), `lib/constants`, `lib/phone-*`.
- Tables: `bookings`, `settings`, plus whatever `/api/bookings` writes (customers, notifications). `sessionStorage` key `bagdrop_booking` is read by `/book/confirmation`.
- Double-submit protection: `submitLock` ref in `booking-flow.tsx` (keep).

## 4. Points where the redesign brief differs from the live system

| Brief says | Live system | Proposed handling |
|---|---|---|
| Seven steps starting with a 10-service grid | Six steps; eight use-case cards, wedding is a separate form | Keep the real eight use cases and real service IDs. No new or unsupported services. |
| Step 5 collects details **and** OTP | OTP happens on the last step and **unlocks the price** | Keep price-behind-OTP; decide step order with owner (question below). |
| "Do not invent price. Inquiry model only" | The flow **already shows an estimate** after OTP (`flowQuote`), "our team confirms the final amount" | Keep the existing estimate and wording exactly; add no new pricing. |
| Delivery timeline "24 to 72 hours" | Site-wide approved wording is **2 to 5 working days** (commit ed84a31, hero pill) | Use the current approved wording unless the owner says otherwise. |
| "Preserve SEO, don't block /book" | `/book` is **noindex** today | Keep noindex (unchanged). |
| Trust pills only if verified | Hero shows "Fully Insured" and "12,000+ Bags Delivered" | Owner to confirm these are verified, otherwise remove. |
| Calendar disables "unavailable dates" | Rules today: minimum dates, long-route gap; Sundays note was removed | Reuse existing rules only. |
| Alcohol clause in booking flow | Clause lives in quote T&C / indemnity; not in `BookingFlow` | Only add if the owner wants it in this form; wording untouched. |

## 5. Proposed frontend architecture (no backend changes)

Keep `BookingEngine` as the switch. Build the redesign as a new presentation layer around the same state and APIs:

- `components/booking/v2/` : `BookingShell` (full-screen layout, progress, sticky mobile bar), `StepTransition` (framer-motion, already installed; reduced-motion aware), `ServiceCards`, `RouteVisual`, `DateStep`, `BagCounter`, `DetailsStep`, `ReviewStep`, `SuccessPanel`.
- Reuse existing logic unchanged: `BookingState`, `flow-steps` validators, `flowQuote`, `FlowOtp`, `PhoneInput`, `/api/bookings` call, `submitLock`.
- Ship behind a switch (setting or `?v2=1`) so the current form stays the fallback and rollback is one toggle.
- No new dependencies (framer-motion, lucide, react-day-picker already present).
- Work on a separate git branch with a Vercel preview, not on `main`.

## 6. Risks

- Restyling `flow-steps.tsx` fields could break validation if markup changes; keep validators and field names.
- OTP token lives in component state; a step refactor must not drop it or re-send OTPs.
- Draft persistence: never store OTP/tokens; if drafts are stored, only non-sensitive fields and with expiry.
- The admin dashboard and notifications depend on the exact `/api/bookings` payload (`booking`, `pricing`, `residency`); payload must be byte-compatible.
- `booking-engine.tsx` falls back to the legacy form on any config failure; that fallback must remain untouched.

## 7. Test plan (before any approval)

Every use case end to end on a preview; OTP send/verify/resend/expiry; price unlock; double-click submit creates one inquiry; failed submit keeps data; confirmation page shows the real tracking ID; the inquiry appears in the admin dashboard; notifications fire; 320 px to desktop layouts; keyboard and screen-reader pass; reduced-motion pass; Lighthouse mobile comparison with the current page.
