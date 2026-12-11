-- ABADDON City War: player identities, progression and the saved city.
-- Applied to the Supabase project with the Management API (docs/CITY_WAR.md); safe to run again.
--
-- Who can do what:
--   players (Supabase Auth, role "authenticated"): read their own profile and progress, change their display name.
--   the public "anon" key: nothing.
--   the City War server (Cloudflare Durable Object, secret key, bypasses RLS): reads and writes everything.
-- Credits, stats and the city are written only by the server, so a client can never award itself anything.

-- profiles: one per account, created automatically at sign-up
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Player' check (char_length(display_name) between 1 and 18),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, updated_at) on public.profiles to authenticated;
drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "profiles: rename own" on public.profiles;
create policy "profiles: rename own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- player_progress: what an account keeps between sessions and devices; written only by the server
create table if not exists public.player_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 18),
  side text not null check (side in ('h', 'v')),
  cash integer not null default 0 check (cash >= 0),
  stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.player_progress enable row level security;
revoke all on public.player_progress from anon, authenticated;
grant select on public.player_progress to authenticated;
drop policy if exists "progress: read own" on public.player_progress;
create policy "progress: read own" on public.player_progress for select to authenticated using ((select auth.uid()) = user_id);

-- citywar_state: the whole city (one row per city), for recovery after the server restarts; server only
create table if not exists public.citywar_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.citywar_state enable row level security;
revoke all on public.citywar_state from anon, authenticated;
