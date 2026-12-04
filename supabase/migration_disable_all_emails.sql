-- Turns off every automatic email the app sends. Two separate mechanisms were live:
--
-- 1) The new-user trigger (see migration_welcome_email_trigger.sql) called
--    send-welcome-email AND send-getting-started-email via net.http_post on every
--    signup. This replaces that trigger function with one that only does what it did
--    before either email existed: insert the new profile row. Nothing else.
--
-- 2) A daily cron job (see migration_daily_agenda_cron.sql) called send-daily-agenda
--    once a day for every eligible account. This unschedules that job.
--
-- After running this, also delete the now-unused functions so nothing can invoke them
-- again by accident, either from the Supabase dashboard (Edge Functions) or via the CLI:
--   supabase functions delete send-welcome-email
--   supabase functions delete send-getting-started-email
--   supabase functions delete send-daily-agenda
--
-- This does NOT touch Supabase's own built-in signup-confirmation email (the one it
-- sends automatically when "Confirm email" is on under Authentication settings) — that
-- isn't something a SQL migration controls. If no email at all should ever go out,
-- including that one, turn it off in the Supabase dashboard under
-- Authentication -> Sign In / Providers -> Email -> "Confirm email" (turning it off
-- means a new account can sign in immediately with no verification step at all — a
-- real tradeoff, so it's left as a manual decision rather than something this migration
-- silently changes).
--
-- Run once in the Supabase SQL editor. Safe to re-run.

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;

  return new;
end;
$$ language plpgsql security definer set search_path = public;

select cron.unschedule('scaffold-daily-agenda') where exists (select 1 from cron.job where jobname = 'scaffold-daily-agenda');
