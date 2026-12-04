ALTER TABLE "ClassAssignmentInvite" ADD COLUMN "answers" JSONB;
ALTER TABLE "ClassAssignment" ADD COLUMN "paperQuestion" INTEGER NOT NULL DEFAULT 0;
