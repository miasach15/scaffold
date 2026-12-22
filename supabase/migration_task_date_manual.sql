-- Marks a task's date as manually chosen (setTaskDueDate — the student's own date
-- editor, or "Move to today"), rather than something the auto-scheduler assigned via
-- setTaskDate (a carry-forward nudge). Lets the overdue-session reflow
-- (overdueSessions.js's reflowSeries) skip a manually-placed Education session or
-- "break it down" project step instead of sweeping it back into its generic layout the
-- next time anything else in that same series needs reflowing — e.g. moving "Film NYC
-- shots" off a day she'll be traveling, then having it get reassigned right back
-- because some other step in the project happened to be overdue.
alter table tasks add column if not exists date_manual boolean not null default false;
