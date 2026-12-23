-- The report editor (client brief, 22 Dec 2026): design presets and their
-- versions, the image library, and published period reports.
CREATE TABLE "ReportPreset" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "design" JSONB NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportPreset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReportPresetVersion" (
    "id" TEXT NOT NULL,
    "presetId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "design" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportPresetVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReportImage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "type" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportImage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PeriodReport" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "from" TIMESTAMP(3) NOT NULL,
    "to" TIMESTAMP(3) NOT NULL,
    "clientId" TEXT,
    "content" JSONB NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PeriodReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ReportPreset_kind_idx" ON "ReportPreset"("kind");

CREATE UNIQUE INDEX "ReportPresetVersion_presetId_version_key" ON "ReportPresetVersion"("presetId", "version");

CREATE INDEX "PeriodReport_kind_from_to_idx" ON "PeriodReport"("kind", "from", "to");

ALTER TABLE "ReportPresetVersion" ADD CONSTRAINT "ReportPresetVersion_presetId_fkey" FOREIGN KEY ("presetId") REFERENCES "ReportPreset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
