ALTER TABLE "Seminar" ADD COLUMN "recordingUrl" TEXT, ADD COLUMN "presentationUrl" TEXT;

CREATE TABLE "SeminarRegistration" (
    "seminarId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attendedAt" TIMESTAMP(3),
    "certificateId" TEXT,
    CONSTRAINT "SeminarRegistration_pkey" PRIMARY KEY ("seminarId", "userId"),
    CONSTRAINT "SeminarRegistration_seminarId_fkey" FOREIGN KEY ("seminarId") REFERENCES "Seminar"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SeminarRegistration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SeminarRegistration_certificateId_key" ON "SeminarRegistration"("certificateId");
CREATE INDEX "SeminarRegistration_userId_idx" ON "SeminarRegistration"("userId");
ALTER TABLE "SeminarRegistration" ENABLE ROW LEVEL SECURITY;
