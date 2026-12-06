-- The camera counter now records large and small cars separately. total_cars stays the single number every report uses
-- (it equals large + small whenever the split exists). Old rows and owner-edited totals have no split (NULL).
alter table public.daily_totals add column large_cars integer check (large_cars between 0 and 10000);
alter table public.daily_totals add column small_cars integer check (small_cars between 0 and 10000);
alter table public.daily_totals add constraint daily_totals_split_sum
  check ((large_cars is null and small_cars is null) or (large_cars is not null and small_cars is not null and large_cars + small_cars = total_cars));
