-- "Our Team": members with trilingual text and a photo, edited in the admin.
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT,
    "nameKu" TEXT,
    "titleEn" TEXT NOT NULL,
    "titleAr" TEXT,
    "titleKu" TEXT,
    "bioEn" TEXT,
    "bioAr" TEXT,
    "bioKu" TEXT,
    "photoData" BYTEA,
    "photoType" TEXT,
    "lead" BOOLEAN NOT NULL DEFAULT false,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);
