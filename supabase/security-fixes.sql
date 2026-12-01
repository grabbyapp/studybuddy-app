-- =====================================================================
-- Study Buddy — Security Fixes Migration
-- Run this once in Supabase Dashboard → SQL Editor on an existing database.
-- (Already included in supabase/schema.sql for fresh setups.)
-- =====================================================================

-- 1) Make activity_log append-only for normal users (no UPDATE or DELETE)
--    Prevents users from deleting their own rows to bypass the AI daily rate limit
--    or erase their activity from the admin live feed.
drop policy if exists own_all on public.activity_log;
drop policy if exists own_read on public.activity_log;
drop policy if exists own_insert on public.activity_log;
drop policy if exists admin_read on public.activity_log;
create policy own_read on public.activity_log for select using (user_id = auth.uid());
create policy own_insert on public.activity_log for insert with check (user_id = auth.uid());
create policy admin_read on public.activity_log for select using (public.is_admin() or public.teaches(user_id));

-- 2) Prevent public enumeration of all shared decks and share codes
--    Shared decks are still imported normally via the security-definer import_deck(code) RPC.
drop policy if exists d_read on public.decks;
create policy d_read on public.decks for select using (public.is_admin() or public.teaches(owner_id));

-- 3) Ensure join_class explicitly requires authentication
create or replace function public.join_class(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into cid from classes where join_code = upper(code);
  if cid is null then raise exception 'Class not found'; end if;
  insert into class_members (class_id, user_id) values (cid, auth.uid()) on conflict do nothing;
  return cid;
end $$;
