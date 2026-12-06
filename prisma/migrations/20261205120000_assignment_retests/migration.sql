ALTER TABLE "ClassAssignment" ADD COLUMN "originalId" TEXT REFERENCES "ClassAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ClassAssignment_originalId_idx" ON "ClassAssignment"("originalId");
