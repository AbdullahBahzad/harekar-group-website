-- The client's AOR outline, drawn on the map in the admin.
ALTER TABLE "ReportClient" ADD COLUMN "aorArea" JSONB;

-- Report settings: adjustable wording, sections and the cover photo.
CREATE TABLE "ReportSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "data" JSONB NOT NULL DEFAULT '{}',
    "coverPhoto" BYTEA,
    "coverPhotoType" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportSettings_pkey" PRIMARY KEY ("id")
);
