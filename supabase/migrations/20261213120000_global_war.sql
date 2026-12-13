-- ABADDON Global Conflict: the war score that never resets, and the world's history.
-- Safe to run again.
--
-- Who can do what:
--   anyone (anon, authenticated): read the score and the history (both public, nothing personal beyond the in-game
--   names of players who took part in an operation).
--   the City War server (Cloudflare Durable Object, secret key): adds to the score and writes history, only through
--   war_commit(). Nobody can lower a total: a trigger refuses it, even for the server.
-- Low frequency only: the server commits at most every 10 s while people play (positions and fights never come here).

create table if not exists public.world_war (
  id text primary key,
  h bigint not null default 0 check (h >= 0),
  v bigint not null default 0 check (v >= 0),
  ops_h bigint not null default 0,
  ops_v bigint not null default 0,
  arrests bigint not null default 0,
  escapes bigint not null default 0,
  flips_h bigint not null default 0,
  flips_v bigint not null default 0,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.world_war enable row level security;
revoke all on public.world_war from anon, authenticated;
grant select on public.world_war to anon, authenticated;
drop policy if exists "world_war: public read" on public.world_war;
create policy "world_war: public read" on public.world_war for select to anon, authenticated using (true);
insert into public.world_war (id) values ('world') on conflict (id) do nothing;

create or replace function public.world_war_only_up() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.h < old.h or new.v < old.v or new.ops_h < old.ops_h or new.ops_v < old.ops_v or new.arrests < old.arrests
     or new.escapes < old.escapes or new.flips_h < old.flips_h or new.flips_v < old.flips_v
     or new.started_at <> old.started_at then
    raise exception 'the global war never goes back';
  end if;
  return new;
end;
$$;
drop trigger if exists world_war_only_up on public.world_war;
create trigger world_war_only_up before update on public.world_war for each row execute function public.world_war_only_up();
create or replace function public.world_war_no_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'the global war never resets';
end;
$$;
drop trigger if exists world_war_no_delete on public.world_war;
create trigger world_war_no_delete before delete on public.world_war for each row execute function public.world_war_no_delete();

create table if not exists public.world_history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('operation', 'district', 'milestone')),
  side text not null default '' check (side in ('', 'h', 'v')),
  title text not null check (char_length(title) between 1 and 160),
  detail text not null default '' check (char_length(detail) <= 400),
  district text not null default 'Midtown' check (char_length(district) <= 40),
  points integer not null default 0 check (points between 0 and 1000)
);
create index if not exists world_history_at on public.world_history (at desc);
alter table public.world_history enable row level security;
revoke all on public.world_history from anon, authenticated;
grant select on public.world_history to anon, authenticated;
drop policy if exists "world_history: public read" on public.world_history;
create policy "world_history: public read" on public.world_history for select to anon, authenticated using (true);

-- The server's one way in: add what happened since its last commit, record the new history, get the totals back.
-- Each addition is checked (no negatives, no absurd amounts in one commit) so even a misbehaving server cannot
-- rewrite the war.
create or replace function public.war_commit(d jsonb, rows jsonb) returns public.world_war
language plpgsql security definer set search_path = '' as $$
declare
  r public.world_war;
  x jsonb;
  k text;
begin
  foreach k in array array['h','v','ops_h','ops_v','arrests','escapes','flips_h','flips_v'] loop
    if coalesce((d->>k)::bigint, 0) < 0 or coalesce((d->>k)::bigint, 0) > 100000 then
      raise exception 'bad war delta %', k;
    end if;
  end loop;
  if jsonb_typeof(coalesce(rows, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(rows, '[]'::jsonb)) > 200 then
    raise exception 'bad history rows';
  end if;
  insert into public.world_war (id) values ('world') on conflict (id) do nothing;
  update public.world_war set
    h = h + coalesce((d->>'h')::bigint, 0),
    v = v + coalesce((d->>'v')::bigint, 0),
    ops_h = ops_h + coalesce((d->>'ops_h')::bigint, 0),
    ops_v = ops_v + coalesce((d->>'ops_v')::bigint, 0),
    arrests = arrests + coalesce((d->>'arrests')::bigint, 0),
    escapes = escapes + coalesce((d->>'escapes')::bigint, 0),
    flips_h = flips_h + coalesce((d->>'flips_h')::bigint, 0),
    flips_v = flips_v + coalesce((d->>'flips_v')::bigint, 0),
    updated_at = now()
  where id = 'world'
  returning * into r;
  for x in select * from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) loop
    insert into public.world_history (at, kind, side, title, detail, district, points)
    values (
      coalesce((x->>'at')::timestamptz, now()),
      x->>'kind',
      coalesce(x->>'side', ''),
      left(x->>'title', 160),
      left(coalesce(x->>'detail', ''), 400),
      left(coalesce(x->>'district', 'Midtown'), 40),
      least(greatest(coalesce((x->>'points')::int, 0), 0), 1000)
    );
  end loop;
  return r;
end;
$$;
revoke execute on function public.war_commit(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.war_commit(jsonb, jsonb) to service_role;
revoke execute on function public.world_war_only_up() from public, anon, authenticated;
revoke execute on function public.world_war_no_delete() from public, anon, authenticated;
