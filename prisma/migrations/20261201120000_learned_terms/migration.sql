-- What the auto-filing learned from analysts' corrections.
CREATE TABLE "LearnedTerm" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "phrase" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "governorate" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearnedTerm_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LearnedTerm_kind_phrase_value_key" ON "LearnedTerm"("kind", "phrase", "value");
