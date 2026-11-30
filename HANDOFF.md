# USTOZ 360: yangi sessiya uchun holat

Avval `CLAUDE.md` ni o'qing (qoidalar, ish tartibi, arxitektura). Bu fayl: nima tayyor va nima ochiq.

Repo: `hursanaliyevmadyor-ux/ustoz360` (`main`). Production: Vercel (`ustoz360.vercel.app`), baza: Supabase (pooler 6543, `?pgbouncer=true`). Eski Netlify yozuvlari (`netlify.toml`) endi ishlatilmaydi.

## Tayyor
- Next.js 15 + Prisma + PostgreSQL; modullar: USTOZ AI (diagnostika, testlar, xatolar daftari, bilim xaritasi, takrorlash), imtihon simulyatori, reyting, seminarlar, dars ishlanmasi, BILIMXONA, market, sinf, Telegram bot, admin.
- Kirish: email+parol, Google, Yandex, Telegram (kalitlar Vercel'da).
- AI: Claude (`ANTHROPIC_API_KEY`) va bepul AI shlyuzi (`FREE_LLM_*`), kunlik limitlar.
- Savollar banki: 535 savollik arxiv import qilindi, admin «bitalab tekshirish» va «ommaviy tasdiq» (`/admin/savollar`). Imtihonlar hozir faol emas.
- **Jonli dars xonasi** (LiveKit, bazasiz): video, ovozli chat, doska (asboblar, shakllar, grafik, shablonlar, sahifalar, fonlar, rasm), so'rovnoma (rasm, PDF, Word, Excel biriktirish), taymer, tasodifiy o'quvchi, davomat, dars rejasi, yulduzlar, e'lon, reaksiyalar, fanlar uchun sozlamalar, ovozli xabar. Batafsil: `docs/DARS-XONASI.md`, reja: `docs/DARS-REJA.md`.
- Telefon va Telegram: pastki menyuda «Dars», bosh sahifada «Jonli dars» kartasi, `/dars` da «Hozir dars boshlash», botda «Jonli dars o'tkazish», Telegram ichida «Chrome'da ochish».

## Ochiq
1. Jonli dars haqiqiy qurilmalarda (kompyuter + telefon + Telegram) foydalanuvchi sinovidan chiqmagan joylari: har bir deploydan keyin kamchiliklar ro'yxati yangilanadi.
2. Kutilayotgan: savollar bankidan mini-test, vazifa topshirish (baza va fayl saqlash uchun oldin ruxsat), guruhlarga bo'lish, darsni yozib olish, AI yordamchi, chizg'ich va burchak o'lchagich.
3. Imtihonlarni faollashtirish: foydalanuvchi qarori.
4. Brend nomi (USTOZ 360 yoki DarsgoAI): qaror yo'q (eski eslatma, hali ochiq bo'lishi mumkin).
5. Eski sozlash qadamlari (Google/Yandex/Telegram kalitlari, Supabase SQL skriptlari): `README.md` va `prisma/supabase-update-*.sql`; holati tekshirilmagan bo'lsa, foydalanuvchidan so'rang, kalit qiymatlarini so'ramang.

## Qoidalar (qisqa)
O'zbekcha qisqa javob; kalit/parolga tegmaslik; bazaga yozish, push, merge, deploy uchun aniq ruxsat («deploy qil»); soxta ma'lumot yo'q. To'liq ro'yxat: `CLAUDE.md`.
