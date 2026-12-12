-- Xavfsizlik tuzatishlari (Supabase tekshiruvi, 2026-12-03). Ko'p marta ishga tushirsa ham xavfsiz.
-- 1) QuestionReport: Row Level Security yoqiladi (boshqa jadvallardagi kabi, siyosat yo'q).
--    Natija: Supabase'ning ochiq API'si (anon/authenticated) bu jadvalga kira olmaydi;
--    ilova (Prisma, baza egasi roli) RLS'ni chetlab o'tadi, shuning uchun ishlashi o'zgarmaydi.
ALTER TABLE "QuestionReport" ENABLE ROW LEVEL SECURITY;
-- 2) knowledge_audit_immutable(): qidiruv yo'li (search_path) qat'iy belgilanadi.
--    Funksiya faqat xato ko'taradi, xatti-harakati o'zgarmaydi.
ALTER FUNCTION public.knowledge_audit_immutable() SET search_path = '';
