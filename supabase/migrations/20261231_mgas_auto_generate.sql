-- MGAS: automatic code generation 24 hours after booking confirmation.
-- NOT RUN AUTOMATICALLY. Review, then run in the Supabase SQL editor. Safe to re-run.
-- Confirmation = the booking first reaching 'payment_received' (from bookings.status_history).
-- Generation is OFF until settings.mgas_autogen = 'on' AND the series (prefix + next
-- number) is set by the founder. Nothing here changes or deletes existing rows, codes or history.

-- 1. mgas_requests: confirmation / generation / delivery tracking (separate statuses)
alter table mgas_requests add column if not exists confirmed_at     timestamptz;   -- first time booking reached payment_received (UTC)
alter table mgas_requests add column if not exists generate_at      timestamptz;   -- confirmed_at + 24h
alter table mgas_requests add column if not exists gen_status       text not null default 'legacy';
  -- legacy (old date-based rows) | scheduled | review (no confirmation time) | generated | cancelled
alter table mgas_requests add column if not exists generated_at     timestamptz;
alter table mgas_requests add column if not exists generated_by     text;          -- 'system' or admin role
alter table mgas_requests add column if not exists wa_status        text not null default 'not_sent';
  -- not_sent | sent | failed | manual_pending | manual_sent
alter table mgas_requests add column if not exists wa_method        text;          -- automatic | manual
alter table mgas_requests add column if not exists wa_provider_id   text;
alter table mgas_requests add column if not exists wa_sent_at       timestamptz;
alter table mgas_requests add column if not exists wa_attempts      int  not null default 0;
alter table mgas_requests add column if not exists wa_error         text;
alter table mgas_requests add column if not exists sheet_status     text not null default 'pending';  -- pending | filled | failed | cancelled
alter table mgas_requests add column if not exists sheet_error      text;
create index if not exists mgas_requests_gen_idx on mgas_requests (gen_status, generate_at);

-- 2. Series settings (all OFF/empty: nothing is generated until set)
-- Founder 2026-12-31: last confirmed inquiry code is MG451, so continue from MG452.
insert into settings (key, value) values
  ('mgas_autogen', 'off'),          -- 'on' to allow generation (founder switches on after approval)
  ('mgas_code_prefix', 'MG'),
  ('mgas_code_next', '452'),        -- next number to issue
  ('mgas_code_width', '0'),         -- zero padding width (0 = none)
  ('mgas_code_max', '534'),         -- last number MGAS has issued to Bagdrop (block MG435-MG534); NEVER exceed
  ('mgas_golive_at', '2026-12-30T18:30:00Z'),  -- only bookings confirmed at/after this moment (= 31 Dec 2026 00:00 IST)
  ('mgas_customer_template', 'bagdrop_mgas_code_customer_v5')  -- approved customer WhatsApp template name
on conflict (key) do nothing;

-- 3. Atomic, duplicate-proof allocation: one booking -> one block of codes
create or replace function mgas_allocate_codes(p_request_id uuid, p_count int, p_actor text)
returns text[] language plpgsql as $$
declare
  v_mode text; v_prefix text; v_next text; v_width int;
  v_n bigint; v_codes text[] := '{}'; i int; v_row mgas_requests%rowtype; v_max bigint;
begin
  if p_count is null or p_count < 1 or p_count > 100 then raise exception 'invalid code count'; end if;
  -- Serialise all allocations on the settings row (no two workers can take the same number).
  perform 1 from settings where key = 'mgas_code_next' for update;
  select value into v_mode   from settings where key = 'mgas_autogen';
  select value into v_prefix from settings where key = 'mgas_code_prefix';
  select value into v_next   from settings where key = 'mgas_code_next';
  select coalesce(nullif(value,'')::int, 0) into v_width from settings where key = 'mgas_code_width';
  if v_mode is distinct from 'on' then raise exception 'MGAS generation is off'; end if;
  if coalesce(v_prefix,'') = '' or coalesce(v_next,'') !~ '^[0-9]+$' then raise exception 'MGAS series not configured'; end if;

  select * into v_row from mgas_requests where id = p_request_id for update;
  if not found then raise exception 'request not found'; end if;
  if v_row.gen_status <> 'scheduled' then raise exception 'request not schedulable (%)', v_row.gen_status; end if;
  if coalesce(array_length(v_row.codes,1),0) > 0 then raise exception 'codes already issued'; end if;
  if v_row.generate_at is null or v_row.generate_at > now() then raise exception 'not yet due'; end if;

  v_n := v_next::bigint;
  select nullif(value,'')::bigint into v_max from settings where key = 'mgas_code_max';
  if v_max is not null and v_n + p_count - 1 > v_max then raise exception 'series exhausted: block ends at %', v_max; end if;
  -- Safety: never issue a number at or below one already recorded on any request.
  if exists (
    select 1 from mgas_requests r, unnest(r.codes) c
    where c ~ ('^' || v_prefix || '[0-9]+$')
      and substring(c from char_length(v_prefix) + 1)::bigint >= v_n
  ) then raise exception 'series conflict: a code >= next number already exists'; end if;
  for i in 0 .. p_count - 1 loop
    -- lpad(x, 0, ..) returns '' in Postgres, so only pad when a width is set.
    v_codes := v_codes || (v_prefix || case when v_width > 0 then lpad((v_n + i)::text, v_width, '0') else (v_n + i)::text end);
  end loop;
  update settings set value = (v_n + p_count)::text where key = 'mgas_code_next';
  update mgas_requests set codes = v_codes, codes_status = 'verified', gen_status = 'generated',
    generated_at = now(), generated_by = p_actor, updated_at = now() where id = p_request_id;
  insert into mgas_audit (request_id, booking_id, action, actor, detail)
    values (p_request_id, v_row.booking_id, 'code_generated', p_actor, jsonb_build_object('codes', v_codes));
  return v_codes;
end $$;
revoke all on function mgas_allocate_codes(uuid,int,text) from public, anon, authenticated;

-- 4. Indemnity bond: separate receipt tracking (does NOT affect MGAS)
alter table indemnity_bonds add column if not exists received_source text;      -- email | whatsapp | dashboard | other
alter table indemnity_bonds add column if not exists received_by     text;
alter table indemnity_bonds add column if not exists received_at     timestamptz;
alter table indemnity_bonds add column if not exists admin_remark    text;
