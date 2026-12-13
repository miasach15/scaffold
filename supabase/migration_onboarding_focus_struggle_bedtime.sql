-- New onboarding quiz answers: when you focus best, your biggest struggle, and your
-- usual bedtime. Stored for future tailoring; nothing reads these yet.
alter table profiles add column if not exists best_focus_time text;
alter table profiles add column if not exists biggest_struggle text;
alter table profiles add column if not exists bedtime_hour numeric;
