-- Harekar's own trained text classifier.
CREATE TABLE "StoryModel" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryModel_pkey" PRIMARY KEY ("id")
);
