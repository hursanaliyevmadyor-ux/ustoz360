ALTER TABLE "Seminar" ADD COLUMN "organizerId" TEXT, ADD COLUMN "roomCode" TEXT;
ALTER TABLE "Seminar" ADD CONSTRAINT "Seminar_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Seminar_roomCode_key" ON "Seminar"("roomCode");
CREATE INDEX "Seminar_organizerId_idx" ON "Seminar"("organizerId");
