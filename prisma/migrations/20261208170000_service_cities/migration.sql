-- The cities (office ids) where each service is offered, ticked in admin › Services.
ALTER TABLE "Service" ADD COLUMN "cities" TEXT[] DEFAULT ARRAY[]::TEXT[];
