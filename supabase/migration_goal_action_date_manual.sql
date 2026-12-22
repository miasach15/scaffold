-- Marks a goal_action's due_date as manually chosen (set via the action's own date
-- picker on the Goals page), rather than something the auto-scheduler assigned. Lets
-- setMilestoneDueDate/redistributeActionDates skip a manually-placed action instead of
-- silently sweeping it back into the auto-distribution the next time anything in its
-- milestone changes — e.g. moving "Film NYC shots" off a day you'll be traveling, then
-- having it get reassigned right back the moment that day looks empty again.
alter table goal_actions add column if not exists date_manual boolean not null default false;
