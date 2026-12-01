-- Study Buddy: new students go straight to the dashboard, no confirmation email.
-- Run once in Supabase → SQL Editor → New query → Run.
-- (Also turn off: Authentication → Sign In / Providers → Email → "Confirm email", then Save.)

-- 1) Everyone who signed up but never clicked the email link can log in now.
update auth.users
set email_confirmed_at = coalesce(email_confirmed_at, now())
where email_confirmed_at is null;

-- 2) Every new account is confirmed the moment it is created.
create or replace function public.sb_auto_confirm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists sb_auto_confirm on auth.users;
create trigger sb_auto_confirm
  before insert on auth.users
  for each row execute function public.sb_auto_confirm();
