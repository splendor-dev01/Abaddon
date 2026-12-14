-- rls_auto_enable() is the event-trigger function that turns on row-level security for new tables. It cannot be
-- called as an RPC in practice, but the anon and authenticated roles had EXECUTE on it (Supabase security advisor).
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
