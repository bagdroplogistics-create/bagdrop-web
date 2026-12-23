-- Rate card (16-Oct-2026): some routes have a separate 1-bag price (Gujarat<->Delhi, Mumbai->Goa).
-- Nullable: routes without it keep the existing "base_price covers up to 2 bags" rule.
-- Safe to run more than once. Run manually in the Supabase SQL editor (not auto-applied).
alter table route_pricing add column if not exists one_bag_price numeric(10,2);
