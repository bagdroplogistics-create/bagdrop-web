-- Lets every route on the 01-Jan-2027 rate chart be AUTO-SENT to customers (website inquiries only).
-- Run only after checking the prices from rate_chart_20270101.sql. Routes already in the list stay. Safe to run twice.
-- Does not switch auto-send on or off, and does not change the bag limit.
insert into settings (key, value) values ('auto_send_routes', '') on conflict (key) do nothing;
update settings s
set value = concat_ws(', ', nullif(trim(s.value), ''), n.list)
from (
  select string_agg(r, ', ' order by o) as list
  from unnest(array['Vadodara>Mumbai','Ahmedabad>Mumbai','Nadiad>Mumbai','Anand>Mumbai','Vadodara>Delhi','Ahmedabad>Delhi',
    'Vadodara>Hyderabad','Ahmedabad>Hyderabad','Vadodara>Bangalore','Ahmedabad>Bangalore','Mumbai>Hyderabad','Mumbai>Bangalore',
    'Mumbai>Goa','Mumbai>Goa Airport']) with ordinality t(r, o)
  where not exists (
    select 1 from settings x, unnest(string_to_array(x.value, ',')) e
    where x.key = 'auto_send_routes' and lower(replace(e, ' ', '')) = lower(replace(r, ' ', '')))
) n
where s.key = 'auto_send_routes' and n.list is not null;

select key, value from settings where key in ('auto_send_known_route_quote', 'auto_send_routes', 'auto_send_max_bags', 'per_bag_routes') order by key;
