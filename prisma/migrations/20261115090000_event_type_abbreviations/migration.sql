-- Event types move to the report's own abbreviations (IED, SAF, IDF, RTA,
-- C-PERS ...) plus Arrest, Protest, Natural disaster, Political and General
-- news, at the client's request. Existing events are mapped to the nearest
-- new type; anything without a clear match becomes General news.
UPDATE "ReportEvent" SET "classification" = CASE "classification"
  WHEN 'EXPLOSION' THEN 'IED'
  WHEN 'KIDNAPPING' THEN 'C_PERS'
  WHEN 'ACCIDENT' THEN 'RTA'
  WHEN 'ARREST' THEN 'ARREST'
  WHEN 'PROTEST' THEN 'PROTEST'
  WHEN 'NATURAL_DISASTER' THEN 'NATURAL_DISASTER'
  WHEN 'POLITICAL' THEN 'POLITICAL'
  ELSE 'GENERAL'
END
WHERE "classification" IS NOT NULL;
