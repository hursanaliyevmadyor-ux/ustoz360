# USTOZ 360: Claude uchun loyiha xotirasi

Bu fayl yangi Claude sessiyasi (boshqa akkaunt ham) loyihada **bir xil** ishlashi uchun. Avval shuni, keyin `HANDOFF.md` va kerakli `docs/*.md` ni o'qing.

## Loyiha
O'qituvchilar platformasi: diagnostika va testlar, USTOZ AI, imtihon simulyatori, reyting, seminarlar, dars ishlanmalari, kutubxona (BILIMXONA), market, Telegram bot, **jonli dars xonasi** (video, ovoz, doska, so'rovnoma).
- Stek: Next.js 15 (App Router) + TypeScript + Tailwind + Radix, Prisma + PostgreSQL (Supabase), LiveKit Cloud (jonli dars).
- Repo: `hursanaliyevmadyor-ux/ustoz360`, asosiy shox `main`. Production: Vercel loyiha `ustoz360-loyiha` (`prj_3XY761fs7WmSswuVq5ImzHgY7EDY`, jamoa `team_47RZ3YrhqAq2F2A89cTrKSyj`), manzil `https://ustoz360.vercel.app`. `main` ga qo'shilsa Vercel o'zi quradi. (`netlify.toml` eski, ishlatilmaydi.)
- Muhit o'zgaruvchilari faqat Vercel'da turadi. Nomlari `.env.example` da; jonli dars uchun: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `AUTH_SECRET` (>= 32 belgi).

