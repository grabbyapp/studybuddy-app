-- =====================================================================
-- Study Buddy — database schema for Supabase (PostgreSQL)
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query
-- =====================================================================

-- ---------- PROFILES (one row per user, holds the name the admin sees) ----------
create table if not exists public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  full_name          text not null default '',
  first_name         text not null default '',
  middle_initial     text not null default '',
  last_name          text not null default '',
  email              text,
  school             text,
  year_level         text,
  role               text not null default 'student'
                     check (role in ('student','admin')),
  tep_track          text check (tep_track in ('beed','beed_spec','bsed')),
  major              text,
  let_date           date,
  -- alarm settings
  study_window_start time    not null default '18:00',
  study_window_end   time    not null default '21:00',
  study_days         int[]   not null default '{0,1,2,3,4,5,6}',  -- 0 = Sunday
  blocked_times      jsonb   not null default '[]',               -- [{"start":"19:00","end":"20:00","days":[1,3]}]
  alarms_per_day     int     not null default 1 check (alarms_per_day between 1 and 3),
  alarm_intensity    text    not null default 'normal'
                     check (alarm_intensity in ('gentle','normal','hardcore')),
  alarm_peek         boolean not null default false,
  -- goals & streaks
  daily_goal         int     not null default 20,
  streak             int     not null default 0,
  best_streak        int     not null default 0,
  streak_freezes     int     not null default 1,
  last_study_date    date,
  -- privacy (Philippine Data Privacy Act, RA 10173)
  consent_at         timestamptz,
  consent_version    text,
  consent_text_hash  text,
  is_minor           boolean not null default false,
  guardian_consent   boolean not null default false,
  guardian_consent_at timestamptz,
  guardian_email     text,
  -- AI cards are OFF until the student opts in
  ai_opt_in          boolean not null default false,
  -- admin controls
  is_disabled        boolean not null default false,
  created_at         timestamptz not null default now(),
  last_seen_at       timestamptz not null default now()
);

-- Migration for existing databases created before the name fields were split.
alter table public.profiles add column if not exists first_name      text not null default '';
alter table public.profiles add column if not exists middle_initial  text not null default '';
alter table public.profiles add column if not exists last_name       text not null default '';

-- ---------- DECKS & CARDS ----------
create table if not exists public.decks (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles(id) on delete cascade,
  title          text not null,
  subject        text,
  let_component  text check (let_component in ('gened','profed','spec')),
  is_shared      boolean not null default false,
  share_code     text unique,
  imported_from  uuid,
  created_at     timestamptz not null default now()
);

create table if not exists public.cards (
  id             uuid primary key default gen_random_uuid(),
  deck_id        uuid not null references public.decks(id) on delete cascade,
  owner_id       uuid not null references public.profiles(id) on delete cascade,
  front          text not null,
  back           text not null,
  ease           real not null default 2.5,
  interval_days  int  not null default 0,
  reps           int  not null default 0,
  lapses         int  not null default 0,
  due_at         timestamptz not null default now(),
  created_at     timestamptz not null default now()
);
create index if not exists cards_owner_due on public.cards(owner_id, due_at);

-- ---------- ACTIVITY TRACKING (what the admin monitors) ----------
create table if not exists public.study_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  kind            text not null check (kind in ('review','quiz','mock_let','timer','alarm')),
  started_at      timestamptz not null default now(),
  ended_at        timestamptz,
  minutes         numeric not null default 0,
  cards_reviewed  int not null default 0,
  correct         int not null default 0,
  total           int not null default 0,
  focus_leaves    int not null default 0,
  meta            jsonb not null default '{}'
);
create index if not exists sessions_user_time on public.study_sessions(user_id, started_at desc);

create table if not exists public.alarm_events (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  scheduled_for   timestamptz not null,
  fired_at        timestamptz,
  dismissed_at    timestamptz,
  snoozes         int not null default 0,
  correct         int not null default 0,
  required        int not null default 3,
  outcome         text check (outcome in ('studied','dismissed','snoozed','missed'))
);

