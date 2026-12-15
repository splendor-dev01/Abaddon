-- Disabled feature foundation. Do not call these functions until the host's
-- economy-revision reconciliation and authoritative gameplay are implemented.
-- A settlement and its bank entry commit in the same Postgres transaction.

alter table public.player_progress add column if not exists economy_revision bigint not null default 0;

-- A progress snapshot taken before a settlement must never overwrite its bank
-- credit. Legacy writers omit economy_revision (default 0), so after a settlement
-- they fail closed instead of silently losing the award.
create or replace function public.sniper_guard_progress_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.economy_revision < old.economy_revision then
    raise exception 'stale economy revision' using errcode = '40001';
  end if;
  return new;
end;
$$;
drop trigger if exists sniper_guard_progress_revision on public.player_progress;
create trigger sniper_guard_progress_revision before update on public.player_progress
for each row execute function public.sniper_guard_progress_revision();

create table if not exists public.sniper_contracts (
  id text primary key check (char_length(id) between 1 and 80),
  config_id text not null check (config_id in ('meridian', 'glass')),
  reward integer not null check (reward > 0),
  opened_at timestamptz not null,
  deadline timestamptz not null check (deadline > opened_at),
  winner uuid references auth.users(id),
  completed_at timestamptz,
  check ((winner is null) = (completed_at is null))
);
alter table public.sniper_contracts enable row level security;
revoke all on public.sniper_contracts from public, anon, authenticated;

create table if not exists public.sniper_awards (
  id bigint generated always as identity primary key,
  contract_id text not null unique references public.sniper_contracts(id),
  user_id uuid not null references auth.users(id),
  amount integer not null check (amount > 0),
  awarded_at timestamptz not null
);
alter table public.sniper_awards enable row level security;
revoke all on public.sniper_awards from public, anon, authenticated;

-- Called only by the authoritative host. The client never sets reward or duration.
create or replace function public.sniper_open(contract_id text, config text, starts timestamptz)
returns public.sniper_contracts language plpgsql security definer set search_path = '' as $$
declare r public.sniper_contracts; amount integer; duration_seconds integer;
begin
  case config
    when 'meridian' then amount := 250000; duration_seconds := 900;
    when 'glass' then amount := 200000; duration_seconds := 780;
    else raise exception 'unknown contract configuration';
  end case;
  if starts is null or starts > clock_timestamp() + interval '10 seconds' or starts < clock_timestamp() - interval '1 day' then
    raise exception 'invalid start time';
  end if;
  insert into public.sniper_contracts(id, config_id, reward, opened_at, deadline)
    values(contract_id, config, amount, starts, starts + make_interval(secs => duration_seconds))
    on conflict (id) do nothing;
  select * into strict r from public.sniper_contracts where id = contract_id;
  if r.config_id <> config or r.opened_at <> starts then raise exception 'contract id collision'; end if;
  return r;
end;
$$;

-- Only the host can call this after validating the shot. Row locks serialize
-- competing claims; a retry returns the already-committed result, never pays twice.
create or replace function public.sniper_settle(contract_id text, claimant uuid)
returns public.sniper_contracts language plpgsql security definer set search_path = '' as $$
declare
  c public.sniper_contracts; p public.player_progress; award_id bigint; stamp timestamptz;
  bank bigint; old_ledger jsonb; entry jsonb; new_ledger jsonb;
begin
  select * into c from public.sniper_contracts where id = contract_id for update;
  if not found then raise exception 'unknown contract'; end if;
  if c.winner is not null then return c; end if;
  stamp := clock_timestamp();
  if stamp < c.opened_at or stamp >= c.deadline then raise exception 'contract not available'; end if;
  select * into p from public.player_progress where user_id = claimant for update;
  if not found then raise exception 'account progress missing'; end if;
  if jsonb_typeof(p.stats) <> 'object' then raise exception 'invalid progress stats'; end if;
  bank := coalesce((p.stats->>'bank')::bigint, 0);
  if bank < 0 or bank + c.reward > 1000000000 then raise exception 'invalid bank balance'; end if;
  old_ledger := coalesce(p.stats->'led', '[]'::jsonb);
  if jsonb_typeof(old_ledger) <> 'array' then raise exception 'invalid bank ledger'; end if;
  insert into public.sniper_awards(contract_id, user_id, amount, awarded_at)
    values (c.id, claimant, c.reward, stamp) returning id into award_id;
  entry := jsonb_build_object('id', -award_id, 't', extract(epoch from stamp), 'a', c.reward,
    'w', 'b', 'k', 'sniper', 'd', 'Live contract: ' || c.config_id);
  select coalesce(jsonb_agg(e.value order by e.ordinality), '[]'::jsonb) into new_ledger
    from jsonb_array_elements(jsonb_build_array(entry) || old_ledger) with ordinality e(value, ordinality)
    where e.ordinality <= 25;
  update public.player_progress set
    stats = jsonb_set(jsonb_set(p.stats, '{bank}', to_jsonb(bank + c.reward), true), '{led}', new_ledger, true),
    economy_revision = p.economy_revision + 1, updated_at = stamp
    where user_id = claimant;
  update public.sniper_contracts set winner = claimant, completed_at = stamp where id = c.id returning * into c;
  return c;
end;
$$;
revoke all on function public.sniper_open(text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.sniper_settle(text, uuid) from public, anon, authenticated;
grant execute on function public.sniper_open(text, text, timestamptz) to service_role;
grant execute on function public.sniper_settle(text, uuid) to service_role;
