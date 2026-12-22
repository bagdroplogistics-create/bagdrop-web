-- ============================================================
-- BAGDROP — Field Ops Portal (pickup & delivery team)  — NOT YET RUN
-- Do NOT run in production until approved. Purely additive: no existing
-- column, row or policy is changed. Safe to run whether or not the earlier
-- draft 20261222_staff_portal_foundation.sql was run (everything is
-- IF NOT EXISTS). Rollback notes at the bottom.
--
-- What this adds
--  1. staff_members      one row per field employee (own Supabase login)
--  2. bookings           who does the pickup / who does the delivery, and the
--                        field status of each leg. The booking's MAIN status,
--                        payment, quote and confirmation fields are untouched.
--  3. field_job_events   append-only history of every field status change
--                        (who, when, from -> to, remarks, bag count, photos)
--  4. staff_activity_log login / logout trail
--  5. private storage bucket for pickup/delivery photos
-- All tables are server-only (RLS on, no policies): the browser can never
-- read or write them directly, only the authorised API routes can.
-- ============================================================

-- 1. Staff ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff_members (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id  uuid UNIQUE,
  full_name     text NOT NULL,
  phone         text,
  role          text NOT NULL DEFAULT 'pickup_delivery'
                CHECK (role IN ('pickup_delivery')),
  active        boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE staff_members ADD COLUMN IF NOT EXISTS email   text;
-- Test accounts only ever see is_test bookings; real accounts never see them.
ALTER TABLE staff_members ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
-- Team-wide visibility: sees every confirmed pickup/delivery (can update own or unassigned jobs only).
ALTER TABLE staff_members ADD COLUMN IF NOT EXISTS sees_all boolean NOT NULL DEFAULT false;
ALTER TABLE staff_members ENABLE ROW LEVEL SECURITY;

-- 2. Bookings: separate owner + field status for each leg -------------------
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_staff_id   uuid REFERENCES staff_members(id) ON DELETE SET NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS delivery_staff_id uuid REFERENCES staff_members(id) ON DELETE SET NULL;

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_job_status text
  CHECK (pickup_job_status IN (
    'assigned','accepted','on_the_way','reached_pickup','pickup_in_progress',
    'pickup_completed','pickup_failed','rescheduled_issue'));
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS delivery_job_status text
  CHECK (delivery_job_status IN (
    'assigned','accepted','on_the_way','reached_delivery','delivery_in_progress',
    'delivery_completed','delivery_failed','rescheduled_issue'));

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_job_updated_at   timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS delivery_job_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_bookings_pickup_staff_date
  ON bookings (pickup_staff_id, pickup_date)     WHERE pickup_staff_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_delivery_staff_date
  ON bookings (delivery_staff_id, delivery_date) WHERE delivery_staff_id IS NOT NULL;

-- 3. Append-only field history --------------------------------------------
CREATE TABLE IF NOT EXISTS field_job_events (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id        uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  job_type          text NOT NULL CHECK (job_type IN ('pickup','delivery')),
  staff_id          uuid REFERENCES staff_members(id) ON DELETE SET NULL,
  actor             text NOT NULL,                  -- 'staff:<name>' or 'admin'
  from_status       text,
  to_status         text NOT NULL,
  remarks           text,
  bags_count        integer,
  bags_mismatch     boolean NOT NULL DEFAULT false, -- counted bags differ from booked bags
  evidence_paths    text[] NOT NULL DEFAULT '{}',   -- private bucket paths, never URLs
  client_request_id text,                           -- makes retries on bad networks idempotent
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_field_job_events_request
  ON field_job_events (client_request_id) WHERE client_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_field_job_events_booking ON field_job_events (booking_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_field_job_events_staff   ON field_job_events (staff_id, created_at DESC);
ALTER TABLE field_job_events ENABLE ROW LEVEL SECURITY;

-- 4. Login / logout trail ---------------------------------------------------
CREATE TABLE IF NOT EXISTS staff_activity_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id   uuid REFERENCES staff_members(id) ON DELETE CASCADE,
  action     text NOT NULL,                         -- login | logout | denied
  ip         text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_activity_staff ON staff_activity_log (staff_id, created_at DESC);
ALTER TABLE staff_activity_log ENABLE ROW LEVEL SECURITY;

-- 5. Private evidence bucket (photos). Not public; admin reads via short-lived signed URLs.
INSERT INTO storage.buckets (id, name, public)
VALUES ('field-job-evidence', 'field-job-evidence', false)
ON CONFLICT (id) DO NOTHING;

-- Verify
SELECT table_name FROM information_schema.tables
 WHERE table_name IN ('staff_members','field_job_events','staff_activity_log') ORDER BY 1;
SELECT column_name FROM information_schema.columns
 WHERE table_name = 'bookings'
   AND column_name IN ('pickup_staff_id','delivery_staff_id','pickup_job_status',
                       'delivery_job_status','pickup_job_updated_at','delivery_job_updated_at')
 ORDER BY 1;

-- ROLLBACK (only if ever needed; nothing else depends on these):
--   DROP TABLE IF EXISTS field_job_events, staff_activity_log;
--   ALTER TABLE bookings DROP COLUMN IF EXISTS pickup_staff_id, DROP COLUMN IF EXISTS delivery_staff_id,
--     DROP COLUMN IF EXISTS pickup_job_status, DROP COLUMN IF EXISTS delivery_job_status,
--     DROP COLUMN IF EXISTS pickup_job_updated_at, DROP COLUMN IF EXISTS delivery_job_updated_at;
--   DROP TABLE IF EXISTS staff_members;
--   DELETE FROM storage.buckets WHERE id = 'field-job-evidence';  -- after emptying it
