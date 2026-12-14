-- ABADDON admin dashboard: administrator authorization, live player presence, and the seven statistics.
-- Applied to the Supabase project with the SQL editor or `supabase db push` (docs/ADMIN_DASHBOARD.md); safe to run again.
--
-- Who can do what:
--   nobody from the browser: both new tables have row level security with no policies, so the public "anon" key
--   and signed-in players can read and write nothing (same pattern as citywar_state).
--   the game server (Cloudflare Durable Object or the Node server, secret key, bypasses RLS): writes presence
--   through presence_sync() and reads the statistics through admin_statistics(). Only those two functions can be
--   executed, and only by the service role; neither returns a single player record, only counts.
--   administrators: a row in admin_users marks one account as an administrator. The server checks this table on
--   every statistics request (server/admin.ts); the browser is never trusted. Grant access with:
--     insert into public.admin_users (user_id)
--     select id from auth.users where email = 'you@example.com' on conflict do nothing;
--   Revoke with:
--     delete from public.admin_users where user_id = (select id from auth.users where email = 'you@example.com');
--
-- Metric definitions (also in docs/ADMIN_DASHBOARD.md):
--   all_time_players    every registered account ever created (auth.users rows), excluding unconverted anonymous
--                       sign-ins — ABADDON's browser guests never reach auth.users, and an anonymous auth user
--                       only counts once formally converted (is_anonymous = false).
--   all_time_heroes/-v  registered accounts whose current authoritative faction (player_progress.side) is 'h'/'v'.
--                       An account that has never entered the city has no faction row and is counted in neither.
--   active_players      unique players with a server-confirmed session in the last p_presence_seconds (default 120),
--                       from player_presence heartbeats written by the game server; guests included, one count per
--                       player (one account counts once even across instances).
--   active_heroes/-v    the same active players by their current in-game side; every active player has exactly one
--                       side, so active_heroes + active_villains = active_players always.
--   active_accounts     accounts eligible to access the game right now: created, not soft-deleted, not banned,
--                       not an unconverted anonymous sign-in, and either email-confirmed or never asked to
--                       confirm (autoconfirm-style signups) and not a pending invitation. Supabase Auth has no
--                       other "disabled" state; every column is guarded by existence so the function runs on any
--                       GoTrue version. An account-status metric, not an online count.
-- Faction attribution rule: the CURRENT authoritative assignment everywhere (live side for active counts,
-- player_progress.side for all-time counts). A side switch moves the player on the next heartbeat/progress save.

-- administrators: service role checks this on every /admin/api/statistics request
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;

-- live presence: one row per connected player per server instance, refreshed by the game server's heartbeat
create table if not exists public.player_presence (
  instance_id text not null check (char_length(instance_id) between 1 and 64),
  player_id text not null check (char_length(player_id) between 1 and 40),
  -- the Supabase account behind the player; null = a guest player (documented guest rule: guests are active
  -- players but never all-time accounts)
  user_id uuid references auth.users (id) on delete cascade,
  side text not null check (side in ('h', 'v')),
  last_seen timestamptz not null default now(),
  primary key (instance_id, player_id)
);
alter table public.player_presence enable row level security;
revoke all on public.player_presence from anon, authenticated;
-- the statistics query keeps only rows fresher than the presence timeout
create index if not exists player_presence_last_seen on public.player_presence (last_seen);
-- faction counts over player_progress
create index if not exists player_progress_side on public.player_progress (side);

-- The server's heartbeat: replace this instance's rows with exactly the players connected right now, in one
-- transaction. A disconnect disappears with the next sync; a crashed server's rows simply age out (the statistics
-- query ignores rows older than the presence timeout). Rows are validated here so a misbehaving server cannot
-- write junk, and an account deleted since its last heartbeat downgrades to a guest row instead of failing.
create or replace function public.presence_sync(p_instance text, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_uid uuid;
  v_pid text;
  v_side text;
begin
  if p_instance is null or char_length(p_instance) not between 1 and 64 then
    raise exception 'presence_sync: bad instance id';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then
    raise exception 'presence_sync: bad rows';
  end if;
  delete from public.player_presence where instance_id = p_instance;
  for r in select value from jsonb_array_elements(p_rows) loop
    v_pid := left(coalesce(r->>'player_id', ''), 40);
    v_side := r->>'side';
    if v_pid !~ '^[A-Za-z0-9_-]+$' or v_side is null or v_side not in ('h', 'v') then
      continue;
    end if;
    v_uid := null;
    if coalesce(r->>'user_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_uid := (r->>'user_id')::uuid;
      if not exists (select 1 from auth.users u where u.id = v_uid) then
        v_uid := null;
      end if;
    end if;
    insert into public.player_presence (instance_id, player_id, user_id, side, last_seen)
    values (p_instance, v_pid, v_uid, v_side, now())
    on conflict (instance_id, player_id) do update
      set user_id = excluded.user_id, side = excluded.side, last_seen = excluded.last_seen;
  end loop;
end;
$$;
revoke execute on function public.presence_sync(text, jsonb) from public, anon, authenticated;
grant execute on function public.presence_sync(text, jsonb) to service_role;

-- The admin dashboard's one query: all seven metrics as counts, database-side, nothing per-player.
create or replace function public.admin_statistics(p_presence_seconds integer default 120)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timeout integer := least(greatest(coalesce(p_presence_seconds, 120), 10), 3600);
  v_players bigint;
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

  -- all-time players: every registered account ever successfully created (auth.users). A hard-deleted account
  -- leaves no row; a soft-deleted one still counts as created. Unconverted anonymous sign-ins are guests by
  -- another name and never count (the column is guarded: older GoTrue versions may not have it).
  if 'is_anonymous' = any (v_cols) then
    v_where := v_where || ' and coalesce(u.is_anonymous, false) = false';
  end if;
  execute 'select count(*) from auth.users u' || v_where into v_players;

  -- faction totals: player_progress.user_id is the primary key, so an account counts once. Accounts that never
  -- entered the city have no row and no faction; they are deliberately counted in neither faction. Progress rows
  -- of unconverted anonymous sign-ins are subtracted so all-time factions stay inside all-time players.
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
    'updated_at', now()
  );
end;
$$;
revoke execute on function public.admin_statistics(integer) from public, anon, authenticated;
grant execute on function public.admin_statistics(integer) to service_role;
