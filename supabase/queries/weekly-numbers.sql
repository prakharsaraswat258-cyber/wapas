-- Wapas weekly numbers. Every Monday: Supabase dashboard -> SQL Editor ->
-- paste this -> Run. Read-only; it changes nothing.
--
-- last_7_days = the 7 days up to now; previous_7_days = the 7 days before.
-- "(now)" rows are counts at this moment, so they have no previous week.
-- Main number: confirmed returns (owner-confirmed, not removed as fake).
-- Aim: median seconds to post 60 or less.
--
-- The rules behind each number live in private.weekly_numbers (migration
-- 20261112102701_returners_and_weekly_numbers.sql) and are tested in
-- tests/db/weekly-returners.test.ts.

select metric, last_7_days, previous_7_days, note
from private.weekly_numbers(now())
order by sort;