## Foydalanuvchi bilan ishlash qoidalari (o'zgarmas)
- Foydalanuvchi texnik emas, **o'zbekcha (lotin)** yozadi. Javob **qisqa o'zbekcha**, oddiy tilda, bosh harf va nuqta-vergul to'g'ri. Tayyor bo'lganda: nima o'zgardi, qanday sinab ko'rish, nima sinalmagan.
- **Ruxsatsiz qilmang:** bazaga SQL yozish (o'qish mumkin), `main` ga push, PR ochish va birlashtirish, deploy. «**deploy qil**» = PR ochish + squash merge + deploy qilishga aniq ruxsat. Har ish oxirida «Deploy qilaymi?» deb so'rang.
- Mayda narsalar uchun ruxsat so'ramang (masalan «Enter bosaymi?»); foydalanuvchi uxlab qolishi mumkin.
- **Kalit va parollarga tegmang:** env qiymatlarini o'qimang, chiqarmang, chatga yozdirmang. Kalitlarni foydalanuvchi o'zi Vercel'ga qo'yadi va «tayyor» deydi. Env'ni tekshirish kerak bo'lsa, faqat nomlarini ko'ring.
- Soxta ma'lumot yasamang. Demo bo'limlar «DEMO» deb belgilanadi. Sinalmagan narsani «ishlaydi» demang; sandbox'dan sinab bo'lmaydigan joyni (haqiqiy LiveKit, haqiqiy telefon, Telegram) ochiq ayting.
- Savollarni AI o'zi «tasdiqlamaydi»; faqat foydalanuvchi aniq aytganda (admin: «bitalab tekshirish», «ommaviy tasdiq»).
- Shaxsiy ma'lumotni (foydalanuvchi emaili, ismi) tashqi xizmatga, commit matniga, hujjatga yozmang.
- PowerShell skriptlarida faqat ASCII. Eski `Islomchik04/Anoramahkamova.uz` repo'si yo'q: ishlatmang.
- Commit matnida model nomi yozilmaydi; oxiriga sessiya ko'rsatgan `Co-Authored-By` va `Claude-Session` qatorlari qo'yiladi. Nusxa ko'chirilgan yangi akkauntda ularni o'sha akkaunt sessiyasiga mosla.
- **Baza qoidasi (RLS):** har yangi jadvalning SQL'iga (migration va `prisma/supabase-update-*.sql`) `ALTER TABLE "<Jadval>" ENABLE ROW LEVEL SECURITY;` qo'shiladi, siyosat (policy) yo'q: brauzerdan Supabase API orqali kirish ataylab yopiq, ilova esa Prisma bilan baza egasi roli orqali ulanadi. `QuestionReport` da bu unutilgan edi (2026-12-03 da tuzatildi: `20261203100000_security_fixes`). Yangi funksiya yozsangiz `SET search_path = ''` qo'shing. Tekshiruv: Supabase `list_tables` da hamma jadvalda `rls_enabled: true` bo'lsin.

## Ish tartibi
1. Yangi ish: `main` dan `feature/<qisqa-nom>` shoxi. Kod, testlar, `docs/` yangilanadi.
2. Tekshiruv (hammasi yashil bo'lishi shart): `npm test` (vitest), `npm run lint` (bu `tsc --noEmit`), `npx next build` (AUTH_SECRET 32+ belgi bilan). Build'dan oldin vaqtinchalik `src/app/zz-tmp` bo'lsa o'chiring (`.next/types` eski xatosi build'dan keyin o'tadi).
3. Commit va shoxni push qiling (Stop hook shuni talab qiladi). PR/merge faqat «deploy qil» dan keyin.
4. PR: `gh api repos/hursanaliyevmadyor-ux/ustoz360/pulls --input json` (faqat REST; GraphQL yopiq), squash merge: `gh api -X PUT .../pulls/N/merge -f merge_method=squash`.
5. Deploydan keyin Vercel MCP bilan tekshiring: `list_deployments` (sha bo'yicha) → `get_deployment` READY → `get_runtime_errors` bo'sh → `web_fetch_vercel_url https://ustoz360.vercel.app/api/dars/status` → `{"voice":true}`.
6. Foydalanuvchiga 2 qurilmada sinash ro'yxatini bering (kompyuterda ustoz, telefonda o'quvchi).

## Sinash usuli
- Toza mantiq alohida fayllarda va vitest bilan sinaladi (`src/lib/*.test.ts`, `src/server/*.test.ts`). Yangi qoida = yangi test.
- Brauzer sinovi: Playwright (o'rnatilgan, qayta o'rnatmang). `next dev -p 3111` ni soxta env bilan ishga tushiring (`AUTH_SECRET` 40 belgi, `LIVEKIT_URL=wss://dummy...`, `DATABASE_URL` soxta). Dars xonasi uchun vaqtinchalik `src/app/zz-tmp/page.tsx` ichida **soxta engine** (ikki sahifa `BroadcastChannel` orqali bog'lanadi) bilan sinaladi; sinovdan keyin o'chiring. Telefonni `isMobile` + kerakli `userAgent` (Telegram) bilan sinang.
- Sandbox'dan haqiqiy LiveKit, GitHub releases va ayrim saytlarga chiqib bo'lmaydi. Haqiqiy ulanish deploydan keyin foydalanuvchi qurilmasida tekshiriladi.

## Dars xonasi (`/dars`, `/d/[code]`): asosiy qarorlar
To'liq tavsif: `docs/DARS-XONASI.md`; reja: `docs/DARS-REJA.md`.
- **Bazasiz.** Xona havolasi imzolangan (`AUTH_SECRET`): kod + rejim (`s`,`e` video; `q`,`o` ovozli chat), o'quvchi imzosi `k`, ustozniki `h`. Ustoz faqat tizimga kirib xona yaratadi (`POST /api/dars/room`). Token: `/api/dars/token`, boshqaruv: `/api/dars/control`. Kodlar: `src/server/voicelogic.ts`, `voice.ts`.
- **Ustozning brauzeri holat manbai.** Doska, so'rovnoma, taymer, reja, yulduz, e'lon va fayl ustozda turadi va LiveKit ma'lumot kanalida yuboriladi (topic'lar: `class`, `act`, `board`, `bimg`, `react`, `voice`). Faqat token metadatasi bo'yicha `host` bo'lgan jo'natuvchidan holat qabul qilinadi. Yangi kirganga ustoz holatni qayta yuboradi. Sahifa yangilansa tozalanadi: hammasi xotirada.
- Fayllar: `src/lib/{board,class-tools,grapher,subjects,poll-file,blob-chunks,reactions,voice-clip,voice-mode,dars}.ts` (toza mantiq, testli); `src/components/dars/{voice-room,join-room,whiteboard,class-tools,use-class,room-ui,voice-engine,voice-note}.tsx|ts`; sahifalar `src/app/(app)/dars/page.tsx`, `src/app/d/[code]/page.tsx`.
- LiveKit ma'lumot paketi 15 KiB dan kichik bo'lishi shart (bo'laklar ~12 KB). Doska koordinatalari 0..10000 × 0..5625.
- Eval ishlatmang (grafik formulasi xavfsiz tahlilchi bilan), fayl turini nomga emas ichidagi belgiga qarab aniqlang, tashqaridan kelgan hamma narsani `parse*` bilan tekshiring.

## Savollar banki va imtihon (qisqa holat)
- `Question.answerStatus='VERIFIED'` = «bitalab tekshirilgan». Admin: `/admin/savollar` va `/admin/savollar/tekshiruv` (bitalab tekshirish, ommaviy tasdiq). API: `/api/admin/qbank/*`, kod `src/server/qbank*.ts`.
- 535 savollik arxiv import qilindi; rasmli 14 ta tashlandi, AI yozgan yoki o'zgartirgan 58 ta bazadan olib tashlandi (zaxira nusxa bilan), qolganlari tekshirilib, foydalanuvchi ko'rsatmasi bilan tasdiqlandi. **Imtihonlar hozir faol emas**, namunaviy imtihonlar o'chirilgan. Faollashtirish foydalanuvchi qaroriga bog'liq.
- Supabase bepul loyiha to'xtab qolishi mumkin: kerak bo'lsa Supabase MCP `restore_project` (avval foydalanuvchiga ayting).

## Kutilayotgan ishlar (foydalanuvchi bilan kelishilgan, hali yo'q)
Savollar bankidan mini-test (bazadan o'qish), vazifa topshirish (baza va fayl saqlash: oldin ruxsat), guruhlarga bo'lish, darsni yozib olish, AI yordamchi, chizg'ich va burchak o'lchagich, PDF/slayd ko'rsatish. Haqiqiy qurilmalarda sinovdan chiqqan kamchiliklar birinchi navbatda tuzatiladi.

## Yangi akkauntda boshlash (foydalanuvchi uchun)
1. Repo'ga kirish: yangi Gmail'ning GitHub akkauntini `hursanaliyevmadyor-ux/ustoz360` ga hamkor (collaborator) qilib qo'shing, yoki repo'ni shu akkauntga o'tkazing/fork qiling.
2. Claude'da GitHub'ni ulang va shu repo bilan Claude Code sessiyasini oching: bu `CLAUDE.md` o'zi yuklanadi.
3. Deploy va baza kerak bo'lsa: Vercel jamoasiga (`madiyor`), Supabase tashkilotiga va LiveKit loyihasiga yangi akkauntni taklif qiling, Claude'da Vercel va Supabase konnektorlarini ulang. Muhit kalitlari Vercel'da turibdi, ularni ko'chirish shart emas.
4. Yozishmalar tarixi ko'chmaydi: bilim shu fayllarda (`CLAUDE.md`, `HANDOFF.md`, `docs/`). Yangi sessiyada «CLAUDE.md va HANDOFF.md ni o'qib, qoidalar bo'yicha davom et» deb yozing.
