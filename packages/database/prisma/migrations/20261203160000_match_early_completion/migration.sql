-- A match may be played before its scheduled time (rescheduled fixtures, friendlies brought
-- forward). The schedule is a plan, so completion is only checked against the actual start.
ALTER TABLE "Match" DROP CONSTRAINT "Match_time_order_check";

ALTER TABLE "Match"
  ADD CONSTRAINT "Match_time_order_check"
  CHECK ("startedAt" IS NULL OR "endedAt" IS NULL OR "endedAt" >= "startedAt");
