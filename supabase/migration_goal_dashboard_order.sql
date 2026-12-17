-- Already run. Lets Dashboard's own free-form drag reorder goal actions/milestones from
-- different goals side by side (see useGoals.setMilestoneDashboardOrder/
-- setActionDashboardOrder, and DashboardView's Goals section). A SEPARATE pair of
-- columns from order_index/order_set_date above
-- (goal_actions already has those) -- that pair means "position within this milestone's
-- own action list" (what moveAction reorders, and what the Goals page itself renders
-- by). Dashboard shows actions/milestones from different goals and milestones mixed
-- together, so reusing order_index for a Dashboard-wide drag would silently scramble
-- each milestone's own internal sequence on the Goals page. dashboard_order_set_date
-- follows the same "only a drag from TODAY wins" rule as tasks.order_set_date (see
-- migration_task_order_set_date.sql) -- a stale drag from a week ago shouldn't keep
-- outranking everything by due date forever.
alter table goal_actions add column if not exists dashboard_order_index integer;
alter table goal_actions add column if not exists dashboard_order_set_date date;
alter table milestones add column if not exists dashboard_order_index integer;
alter table milestones add column if not exists dashboard_order_set_date date;
