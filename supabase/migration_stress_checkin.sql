-- Weekly stress check-in ("How are you feeling about this week?") — when the answer is
-- overwhelmed, Scaffold pushes non-urgent work later and biases new AI breakdowns
-- toward smaller/fewer steps for a while.
alter table profiles add column if not exists stress_checkin_last_shown date;
alter table profiles add column if not exists stress_lightened_until date;
