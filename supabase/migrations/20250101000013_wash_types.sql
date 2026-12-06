-- The camera counter splits every car by wash type (full / exterior / interior / bestum) and size, and may leave notes.
-- breakdown: {"full":{"large":n,"small":n}, "exterior":{...}, "interior":{...}, "bestum":{...}}. The Edge Function derives
-- large_cars, small_cars and total_cars from it, so every existing report keeps reading total_cars unchanged.
-- Rows recorded before this migration (and totals edited by the owner) have NULL breakdown and NULL notes.
alter table public.daily_totals add column if not exists breakdown jsonb;
alter table public.daily_totals add column if not exists count_notes text[] not null default '{}';
alter table public.daily_totals add constraint daily_totals_breakdown_shape
  check (breakdown is null or (jsonb_typeof(breakdown) = 'object' and large_cars is not null and small_cars is not null));
alter table public.daily_totals add constraint daily_totals_notes_limit
  check (cardinality(count_notes) <= 30);
