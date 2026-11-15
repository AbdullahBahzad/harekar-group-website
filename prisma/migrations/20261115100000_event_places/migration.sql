-- Several places per report event (two places in one story = two pins), and
-- a record of which details were entered by hand.
ALTER TABLE "ReportEvent" ADD COLUMN "places" JSONB;
ALTER TABLE "ReportEvent" ADD COLUMN "manualFields" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Existing events become a one-place list from their single-place columns.
UPDATE "ReportEvent"
SET "places" = jsonb_build_array(jsonb_build_object(
  'governorate', "governorate",
  'area', "area",
  'latitude', "latitude",
  'longitude', "longitude"
))
WHERE "governorate" IS NOT NULL OR "latitude" IS NOT NULL;
