-- BAGDROP rate chart, effective 01-Jan-2027 -> route_pricing. Prices are BEFORE 5% GST.
-- Run in the Supabase SQL editor AFTER the matching website code is live. Safe to run twice.
-- Only the 14 routes on the chart change. Existing quotes, bookings and other routes are not touched.
-- One single block: everything is applied, or nothing is.
do $rate$
begin

-- Copy of the old prices, kept once.
create table if not exists route_pricing_backup_20270102 as select * from route_pricing;
alter table route_pricing_backup_20270102 enable row level security;

alter table route_pricing add column if not exists one_bag_price numeric(10,2);
alter table route_pricing add column if not exists bulk_rate     numeric(10,2); -- price of EVERY bag once bulk_min_bags is reached
alter table route_pricing add column if not exists bulk_min_bags int;
alter table route_pricing add column if not exists one_way       boolean not null default false;

drop table if exists pg_temp.chart;
drop table if exists pg_temp.keyed;
create temp table chart (a text, b text, one numeric, two numeric, extra numeric, bulk numeric, minb int, oneway boolean) on commit drop;
insert into chart values
  ('vadodara',  'mumbai',      null,  5000, 1800, 1800, 6,    false),
  ('ahmedabad', 'mumbai',      null,  6000, 1800, 1800, 6,    false),
  ('nadiad',    'mumbai',      null,  6000, 1800, 1800, 6,    false),
  ('anand',     'mumbai',      null,  6000, 1800, 1800, 6,    false),
  ('vadodara',  'delhi',       8000, 10000, 5000, 4000, 4,    false),
  ('ahmedabad', 'delhi',       8000, 10000, 5000, 4000, 4,    false),
  ('vadodara',  'hyderabad',   6500, 10000, 4000, null, null, false),
  ('ahmedabad', 'hyderabad',   7500, 10000, 4000, null, null, false),
  ('vadodara',  'bangalore',   6500, 10000, 4000, null, null, false),
  ('ahmedabad', 'bangalore',   7500, 10000, 4000, null, null, false),
  ('mumbai',    'hyderabad',   7500, 10000, 4000, null, null, false),
  ('mumbai',    'bangalore',   7500, 10000, 4000, null, null, false),
  ('mumbai',    'goa',         6000,  7500, 2000, null, null, true),   -- North Goa (Non-Airport)
  ('mumbai',    'goa airport', 6000,  7500, 2500, null, null, true);

-- Same city under any saved spelling (Baroda = Vadodara, Bengaluru = Bangalore, "Delhi Airport (T3)" = Delhi).
create temp table keyed on commit drop as
select id, from_city, to_city,
  (select case k when 'baroda' then 'vadodara' when 'bengaluru' then 'bangalore' when 'bombay' then 'mumbai' when 'newdelhi' then 'delhi' when 'northgoa' then 'goa' when 'goaairport' then 'goa airport' else k end
     from (select regexp_replace(case when from_city ~* 'goa' then lower(from_city) else regexp_replace(lower(from_city), '\([^)]*\)|airport|\mt[123]\M', '', 'g') end, '\s', '', 'g') k) x) a,
  (select case k when 'baroda' then 'vadodara' when 'bengaluru' then 'bangalore' when 'bombay' then 'mumbai' when 'newdelhi' then 'delhi' when 'northgoa' then 'goa' when 'goaairport' then 'goa airport' else k end
     from (select regexp_replace(case when to_city ~* 'goa' then lower(to_city) else regexp_replace(lower(to_city), '\([^)]*\)|airport|\mt[123]\M', '', 'g') end, '\s', '', 'g') k) x) b
from route_pricing;

update route_pricing r
set one_bag_price = c.one, base_price = c.two, per_bag_rate = c.extra, bulk_rate = c.bulk, bulk_min_bags = c.minb, is_active = true,
    one_way = false
from keyed k join chart c on not c.oneway and ((k.a = c.a and k.b = c.b) or (k.a = c.b and k.b = c.a))
where r.id = k.id;

-- Goa is one way (Mumbai -> Goa). A row saved as Goa -> Mumbai is switched off: return rates are on request.
update route_pricing r
set one_bag_price = c.one, base_price = c.two, per_bag_rate = c.extra, bulk_rate = null, bulk_min_bags = null, is_active = true, one_way = true
from keyed k join chart c on c.oneway and k.a = c.a and k.b = c.b
where r.id = k.id;
update route_pricing r set is_active = false
from keyed k join chart c on c.oneway and k.a = c.b and k.b = c.a
where r.id = k.id;

insert into route_pricing (from_city, to_city, one_bag_price, base_price, per_bag_rate, bulk_rate, bulk_min_bags, one_way)
select c.a, c.b, c.one, c.two, c.extra, c.bulk, c.minb, c.oneway from chart c
where not exists (select 1 from keyed k where (k.a = c.a and k.b = c.b) or (not c.oneway and k.a = c.b and k.b = c.a));

end
$rate$;

-- RESULT 1: check these against the chart.
select from_city, to_city, one_bag_price as "1 bag", base_price as "2 bags", per_bag_rate as "each extra",
       bulk_rate as "bulk / bag", bulk_min_bags as "bulk from", one_way, is_active
from route_pricing order by from_city, to_city;
