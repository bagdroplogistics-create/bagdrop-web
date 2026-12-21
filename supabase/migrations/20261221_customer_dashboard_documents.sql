-- Customer dashboard Phase 1 — documents, audit log, Razorpay payments. ADDITIVE ONLY.
-- NOT APPLIED. Review, then run in Supabase (preview/staging first).
-- Rollback: DROP TABLE razorpay_payments, booking_audit_log, booking_documents;
--   ALTER TABLE bookings DROP COLUMN quote_accepted_at, DROP COLUMN confirmation_override_by,
--   DROP COLUMN confirmation_override_reason; delete storage bucket 'booking-id-proofs'.

create table if not exists booking_documents (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references bookings(id) on delete cascade,
  kind             text not null check (kind in ('signed_bond','id_proof')),
  id_type          text check (id_type in ('voter_id','aadhaar','passport','pan')),
  storage_bucket   text not null,
  storage_path     text not null,
  original_name    text,
  mime_type        text,
  size_bytes       integer,
  source           text not null default 'dashboard' check (source in ('dashboard','email','whatsapp','admin')),
  status           text not null default 'received'
                   check (status in ('pending','received','under_review','verified','rejected')),
  rejection_reason text,
  uploaded_at      timestamptz not null default now(),
  reviewed_by      text,
  reviewed_at      timestamptz,
  superseded_by    uuid references booking_documents(id),
  constraint id_proof_has_type check (kind <> 'id_proof' or id_type is not null)
);
create index if not exists idx_booking_documents_booking on booking_documents(booking_id, kind);
-- Only ONE active (non-superseded) ID proof and ONE active signed bond per booking.
create unique index if not exists uq_booking_documents_active
  on booking_documents(booking_id, kind) where superseded_by is null and status <> 'rejected';

create table if not exists booking_audit_log (
  id          bigserial primary key,
  booking_id  uuid not null references bookings(id) on delete cascade,
  actor       text not null,                 -- 'customer', admin email, 'system', 'razorpay'
  action      text not null,
  from_value  text,
  to_value    text,
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_booking_audit_log_booking on booking_audit_log(booking_id, created_at desc);

create table if not exists razorpay_payments (
  id                 uuid primary key default gen_random_uuid(),
  booking_id         uuid not null references bookings(id) on delete cascade,
  quote_amount       numeric(12,2) not null,       -- quotation amount
  gateway_fee        numeric(12,2) not null default 0,  -- platform fee added for Razorpay only
  amount_charged     numeric(12,2) not null,       -- quote_amount + gateway_fee
  razorpay_order_id  text unique,
  razorpay_payment_id text unique,                 -- duplicate-payment protection
  razorpay_link_id   text unique,
  status             text not null default 'created'
                     check (status in ('created','pending','captured','failed','cancelled','refunded')),
  last_event_id      text unique,                  -- webhook idempotency
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists idx_razorpay_payments_booking on razorpay_payments(booking_id);

alter table bookings
  add column if not exists quote_accepted_at timestamptz,
  add column if not exists confirmation_override_by text,
  add column if not exists confirmation_override_reason text;

-- Private bucket for ID proofs (never public). Create in Supabase Storage UI or:
insert into storage.buckets (id, name, public) values ('booking-id-proofs','booking-id-proofs', false)
on conflict (id) do nothing;

-- Server-only access: block direct client access; the API uses the service role.
alter table booking_documents enable row level security;
alter table booking_audit_log enable row level security;
alter table razorpay_payments enable row level security;
