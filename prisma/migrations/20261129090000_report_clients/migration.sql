-- Report clients: logo, emergency numbers and area of responsibility per client.
CREATE TABLE "ReportClient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logoData" BYTEA,
    "logoType" TEXT,
    "emergencyNumbers" TEXT,
    "aorName" TEXT,
    "aorGovernorates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportClient_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReportClient_name_key" ON "ReportClient"("name");
