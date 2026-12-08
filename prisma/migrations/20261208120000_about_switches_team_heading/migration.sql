-- About page: show/hide Mission & Vision and Our Team, and the Our Team heading text.
ALTER TABLE "SiteContent" ADD COLUMN "showMissionVision" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SiteContent" ADD COLUMN "showTeam" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SiteContent" ADD COLUMN "showTeamHeading" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SiteContent" ADD COLUMN "teamEyebrowEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamEyebrowAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamEyebrowKu" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamTitleEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamTitleAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamTitleKu" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamSubtitleEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamSubtitleAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "teamSubtitleKu" TEXT;

-- Site content: which fields and sections are switched off.
ALTER TABLE "SiteContent" ADD COLUMN "hidden" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Home: the "Since 2008" texts and the numbers list.
ALTER TABLE "SiteContent" ADD COLUMN "factsEyebrowEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsEyebrowAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsEyebrowKu" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsTitleEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsTitleAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsTitleKu" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsTitleHighlightEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsTitleHighlightAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsTitleHighlightKu" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsIntroEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsIntroAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsIntroKu" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsMoreEn" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsMoreAr" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "factsMoreKu" TEXT;
ALTER TABLE "SiteContent" ADD COLUMN "stats" JSONB;

-- "All texts": changed or hidden website texts, by message key.
ALTER TABLE "SiteContent" ADD COLUMN "texts" JSONB;

-- Who is emailed about new contact messages and job applications.
ALTER TABLE "SiteContent" ADD COLUMN "notifyContact" TEXT[] DEFAULT ARRAY[]::TEXT[], ADD COLUMN "notifyCareers" TEXT[] DEFAULT ARRAY[]::TEXT[];
