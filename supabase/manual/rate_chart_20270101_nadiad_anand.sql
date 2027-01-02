-- Rate chart 01-Jan-2027, term 3: "Nadiad and Anand bookings are charged at Ahmedabad rates."
-- Adds Nadiad and Anand for Delhi, Hyderabad and Bengaluru, and corrects two local entries. Safe to run twice.
insert into route_pricing (from_city, to_city, one_bag_price, base_price, per_bag_rate, bulk_rate, bulk_min_bags, one_way, is_active) values
  ('nadiad', 'delhi',     8000, 10000, 5000, 4000, 4,    false, true),
  ('anand',  'delhi',     8000, 10000, 5000, 4000, 4,    false, true),
  ('nadiad', 'hyderabad', 7500, 10000, 4000, null, null, false, true),
  ('anand',  'hyderabad', 7500, 10000, 4000, null, null, false, true),
  ('nadiad', 'bangalore', 7500, 10000, 4000, null, null, false, true),
  ('anand',  'bangalore', 7500, 10000, 4000, null, null, false, true)
on conflict (from_city, to_city) do update set one_bag_price = excluded.one_bag_price, base_price = excluded.base_price,
  per_bag_rate = excluded.per_bag_rate, bulk_rate = excluded.bulk_rate, bulk_min_bags = excluded.bulk_min_bags, one_way = false, is_active = true;

-- Vadtal is in Anand; Thaltej is in Ahmedabad: same rates as their city.
update route_pricing set one_bag_price = null, base_price = 6000, per_bag_rate = 1800, bulk_rate = 1800, bulk_min_bags = 6
where from_city = 'mumbai airport' and to_city = 'vadtal, anand';
update route_pricing set one_bag_price = 7500, base_price = 10000, per_bag_rate = 4000
where from_city = 'thaltej ahmedabad' and to_city = 'bangalore';

-- Send quotes for the six new routes automatically too (within the same bag limit).
update settings s set value = s.value || ', ' || n.list
from (select string_agg(r, ', ' order by o) list
  from unnest(array['Nadiad>Delhi','Anand>Delhi','Nadiad>Hyderabad','Anand>Hyderabad','Nadiad>Bangalore','Anand>Bangalore']) with ordinality t(r, o)
  where not exists (select 1 from settings x, unnest(string_to_array(x.value, ',')) e
    where x.key = 'auto_send_routes' and lower(replace(e, ' ', '')) = lower(r))) n
where s.key = 'auto_send_routes' and n.list is not null;

select from_city, to_city, one_bag_price as "1 bag", base_price as "2 bags", per_bag_rate as "each extra", bulk_rate as "bulk / bag", bulk_min_bags as "bulk from"
from route_pricing where from_city in ('nadiad', 'anand', 'thaltej ahmedabad') or to_city = 'vadtal, anand' order by from_city, to_city;
