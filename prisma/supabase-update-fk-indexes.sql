-- Baza tezligi (Supabase tekshiruvi, 2026-12-03): tashqi kalit (FK) ustunlariga indekslar.
-- Indekssiz FK jadvallarni bog'lash va CASCADE o'chirishni sekinlashtiradi. Ko'p marta ishga tushirsa ham xavfsiz.
-- Nomlar Prisma qoidasi bo'yicha (Model_ustun_idx), schema.prisma dagi @@index bilan mos.
CREATE INDEX IF NOT EXISTS "AssessmentScore_studentId_idx" ON "AssessmentScore"("studentId");
CREATE INDEX IF NOT EXISTS "AuditLog_userId_idx" ON "AuditLog"("userId");
CREATE INDEX IF NOT EXISTS "CourseAccess_courseId_idx" ON "CourseAccess"("courseId");
CREATE INDEX IF NOT EXISTS "ErrorCard_questionId_idx" ON "ErrorCard"("questionId");
CREATE INDEX IF NOT EXISTS "LibraryFavorite_docId_idx" ON "LibraryFavorite"("docId");
CREATE INDEX IF NOT EXISTS "Payment_courseId_idx" ON "Payment"("courseId");
CREATE INDEX IF NOT EXISTS "PersonalQuestionCollection_importSessionId_idx" ON "PersonalQuestionCollection"("importSessionId");
CREATE INDEX IF NOT EXISTS "Question_topicId_idx" ON "Question"("topicId");
CREATE INDEX IF NOT EXISTS "QuestionReviewSubmission_userId_idx" ON "QuestionReviewSubmission"("userId");
CREATE INDEX IF NOT EXISTS "Topic_subjectId_idx" ON "Topic"("subjectId");
CREATE INDEX IF NOT EXISTS "TopicMastery_topicId_idx" ON "TopicMastery"("topicId");
CREATE INDEX IF NOT EXISTS "UserAnswer_questionId_idx" ON "UserAnswer"("questionId");
