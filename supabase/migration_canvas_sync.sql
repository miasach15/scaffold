-- Lets a student connect their own Canvas LMS account (see Settings' Canvas section and
-- App.jsx's syncCanvas) and pull in assignments/quizzes with due dates instead of typing
-- them in by hand. canvas_domain/canvas_token are the student's own — entered once in
-- Settings, read back out by the client and sent to the sync-canvas edge function on
-- each manual "Sync with Canvas" tap; nothing here is a shared server secret.
--
-- The token is a real credential (same access Canvas itself grants the student who
-- generated it) sitting in plain text in this row, same as any other per-user setting
-- in profiles — protected by this table's existing row-level security, not by any
-- extra encryption at rest.
alter table profiles add column if not exists canvas_domain text;
alter table profiles add column if not exists canvas_token text;

-- Which Canvas assignment/quiz an edu_item was created from, if any — lets a repeat
-- sync recognize "I've already imported this one" (and update its due date if Canvas's
-- own changed) instead of creating a duplicate row every time the button's tapped.
-- Null for everything added by hand, same as before this existed.
alter table edu_items add column if not exists canvas_assignment_id text;
