-- Gives a plain task (no groupId/eduId) its own real due date, separate from `date` —
-- the same split groupId tasks already have via group_due_date. Without this, carrying
-- a plain task forward (the Dashboard arrow button, or the automatic rebalancer) had to
-- overwrite the ONLY date field a plain task had, silently moving its deadline forward
-- along with it.
alter table tasks add column if not exists due_date date;

-- Backfill: every existing plain task's current date is the only due-date info we have
-- for it, so that becomes its due_date going forward.
update tasks set due_date = date where due_date is null and date is not null;
