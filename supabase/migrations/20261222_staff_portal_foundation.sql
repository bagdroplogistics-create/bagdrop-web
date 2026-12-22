-- ============================================================
-- BAGDROP — Field staff portal: foundation (PHASE 1, NOT YET RUN)
-- Do NOT run in production until approved. Review first.
--
-- 1. staff_members: one row per pickup/delivery staff member.
--    auth_user_id stays NULL until the per-person login is built
--    (phase 2). Nothing reads this table yet.
-- 2. bookings: link each booking to an assigned staff member and
--    keep field steps in their own columns, so the booking's main
--    status is never touched by field work.
-- ============================================================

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

-- Server-side access only (service role). Block direct client access.
ALTER TABLE staff_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS assigned_staff_id uuid
  REFERENCES staff_members(id) ON DELETE SET NULL;

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_job_status text
  CHECK (pickup_job_status IN (
    'assigned','accepted','on_the_way','reached_pickup','pickup_in_progress',
    'pickup_completed','pickup_failed','rescheduled_issue'));

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS delivery_job_status text
  CHECK (delivery_job_status IN (
    'assigned','accepted','on_the_way','reached_delivery','delivery_in_progress',
    'delivery_completed','delivery_failed','rescheduled_issue'));

CREATE INDEX IF NOT EXISTS idx_bookings_assigned_staff ON bookings (assigned_staff_id);

-- Verify
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'bookings'
  AND column_name IN ('assigned_staff_id', 'pickup_job_status', 'delivery_job_status')
ORDER BY column_name;
