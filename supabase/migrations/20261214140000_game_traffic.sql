-- ABADDON admin dashboard, part 2: real traffic and player counters (one row per device).
--
-- The dashboard's device metrics (docs/ADMIN_DASHBOARD.md, "The seven statistics"):
--   all_time_traffic   every device that opened the game — any page of it, even just the splash screen. The
--                      game page sends one beacon per page open (index.html / street.html inline script);
--                      deduped by the device id the page keeps in localStorage, so reloads and repeats never
--                      add a count.
--   all_time_players   every device that actually played — the game server marks the device when that
--                      browser's connection completes the hello handshake (server/hub.ts onPlayed), which is
--                      the authority's own confirmation, not a client claim. Accounts-created is deliberately
--                      NOT part of this number (the user's metric definition, 14 Dec 2026): a player who
--                      signed in counts here like any other player.
-- One row per device carries both states: opened_at (traffic) and played_at (players, null until they play).
-- user_id records which account that device signed in with (informational; on account deletion it stays null).
-- Counting starts when this migration ships — there is no historical backfill (nothing was recorded before).
--
-- Who can do what: same pattern as part 1 — RLS on with no policies (the public keys read/write nothing), the
-- functions executable by the service role only; neither function returns a device id, only counts come out
-- through admin_statistics(). The public POST /api/track endpoint (server/admin.ts makeTrackHandler) is the
-- only unauthenticated writer and accepts nothing but a well-formed device id, rate-limited per address.

create table if not exists public.game_visits (
  device_id text primary key check (char_length(device_id) between 16 and 40 and device_id ~ '^[A-Za-z0-9_-]+$'),
  -- first time any page of the game opened on this device (the traffic number)
  opened_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  -- first time this device completed the game handshake (the player number); null = splash-only visitor
  played_at timestamptz,
  -- the account this device signed in with, if any (first link wins; null after the account is deleted)
  user_id uuid references auth.users (id) on delete set null
);
alter table public.game_visits enable row level security;
revoke all on public.game_visits from anon, authenticated;
-- the players count filters played_at; the table only grows by one row per device ever
create index if not exists game_visits_played on public.game_visits (played_at) where played_at is not null;

-- The page-open beacon: one row per device, ever. A repeat open only refreshes last_seen; opened_at is the
-- first open and never moves, so the traffic count only ever grows.
create or replace function public.game_visit_open(p_device text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_device is null or char_length(p_device) not between 16 and 40 or p_device !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'game_visit_open: bad device id';
  end if;
  insert into public.game_visits (device_id) values (p_device)
  on conflict (device_id) do update set last_seen = now();
end;
$$;
revoke execute on function public.game_visit_open(text) from public, anon, authenticated;
grant execute on function public.game_visit_open(text) to service_role;

-- The handshake mark: the game server reports that this device actually played (server/hub.ts, after the
-- hello was accepted). played_at is set once and never moves; an account link (p_user) fills in if the player
-- signed in; an unknown or deleted account is stored as null instead of failing the call.
create or replace function public.game_visit_play(p_device text, p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := null;
begin
  if p_device is null or char_length(p_device) not between 16 and 40 or p_device !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'game_visit_play: bad device id';
  end if;
  if p_user is not null and exists (select 1 from auth.users u where u.id = p_user) then
    v_uid := p_user;
  end if;
  insert into public.game_visits (device_id, played_at, user_id, last_seen)
  values (p_device, now(), v_uid, now())
  on conflict (device_id) do update
    set played_at = coalesce(public.game_visits.played_at, now()),
        user_id = coalesce(excluded.user_id, public.game_visits.user_id),
        last_seen = now();
end;
$$;
revoke execute on function public.game_visit_play(text, uuid) from public, anon, authenticated;
grant execute on function public.game_visit_play(text, uuid) to service_role;

-- The statistics, updated: all_time_players now counts devices that played (game_visits.played_at) instead of
-- auth.users rows — accounts-created is a different number and is no longer part of this card — and the new
-- all_time_traffic counts every device that opened the game. The other five metrics are unchanged.
create or replace function public.admin_statistics(p_presence_seconds integer default 120)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timeout integer := least(greatest(coalesce(p_presence_seconds, 120), 10), 3600);
  v_players bigint;
  v_traffic bigint;
  v_heroes bigint;
  v_villains bigint;
  v_anon_h bigint := 0;
  v_anon_v bigint := 0;
  v_active bigint;
  v_active_h bigint;
  v_active_v bigint;
  v_accounts bigint;
  v_cols text[];
  v_where text := ' where true';
begin
  select coalesce(array_agg(c.column_name), '{}'::text[]) into v_cols
    from information_schema.columns c
   where c.table_schema = 'auth' and c.table_name = 'users';

  -- the two device numbers: opened (traffic) and played (players) — one row per device, so both are plain
  -- counts and players can never exceed traffic
  select count(*), count(*) filter (where played_at is not null) into v_traffic, v_players
    from public.game_visits;

  -- faction totals: player_progress.user_id is the primary key, so an account counts once. Accounts that never
  -- entered the city have no row and no faction; they are deliberately counted in neither faction. Progress rows
  -- of unconverted anonymous sign-ins are subtracted so all-time factions stay inside accounts ever created.
  select count(*) filter (where p.side = 'h'), count(*) filter (where p.side = 'v')
    into v_heroes, v_villains
    from public.player_progress p;
  if 'is_anonymous' = any (v_cols) then
    execute $q$
      select count(*) filter (where p.side = 'h'), count(*) filter (where p.side = 'v')
        from public.player_progress p
        join auth.users u on u.id = p.user_id
       where coalesce(u.is_anonymous, false) = true
    $q$ into v_anon_h, v_anon_v;
    v_heroes := greatest(0, v_heroes - v_anon_h);
    v_villains := greatest(0, v_villains - v_anon_v);
  end if;

  -- live presence: heartbeats fresher than the timeout. One account counts once even if it appears under two
  -- instances; when the same key exists twice (two instances at a moment of transition) the freshest row's side
  -- wins, so active_heroes + active_villains always equals active_players. Guests key on instance+player.
  with fresh as (
    select coalesce(u.user_id::text, u.instance_id || ':' || u.player_id) as k, u.side, u.last_seen
      from public.player_presence u
     where u.last_seen > now() - make_interval(secs => v_timeout)
  ), one as (
    select distinct on (k) k, side from fresh order by k, last_seen desc, side
  )
  select count(*), count(*) filter (where side = 'h'), count(*) filter (where side = 'v')
    into v_active, v_active_h, v_active_v
    from one;

  -- accounts in good standing (card 7): created, not soft-deleted, not banned, not an unconverted anonymous
  -- sign-in, and eligible to access the game — either email-confirmed, or never asked to confirm at all
  -- (autoconfirm-style signups), and not a pending invitation. Supabase Auth has no other "disabled" flag;
  -- every column is guarded by existence so the function runs on any GoTrue version.
  v_where := ' where true';
  if 'is_anonymous' = any (v_cols) then
    v_where := v_where || ' and coalesce(u.is_anonymous, false) = false';
  end if;
  if 'deleted_at' = any (v_cols) then
    v_where := v_where || ' and u.deleted_at is null';
  end if;
  if 'banned_until' = any (v_cols) then
    v_where := v_where || ' and (u.banned_until is null or u.banned_until <= now())';
  end if;
  if 'email_confirmed_at' = any (v_cols) then
    if 'confirmation_sent_at' = any (v_cols) and 'invited_at' = any (v_cols) then
      v_where := v_where ||
        ' and (u.email_confirmed_at is not null or (u.confirmation_sent_at is null and u.invited_at is null))';
    else
      v_where := v_where || ' and u.email_confirmed_at is not null';
    end if;
  end if;
  execute 'select count(*) from auth.users u' || v_where into v_accounts;

  return jsonb_build_object(
    'active_players', v_active,
    'all_time_players', v_players,
    'all_time_villains', v_villains,
    'active_villains', v_active_v,
    'all_time_heroes', v_heroes,
    'active_heroes', v_active_h,
    'active_accounts', v_accounts,
    'all_time_traffic', v_traffic,
    'updated_at', now()
  );
end;
$$;
revoke execute on function public.admin_statistics(integer) from public, anon, authenticated;
grant execute on function public.admin_statistics(integer) to service_role;
