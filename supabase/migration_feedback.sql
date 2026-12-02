-- Anonymous in-app feedback (bug reports / ideas). No user_id column, and RLS only ever
-- grants INSERT, never SELECT — so nothing, anywhere in the app, can read a submission
-- back, including the person who sent it. Review submissions in the Supabase dashboard's
-- table editor (Table Editor -> feedback), which goes through the service role and
-- bypasses RLS.
-- Run once in the Supabase SQL editor. Safe to re-run.

create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  category text,
  message text not null
);

alter table feedback enable row level security;

drop policy if exists "signed-in users can submit feedback" on feedback;
create policy "signed-in users can submit feedback" on feedback for insert
  to authenticated
  with check (true);
