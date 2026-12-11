-- Any number of Daily reports per day: the date is no longer unique.
DROP INDEX IF EXISTS "DailyReport_date_key";
CREATE INDEX IF NOT EXISTS "DailyReport_date_idx" ON "DailyReport"("date");
