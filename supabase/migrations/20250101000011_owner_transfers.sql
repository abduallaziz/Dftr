-- Owner transfers: money the owner already moved from the business to his own account.
-- A transfer is NOT an expense and never changes income, expenses or the overall net:
-- it only lowers the balance still held in its source account (cash or card network).
create table public.owner_transfers (
  id             bigint generated always as identity primary key,
  source         text not null check (source in ('cash', 'card')),
  amount         numeric(12,2) not null check (amount > 0 and amount <= 100000000),
  transferred_at timestamptz not null default now(),
  reference      text check (reference is null or char_length(reference) between 1 and 60),
  note           text check (note is null or char_length(note) between 1 and 200),
  -- Client-generated key: a double tap / resent request cannot register the transfer twice.
  client_key     uuid not null unique,
  created_by     text not null default 'owner',
  created_at     timestamptz not null default now()
);
alter table public.owner_transfers enable row level security;
revoke all on public.owner_transfers from anon, authenticated;
grant select, insert, delete on public.owner_transfers to service_role;

-- Opening balances of the two accounts (what was held before the first recorded day). Default 0.
insert into public.app_settings (key, value) values ('opening_cash', '0'::jsonb), ('opening_card', '0'::jsonb)
on conflict (key) do nothing;

-- Book balance of both accounts up to a business date (null = everything recorded so far):
--   opening balance + income - expenses paid from the account - transfers out.
create or replace function public.account_balances(p_upto date default null) returns jsonb
language sql stable set search_path = public as $$
  with inc as (
    select coalesce(sum(cash), 0) as c, coalesce(sum(mada + visa + mastercard), 0) as n
    from public.daily_reports where p_upto is null or report_date <= p_upto
  ), ex as (
    select coalesce(sum(amount) filter (where payment_method = 'cash'), 0) as c,
           coalesce(sum(amount) filter (where payment_method = 'card'), 0) as n
    from public.expenses where p_upto is null or report_date <= p_upto
  ), tr as (
    select coalesce(sum(amount) filter (where source = 'cash'), 0) as c,
           coalesce(sum(amount) filter (where source = 'card'), 0) as n
    from public.owner_transfers
    where p_upto is null or (transferred_at at time zone 'Asia/Riyadh')::date <= p_upto
  ), op as (
    select coalesce((select (value #>> '{}')::numeric from public.app_settings where key = 'opening_cash'), 0) as c,
           coalesce((select (value #>> '{}')::numeric from public.app_settings where key = 'opening_card'), 0) as n
  )
  select jsonb_build_object(
    'cash', op.c + inc.c - ex.c - tr.c,
    'card', op.n + inc.n - ex.n - tr.n,
    'transferred_cash', tr.c,
    'transferred_card', tr.n
  ) from inc, ex, tr, op;
$$;

-- Internal: validate against the live balance and insert + audit. Callers hold the advisory lock.
create or replace function public._insert_transfer(p_source text, p_amount numeric, p_at timestamptz, p_ref text, p_note text, p_key uuid)
returns jsonb language plpgsql set search_path = public as $$
declare existing public.owner_transfers; bal numeric; r public.owner_transfers;
begin
  select * into existing from public.owner_transfers where client_key = p_key;
  if found then
    return jsonb_build_object('transfer', to_jsonb(existing), 'duplicate', true);
  end if;
  if p_source not in ('cash', 'card') then raise exception 'invalid_transfer'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'invalid_transfer'; end if;
  if p_at > now() + interval '1 day' then raise exception 'invalid_transfer'; end if;
  bal := (public.account_balances(null) ->> p_source)::numeric;
  if p_amount > bal then raise exception 'insufficient_balance'; end if;
  insert into public.owner_transfers (source, amount, transferred_at, reference, note, client_key)
  values (p_source, p_amount, coalesce(p_at, now()), nullif(btrim(p_ref), ''), nullif(btrim(p_note), ''), p_key)
  returning * into r;
  insert into public.audit_log (action, table_name, record_key, before, after)
  values ('insert', 'owner_transfers', r.id::text, null, to_jsonb(r));
  return jsonb_build_object('transfer', to_jsonb(r), 'duplicate', false, 'balance_after', bal - p_amount);
end $$;

create or replace function public.record_transfer(p_source text, p_amount numeric, p_at timestamptz, p_ref text, p_note text, p_key uuid)
returns jsonb language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('owner_transfers'));
  return public._insert_transfer(p_source, p_amount, p_at, p_ref, p_note, p_key);
end $$;

-- Transfer everything still held in both accounts, atomically (one transaction, both or none).
create or replace function public.record_transfer_all(p_at timestamptz, p_ref text, p_note text, p_key_cash uuid, p_key_card uuid)
returns jsonb language plpgsql set search_path = public as $$
declare b jsonb; out jsonb := '[]'::jsonb; c numeric; n numeric;
begin
  perform pg_advisory_xact_lock(hashtext('owner_transfers'));
  b := public.account_balances(null);
  c := (b ->> 'cash')::numeric; n := (b ->> 'card')::numeric;
  if c > 0 then out := out || public._insert_transfer('cash', c, p_at, p_ref, p_note, p_key_cash); end if;
  if n > 0 then out := out || public._insert_transfer('card', n, p_at, p_ref, p_note, p_key_card); end if;
  if jsonb_array_length(out) = 0 then raise exception 'insufficient_balance'; end if;
  return out;
end $$;

revoke all on function public.account_balances(date) from public, anon, authenticated;
revoke all on function public._insert_transfer(text, numeric, timestamptz, text, text, uuid) from public, anon, authenticated;
revoke all on function public.record_transfer(text, numeric, timestamptz, text, text, uuid) from public, anon, authenticated;
revoke all on function public.record_transfer_all(timestamptz, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.account_balances(date) to service_role;
grant execute on function public._insert_transfer(text, numeric, timestamptz, text, text, uuid) to service_role;
grant execute on function public.record_transfer(text, numeric, timestamptz, text, text, uuid) to service_role;
grant execute on function public.record_transfer_all(timestamptz, text, text, uuid, uuid) to service_role;