create table if not exists public.activity_log (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles(id) on delete cascade,
  event       text not null,
  detail      jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists activity_time on public.activity_log(created_at desc);

-- ---------- APP CONFIG (admin announcements & controls, synced to every student) ----------
create table if not exists public.app_config (
  key         text primary key,
  value       jsonb not null default '{}',
  updated_at  timestamptz not null default now()
);

-- ---------- TEP TOOLS ----------
create table if not exists public.lesson_plans (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  title       text not null,
  subject     text,
  grade_level text,
  content     jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null default 'fs' check (kind in ('fs','practice_teaching','demo')),
  entry_date  date not null default current_date,
  title       text,
  body        text not null,
  ppst_domain int check (ppst_domain between 1 and 7),
  created_at  timestamptz not null default now()
);

-- ---------- CLASSES (instructor pushes decks to a section) ----------
create table if not exists public.classes (
  id            uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.profiles(id) on delete cascade,
  name          text not null,
  join_code     text unique not null,
  created_at    timestamptz not null default now()
);
create table if not exists public.class_members (
  class_id  uuid references public.classes(id) on delete cascade,
  user_id   uuid references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);

-- =====================================================================
-- HELPERS
-- =====================================================================
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and not is_disabled);
$$;

create or replace function public.teaches(student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_members m join classes c on c.id = m.class_id
    where m.user_id = student and c.instructor_id = auth.uid());
$$;

create or replace function public.in_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from class_members where class_id = cid and user_id = auth.uid());
$$;

create or replace function public.instructs(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = cid and instructor_id = auth.uid());
$$;

-- Create a profile automatically when someone signs up (name comes from sign-up form).
-- Consent is validated here so the app cannot skip the privacy screen by calling the API directly.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_consent boolean := coalesce((new.raw_user_meta_data->>'consent')::boolean, false);
begin
  if not v_consent then
    raise exception 'Privacy consent is required to create an account';
  end if;

  insert into profiles (id, full_name, first_name, middle_initial, last_name, email, school, year_level, major,
                        is_minor, guardian_consent, consent_at, consent_version,
                        consent_text_hash, guardian_consent_at, guardian_email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'middle_initial', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    new.email,
    new.raw_user_meta_data->>'school',
    nullif(trim(coalesce(new.raw_user_meta_data->>'year_level', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'major', '')), ''),
    false, false,
    case when v_consent then now() end,
    nullif(coalesce(new.raw_user_meta_data->>'consent_version', ''), ''),
    nullif(coalesce(new.raw_user_meta_data->>'consent_text_hash', ''), ''),
    null, null
  );
  insert into activity_log (user_id, event, detail)
    values (new.id, 'signed_up', jsonb_build_object('consent_version', new.raw_user_meta_data->>'consent_version'));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Stop normal users from making themselves admin, un-disabling themselves, or rewriting consent
create or replace function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null when you run SQL yourself in the dashboard, so that is allowed
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role and new.role <> 'student' then
      raise exception 'Only an admin can assign this role';
    end if;
    if old.role = 'admin' and new.role is distinct from old.role then
      raise exception 'Only an admin can change this role';
    end if;
    if new.consent_at is distinct from old.consent_at
       or new.consent_version is distinct from old.consent_version
       or new.consent_text_hash is distinct from old.consent_text_hash
       or new.is_minor is distinct from old.is_minor
       or new.guardian_consent is distinct from old.guardian_consent
       or new.guardian_consent_at is distinct from old.guardian_consent_at
       or new.guardian_email is distinct from old.guardian_email then
      raise exception 'Consent details cannot be changed from the app';
    end if;
    new.is_disabled := old.is_disabled;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Share a deck: anyone logged in can copy it into their own account by code
create or replace function public.import_deck(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare src decks; new_id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into src from decks where share_code = upper(code) and is_shared;
  if not found then raise exception 'Deck not found'; end if;
  insert into decks (owner_id, title, subject, let_component, imported_from)
    values (auth.uid(), src.title, src.subject, src.let_component, src.id) returning id into new_id;
  insert into cards (deck_id, owner_id, front, back)
    select new_id, auth.uid(), front, back from cards where deck_id = src.id;
  insert into activity_log (user_id, event, detail)
    values (auth.uid(), 'deck_imported', jsonb_build_object('title', src.title, 'code', code));
  return new_id;
end $$;

-- Join a class by code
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

-- =====================================================================
-- SECURE RPCs — called by the app instead of trusting client-side checks
-- =====================================================================

-- Atomic AI quota: one credit per call, counted under a per-user lock so
-- concurrent requests can't race past the daily limit. The audit row is
-- written here, before the AI provider call.
create or replace function public.consume_ai_credit() returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text)::bigint);
  select count(*) into n from activity_log
    where user_id = auth.uid() and event = 'ai_cards_generated'
      and created_at > now() - interval '24 hours';
  if n >= 30 then return false; end if;
  insert into activity_log (user_id, event, detail)
    values (auth.uid(), 'ai_cards_generated', jsonb_build_object('source', 'quota'));
  return true;
