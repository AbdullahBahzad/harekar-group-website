-- Client-portal accounts of a report client.
ALTER TABLE "ReportClient" ADD COLUMN "portalEmails" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Short Summaries saved as reports of their own.
CREATE TABLE "ShortSummary" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "sourceReportId" TEXT,
    "clientId" TEXT,
    "kurdistanThreat" "ThreatLevel" NOT NULL DEFAULT 'MODERATE',
    "iraqThreat" "ThreatLevel" NOT NULL DEFAULT 'HIGH',
    "items" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShortSummary_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ShortSummary_date_idx" ON "ShortSummary"("date");
CREATE INDEX "ShortSummary_createdAt_idx" ON "ShortSummary"("createdAt");
