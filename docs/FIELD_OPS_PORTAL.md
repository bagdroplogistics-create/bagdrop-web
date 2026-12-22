BAGDROP | Field Ops Portal: Audit, Architecture, Test Plan | 2026-12-22 | Version 1.0 | Confidential

# Field Ops Portal (pickup and delivery team)

Status: built locally, committed, NOT deployed, NOT migrated. No production data touched.

## 1. Audit of the existing system
- Backend: this Next.js app (bagdrop-web) on Vercel + one Supabase project. The admin "app" at bagdrop-admin-app.vercel.app is a separate Expo web front end that calls `/api/admin/*` here with a shared `x-admin-key` (ADMIN_SECRET_KEY full access; STAFF_SECRET_KEY limited). There is also a Next admin UI at `/admin/*`.
- Bookings (`bookings`): pickup = `pickup_date`, `time_slot`, `pickup_address`, `from_city`; delivery = `delivery_date`, `delivery_time_slot` (optional column), `drop_address`, `to_city`; `total_bags`, `pickup_instructions`, `is_test`, `status_history` (jsonb), free-text `driver_name/driver_phone`. There is no structured area/locality, no coordinates, no driver table.
- Workflow `STATUS_ORDER`: inquiry, quote_created, quote_sent, accepted, payment_pending, payment_received, payment_approved, confirmed, indemnity_*, invoice_*, pickup_scheduled, picked_up, in_transit, out_for_delivery, driver_details_shared, delivered, trip_created, completed. Moving the main status triggers customer WhatsApp/email.
- Existing prior art reused: `lib/pickups.ts` (time parsing), `booking_audit_log`, private-bucket pattern, `branches` master (city matched through `lib/city-normalize.ts`).
- Auth: shared keys only; no per-person admin accounts.
- Finding fixed: the earlier Phase 2 draft selected columns that do not exist on `bookings` (`pickup_time`, `delivery_address`, `pickup_city`...) and would have returned errors. Replaced.

## 2. Architecture (and why)
Hosted INSIDE the existing app, not a new project: same Supabase and APIs (no duplicate data, no CORS, no second deployment). URLs: `/team-login`, `/team-dashboard` on the main domain (so bagdrop-admin-app.vercel.app/team-login). A subdomain can be pointed at the same deployment later. Noindex set.
- Auth: each person has their own Supabase Auth login linked to `staff_members`. Every API call sends their token; the server verifies it and re-checks `active`. A Supabase login with no staff row gets 403. Deactivate also bans the Supabase user. Login/logout are logged (`staff_activity_log`).
- Data: one new table family only (`staff_members`, `field_job_events`, `staff_activity_log`) + 6 additive columns on `bookings`. RLS on, no policies, server-only. Photos in private bucket `field-job-evidence`.
- Field status lives in `pickup_job_status` / `delivery_job_status`. The booking's main status, payment, quote and confirmation are never written by field work, and no customer message is sent.
- Jobs shown: only bookings from `confirmed` onward, assigned to that person for that leg, matching their test/real mode.
- Admin sees it: `/admin/field-ops` (staff, assign, workload, update feed, reopen) and a "Field team" panel on each booking page (status, history, bag-count mismatch, signed photo links).

## 3. Screens (mobile first)
Dashboard (8 live count cards + next job), Today/Tomorrow lists for pickups and deliveries, Pending, Completed, All assigned (search, status filter, pagination), Location-wise pickups/deliveries (grouped by booking city + branch), Job detail (call, Google Maps, instructions, history, status sheet), Profile (password, logout). Screenshots were NOT produced: the portal needs the migration and real logins, which are not approved.

## 4. Rules
Pickup: assigned, accepted, on_the_way, reached_pickup, pickup_in_progress, pickup_completed; exceptions pickup_failed, rescheduled_issue. Delivery mirrors it. Forward only (skipping ahead allowed), duplicates rejected, completed final, failed/rescheduled frozen until admin reopens. Reasons mandatory for exceptions. Completion records bag count (flags mismatch), optional photos, remarks, server time. Retries are idempotent (client_request_id); updates are compare-and-swap.
Pending = open work dated today or earlier. Completed card = completed today. Time = India time (Asia/Kolkata).

## 5. Test results so far
- 13 logic tests passed (transitions, duplicate, backward, final, frozen, wrong-leg, operational statuses exclude quotes/inquiries, due-soon in IST, missing address/schedule flags, IST date rollover).
- Syntax check of all new files: pass. Full TypeScript type-check and `next build`: NOT confirmed, run `npm run type-check` before pushing.
- Not tested: anything needing Supabase (login, listing, status writes, photos, admin APIs, mobile layout).

## 6. Test plan once migration is approved (use test staff + is_test booking)
1. Run `supabase/migrations/20261222b_field_ops_portal.sql`. 2. Create a TEST staff in /admin/field-ops (tick Test account), sign in at /team-login on a phone. 3. Create a test booking, confirm it, assign pickup today. 4. Check lists, counts, Maps/Call links, location view. 5. Walk the status flow, a failure, a reopen, completion with photo and a different bag count; confirm admin panel and update feed show them and the booking's main status/payment are unchanged. 6. Double-tap Confirm (no duplicate). 7. Use the staff token on `/api/admin/*` (must be 401) and on another person's job id (404). 8. Deactivate the staff: next request must fail. 9. Check a real, non-test staff cannot see the test booking.

## 7. Decisions needed from you
1. OK to run the migration in Supabase? 2. Should staff completion also move the main booking status (picked_up / delivered)? Not done: it would message customers. 3. Staff see only jobs assigned to them individually; team/location-wide visibility not built. 4. Locality/zone: bookings store only a city and a free-text address, so grouping is by city/branch. Add structured area/zone fields? 5. Photos optional or mandatory at completion? 6. Customer OTP/acknowledgement and new-job push/WhatsApp alerts to staff not built (new live notifications need your approval). 7. Real-time GPS and a map view not built. 8. No offline queue; a failed update shows Retry and is safe to repeat. 9. Admin nav link to /admin/field-ops not added (layout file untouched); open the URL directly. The Expo admin app at bagdrop-admin-app.vercel.app does not have these screens yet.

--- 
QUALITY CHECK PASSED: See Notes
ERRORS FOUND: none in logic tests; type-check and build unconfirmed
ALTERNATIVE VERSION: Option B (separate Vercel project/subdomain) not built; same code can be deployed there later
SUGGESTED IMPROVEMENTS: structured area/zone field; staff new-job alert (needs approval); optional admin "apply to booking status" button
NEXT ACTION RECOMMENDED: run type-check, review, approve the migration, then test with a test staff account
