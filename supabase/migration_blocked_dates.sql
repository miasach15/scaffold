-- Lets a student mark specific days as fully off-limits to scheduling (a vacation, a
-- family trip, a day she knows she just can't work) — long-press a day on Calendar
-- (week/day header, or a Month view cell) to toggle it. Every scheduler in the app
-- (distributeDatesByLoad, assessmentStudyDates, the overload rebalancer, the overdue
-- reflow, Homework's own daily reminders) treats a blocked day as never available to
-- land a new work/study session on, the same way it already treats a day that's simply
-- full — see each one's own blockedDates handling.
alter table profiles add column if not exists blocked_dates date[] not null default '{}';
