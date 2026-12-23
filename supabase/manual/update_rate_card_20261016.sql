-- BAGDROP rate card (16-Oct-2026) -> route_pricing. Prices are BEFORE 5% GST.
-- Run manually in the Supabase SQL editor, in order. Step 0 first, then STEP 1 to review, then the updates.
--   base_price   = total for up to 2 bags (and for 1 bag where no separate 1-bag price exists)
--   one_bag_price= separate 1-bag price (Gujarat<->Delhi, Mumbai->Goa only)
--   per_bag_rate = each bag beyond 2

-- STEP 0: add the new column (also in supabase/migrations/20261223_route_one_bag_price.sql)
alter table route_pricing add column if not exists one_bag_price numeric(10,2);

-- STEP 1: look at the current rows (read-only) — check the city spellings match the patterns below
select id, from_city, to_city, base_price, one_bag_price, per_bag_rate, is_active from route_pricing order by from_city, to_city;

-- STEP 2: Gujarat <-> Mumbai (2 bags fixed price, Rs 1,500 per extra bag, no 1-bag price)
update route_pricing set base_price = 5000, per_bag_rate = 1500, one_bag_price = null
where ((from_city ilike '%baroda%' or from_city ilike '%vadodara%') and to_city ilike '%mumbai%')
   or ((to_city ilike '%baroda%'   or to_city ilike '%vadodara%')   and from_city ilike '%mumbai%');

update route_pricing set base_price = 6000, per_bag_rate = 1500, one_bag_price = null
where (from_city ilike '%ahmedabad%' and to_city ilike '%mumbai%') or (to_city ilike '%ahmedabad%' and from_city ilike '%mumbai%')
   or (from_city ilike '%nadiad%'    and to_city ilike '%mumbai%') or (to_city ilike '%nadiad%'    and from_city ilike '%mumbai%')
   or (from_city ilike '%anand%'     and to_city ilike '%mumbai%') or (to_city ilike '%anand%'     and from_city ilike '%mumbai%');

-- STEP 3: Gujarat <-> Delhi (separate 1-bag, 2-bag, extra-bag prices)
update route_pricing set one_bag_price = 6500, base_price = 10500, per_bag_rate = 4000
where ((from_city ilike '%baroda%' or from_city ilike '%vadodara%') and to_city ilike '%delhi%')
   or ((to_city ilike '%baroda%'   or to_city ilike '%vadodara%')   and from_city ilike '%delhi%');

update route_pricing set one_bag_price = 7000, base_price = 11000, per_bag_rate = 4000
where (from_city ilike '%ahmedabad%' and to_city ilike '%delhi%') or (to_city ilike '%ahmedabad%' and from_city ilike '%delhi%');

-- STEP 4: Mumbai -> Goa. The card has TWO Goa prices, but "Goa Airport" and "North Goa" both reduce to the city "goa",
-- so the system can only hold one Mumbai->Goa price. Run ONE of these after you decide which one auto-quotes:
-- Non-airport (North Goa):
--   update route_pricing set one_bag_price = 3900, base_price = 5900, per_bag_rate = 2000 where from_city ilike '%mumbai%' and to_city ilike '%goa%';
-- Goa Airport:
--   update route_pricing set one_bag_price = 4500, base_price = 7000, per_bag_rate = 2500 where from_city ilike '%mumbai%' and to_city ilike '%goa%';

-- STEP 5 (safety): the card's "bulk" rates for 4+ bags are NOT automated, so only auto-send up to 3 bags.
-- 4+ bag inquiries still get a quote created, but it waits for you to review and send.
update settings set value = '3' where key = 'auto_send_max_bags';   -- if no row exists: insert into settings (key, value) values ('auto_send_max_bags', '3');

-- STEP 6: re-check
select from_city, to_city, one_bag_price, base_price, per_bag_rate from route_pricing
where from_city ilike any (array['%baroda%','%vadodara%','%ahmedabad%','%nadiad%','%anand%','%mumbai%']) order by from_city, to_city;

-- =====================================================================
-- STEP 4 (FINAL): Mumbai -> Goa as TWO separate routes (code now keeps "Goa Airport" distinct from "Goa").
-- 'goa' row = North Goa (Non-Airport). 'goa airport' row = Goa Airport. Run both:
update route_pricing set one_bag_price = 3900, base_price = 5900, per_bag_rate = 2000
where from_city ilike '%mumbai%' and to_city ilike 'goa';

insert into route_pricing (from_city, to_city, one_bag_price, base_price, per_bag_rate)
values ('mumbai', 'goa airport', 4500, 7000, 2500);

-- Ahmedabad <-> Delhi
insert into route_pricing (from_city, to_city, one_bag_price, base_price, per_bag_rate)
values ('ahmedabad', 'delhi', 7000, 11000, 4000);
