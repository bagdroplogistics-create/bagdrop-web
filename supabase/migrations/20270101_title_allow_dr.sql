-- Allow the title 'Dr.' everywhere a customer title is stored.
-- Run in Supabase SQL Editor BEFORE the "Dr." option goes live.
-- Only widens the allowed list (same five rules as 20260923_title_check_allow_ms.sql).
-- No customer data is changed. Safe to run more than once.
BEGIN;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_title_check;
ALTER TABLE bookings ADD  CONSTRAINT bookings_title_check CHECK (title IN ('Mr.', 'Mrs.', 'Ms.', 'Dr.', 'M/S'));

ALTER TABLE leads    DROP CONSTRAINT IF EXISTS leads_title_check;
ALTER TABLE leads    ADD  CONSTRAINT leads_title_check    CHECK (title IN ('Mr.', 'Mrs.', 'Ms.', 'Dr.', 'M/S'));

ALTER TABLE quotes   DROP CONSTRAINT IF EXISTS quotes_title_check;
ALTER TABLE quotes   ADD  CONSTRAINT quotes_title_check   CHECK (title IN ('Mr.', 'Mrs.', 'Ms.', 'Dr.', 'M/S'));

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_title_check;
ALTER TABLE invoices ADD  CONSTRAINT invoices_title_check CHECK (title IN ('Mr.', 'Mrs.', 'Ms.', 'Dr.', 'M/S'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_title_check;
ALTER TABLE payments ADD  CONSTRAINT payments_title_check CHECK (title IN ('Mr.', 'Mrs.', 'Ms.', 'Dr.', 'M/S'));

COMMIT;