end $$;

-- Student opt-in for AI (Study Buddy is for students).
create or replace function public.set_ai_opt_in(value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update profiles set ai_opt_in = coalesce(value, false) where id = auth.uid();
  insert into activity_log (user_id, event, detail)
    values (auth.uid(), 'ai_opt_in_changed', jsonb_build_object('enabled', coalesce(value, false)));
end $$;

-- Share codes are generated on the server with collision retry (share_code is unique).
create or replace function public.allocate_share_code(deck uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_code text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select owner_id into v_owner from decks where id = deck;
  if v_owner is null or v_owner <> auth.uid() then raise exception 'Deck not found'; end if;
  select share_code into v_code from decks where id = deck;
  if v_code is not null then return v_code; end if;
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from decks where share_code = v_code);
  end loop;
  update decks set share_code = v_code, is_shared = true where id = deck;
  return v_code;
end $$;

-- Admin account changes go through one audited function (is_admin() excludes disabled admins).
create or replace function public.admin_update_user(target uuid, patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if patch ? 'role' and patch->>'role' not in ('student','admin') then
    raise exception 'Unknown role';
  end if;
  if target = auth.uid() and ((patch ? 'role' and patch->>'role' <> 'admin')
     or (patch ? 'is_disabled' and coalesce((patch->>'is_disabled')::boolean, false))) then
    raise exception 'You cannot change your own admin account here';
  end if;
  update profiles p set
    full_name  = case when patch ? 'full_name'  then coalesce(patch->>'full_name', p.full_name) else p.full_name end,
    first_name = case when patch ? 'first_name' then coalesce(patch->>'first_name', p.first_name) else p.first_name end,
    middle_initial = case when patch ? 'middle_initial' then coalesce(patch->>'middle_initial', p.middle_initial) else p.middle_initial end,
    last_name  = case when patch ? 'last_name'  then coalesce(patch->>'last_name', p.last_name) else p.last_name end,
    school     = case when patch ? 'school'     then nullif(patch->>'school', '') else p.school end,
    year_level = case when patch ? 'year_level' then nullif(patch->>'year_level', '') else p.year_level end,
    major      = case when patch ? 'major'      then nullif(patch->>'major', '') else p.major end,
    role       = case when patch ? 'role'       then patch->>'role' else p.role end,
    is_disabled = case when patch ? 'is_disabled' then coalesce((patch->>'is_disabled')::boolean, false) else p.is_disabled end
  where p.id = target;
  insert into activity_log (user_id, event, detail)
    values (target, 'admin_user_updated', jsonb_build_object('admin', auth.uid(), 'fields', patch));
end $$;

-- Admin announcements/controls: written by admins through this RPC, readable by every signed-in user.
create or replace function public.app_config_set(key text, value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  insert into public.app_config (key, value, updated_at)
    values (key, value, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  insert into activity_log (user_id, event, detail)
    values (auth.uid(), 'admin_config_changed', jsonb_build_object('key', key));
end $$;

grant execute on function public.consume_ai_credit() to authenticated;
grant execute on function public.set_ai_opt_in(boolean) to authenticated;
grant execute on function public.allocate_share_code(uuid) to authenticated;
grant execute on function public.admin_update_user(uuid, jsonb) to authenticated;
grant execute on function public.app_config_set(text, jsonb) to authenticated;

-- =====================================================================
-- ROW LEVEL SECURITY — users see only their own data; admin sees everything
-- =====================================================================
alter table public.profiles        enable row level security;
alter table public.decks           enable row level security;
alter table public.cards           enable row level security;
alter table public.study_sessions  enable row level security;
alter table public.alarm_events    enable row level security;
alter table public.activity_log    enable row level security;
alter table public.lesson_plans    enable row level security;
alter table public.journal_entries enable row level security;
alter table public.classes         enable row level security;
alter table public.class_members   enable row level security;
alter table public.app_config      enable row level security;

-- profiles
drop policy if exists p_sel on public.profiles;
create policy p_sel on public.profiles for select
  using (id = auth.uid() or public.is_admin() or public.teaches(id));
drop policy if exists p_upd on public.profiles;
create policy p_upd on public.profiles for update
  using (id = auth.uid() or public.is_admin());

-- generic "own rows, admin reads all" tables
do $$
declare t text;
begin
  foreach t in array array['study_sessions','alarm_events','lesson_plans','journal_entries'] loop
    execute format('drop policy if exists own_all on public.%I', t);
    execute format('create policy own_all on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('drop policy if exists admin_read on public.%I', t);
    execute format('create policy admin_read on public.%I for select using (public.is_admin() or public.teaches(user_id))', t);
  end loop;
end $$;

-- activity_log: append-only for users (prevents erasing audit trail or bypassing AI daily rate limit)
drop policy if exists own_all on public.activity_log;
drop policy if exists own_read on public.activity_log;
drop policy if exists own_insert on public.activity_log;
drop policy if exists admin_read on public.activity_log;
create policy own_read on public.activity_log for select using (user_id = auth.uid());
create policy own_insert on public.activity_log for insert with check (user_id = auth.uid());
create policy admin_read on public.activity_log for select using (public.is_admin() or public.teaches(user_id));

-- decks & cards (shared decks are imported via security-definer import_deck(code), not directly enumerable)
drop policy if exists d_own on public.decks;
create policy d_own on public.decks for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists d_read on public.decks;
create policy d_read on public.decks for select using (public.is_admin() or public.teaches(owner_id));
drop policy if exists c_own on public.cards;
create policy c_own on public.cards for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists c_admin on public.cards;
create policy c_admin on public.cards for select using (public.is_admin());

-- classes
drop policy if exists cl_inst on public.classes;
create policy cl_inst on public.classes for all
  using (instructor_id = auth.uid() or public.is_admin()) with check (instructor_id = auth.uid());
drop policy if exists cl_member on public.classes;
create policy cl_member on public.classes for select
  using (public.in_class(classes.id));
drop policy if exists cm_sel on public.class_members;
create policy cm_sel on public.class_members for select
  using (user_id = auth.uid() or public.is_admin() or public.instructs(class_id));

-- app_config: every signed-in student can read announcements/controls; only admins can write
drop policy if exists cfg_read on public.app_config;
create policy cfg_read on public.app_config for select using (auth.uid() is not null);
drop policy if exists cfg_admin on public.app_config;
create policy cfg_admin on public.app_config for all
  using (public.is_admin()) with check (public.is_admin());

-- =====================================================================
-- ADMIN VIEW — one row per user with their usage numbers
-- security_invoker = true means it still obeys the rules above (only admins see everyone)
-- =====================================================================
create or replace view public.admin_user_overview with (security_invoker = true) as
select
  p.id, p.full_name, p.email, p.school, p.year_level, p.role, p.tep_track, p.major,
  p.let_date, p.streak, p.best_streak, p.last_study_date, p.is_minor, p.guardian_consent,
  p.consent_at, p.consent_version, p.consent_text_hash, p.guardian_consent_at, p.guardian_email,
  p.ai_opt_in, p.is_disabled, p.created_at, p.last_seen_at,
  coalesce(s7.minutes, 0)         as minutes_7d,
  coalesce(s7.sessions, 0)        as sessions_7d,
  coalesce(sa.cards_reviewed, 0)  as cards_reviewed_total,
  sa.avg_quiz_pct,
  sa.last_mock_let_pct,
  coalesce(dk.decks, 0)           as decks,
  al.alarms_total, al.alarms_studied
from public.profiles p
left join lateral (
  select sum(minutes) minutes, count(*) sessions from public.study_sessions
  where user_id = p.id and started_at > now() - interval '7 days') s7 on true
left join lateral (
  select sum(cards_reviewed) cards_reviewed,
         round(100.0 * sum(correct) filter (where kind = 'quiz') / nullif(sum(total) filter (where kind = 'quiz'), 0)) avg_quiz_pct,
         (select round(100.0 * correct / nullif(total, 0)) from public.study_sessions x
           where x.user_id = p.id and x.kind = 'mock_let' order by started_at desc limit 1) last_mock_let_pct
  from public.study_sessions where user_id = p.id) sa on true
left join lateral (select count(*) decks from public.decks where owner_id = p.id) dk on true
left join lateral (
  select count(*) alarms_total, count(*) filter (where outcome = 'studied') alarms_studied
  from public.alarm_events where user_id = p.id) al on true;

-- =====================================================================
-- MAKE YOURSELF ADMIN (run after you sign up in the app, with your own email):
--   update public.profiles set role = 'admin' where email = 'you@example.com';
-- =====================================================================
