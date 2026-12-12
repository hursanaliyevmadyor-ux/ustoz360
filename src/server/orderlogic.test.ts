import { describe, expect, it } from "vitest";
import { MAX_RECEIPTS_PER_ORDER, ORDER_STATE_LABEL, ORDER_STATE_TONE, type OrderState } from "../lib/market-orders";
import {
  MAX_ORDER_TOTAL_UZS, ORDER_TTL_HOURS, adminOrderFilter, approvePlan, buildOrderItems, canBuyerDownload, chooseProvider, createOrderInput, inspectReceipt,
  mockPaymentsAllowed, orderActions, orderExpiry, orderState, orderTitle, receiptDecisionInput, receiptPath, receiptUploadPlan, rejectPlan, shouldExpire,
} from "./orderlogic";
import { PAYMENT_STATUSES, canTransition } from "./paymentlogic";

const NOW = new Date("2026-12-09T10:00:00.000Z");
const later = new Date(NOW.getTime() + 3_600_000);
const earlier = new Date(NOW.getTime() - 3_600_000);

describe("soxta (mock) to'lov muhiti", () => {
  it("faqat development va test muhitida yoqiladi", () => {
    expect(mockPaymentsAllowed("development")).toBe(true);
    expect(mockPaymentsAllowed("test")).toBe(true);
  });
  it("ishlab chiqarishda va noma'lum muhitda hech qachon", () => {
    for (const env of ["production", "preview", "staging", "", undefined, "Production", "PRODUCTION"]) expect(mockPaymentsAllowed(env)).toBe(false);
  });
});

describe("to'lov usulini tanlash", () => {
  const base = { totalUzs: 50_000, mode: "off" as const, manualInstructions: "", webhookReady: false, nodeEnv: "production" as string | undefined };
  it("bepul buyurtma to'lov tizimiga bog'liq emas", () => {
    for (const mode of ["off", "manual", "provider"] as const) expect(chooseProvider({ ...base, totalUzs: 0, mode })).toEqual({ ok: true, provider: "free" });
  });
  it("chek bilan to'lash: ko'rsatma yozilgan bo'lsa", () => {
    expect(chooseProvider({ ...base, mode: "manual", manualInstructions: "Karta: ..." })).toEqual({ ok: true, provider: "manual" });
  });
  it("chek bilan to'lash: ko'rsatma bo'sh bo'lsa yopiq (rekvizit o'ylab topilmaydi), ishlab chiqishda ham soxta to'lovga tushmaydi", () => {
    for (const nodeEnv of ["production", "development"]) {
      for (const manualInstructions of ["", "   \n "]) {
        const r = chooseProvider({ ...base, mode: "manual", manualInstructions, nodeEnv });
        expect(r).toMatchObject({ ok: false, status: 503, code: "payments_no_instructions" });
      }
    }
  });
  it("provayder kalitlari ulangan bo'lsa webhook; ulanmagan bo'lsa ishlab chiqarishda xato", () => {
    expect(chooseProvider({ ...base, mode: "provider", webhookReady: true })).toEqual({ ok: true, provider: "webhook" });
    expect(chooseProvider({ ...base, mode: "provider", webhookReady: false })).toMatchObject({ ok: false, status: 503, code: "payments_off" });
  });
  it("to'lov o'chiq: ishlab chiqarishda xato, ishlab chiqish va testda soxta to'lov", () => {
    expect(chooseProvider(base)).toMatchObject({ ok: false, status: 503, code: "payments_off" });
    expect(chooseProvider({ ...base, nodeEnv: undefined })).toMatchObject({ ok: false, code: "payments_off" });
    expect(chooseProvider({ ...base, nodeEnv: "development" })).toEqual({ ok: true, provider: "mock" });
    expect(chooseProvider({ ...base, nodeEnv: "test", mode: "provider" })).toEqual({ ok: true, provider: "mock" });
  });
  it("ishlab chiqarishda soxta usul hech qanday sozlamada chiqmaydi", () => {
    for (const mode of ["off", "manual", "provider"] as const)
      for (const webhookReady of [false, true])
        for (const manualInstructions of ["", "Karta"]) {
          const r = chooseProvider({ ...base, mode, webhookReady, manualInstructions });
          expect(r.ok && r.provider === "mock").toBe(false);
        }
  });
});

describe("buyurtma qatorlari", () => {
  const line = (priceUzs: number, id = "p1") => ({ productId: id, sellerId: "s1", title: `Material ${id}`, priceUzs });

  it("komissiya va ulush qotiriladi, yig'indi doim narxga teng", () => {
    const { items, totalUzs } = buildOrderItems([line(10_000, "a"), line(25_000, "b")], 1500);
    expect(totalUzs).toBe(35_000);
    expect(items[0]).toMatchObject({ unitPriceUzs: 10_000, commissionBps: 1500, platformShareUzs: 1500, sellerShareUzs: 8500 });
    expect(items[1]).toMatchObject({ unitPriceUzs: 25_000, platformShareUzs: 3750, sellerShareUzs: 21_250 });
  });
  it("platforma ulushi pastga yaxlitlanadi, qoldiq sotuvchiga qoladi", () => {
    const [i] = buildOrderItems([line(999)], 1500).items;
    expect(i.platformShareUzs).toBe(149);
    expect(i.sellerShareUzs).toBe(850);
    expect(i.platformShareUzs + i.sellerShareUzs).toBe(999);
  });
  it("har qanday narx va komissiyada ulushlar yig'indisi narxga teng (baza tekshiruvi bilan mos)", () => {
    for (const bps of [0, 1, 1500, 2500, 5000, 10_000])
      for (const price of [0, 1, 7, 99, 999, 1000, 12_345, 99_999, 10_000_000]) {
        const [i] = buildOrderItems([line(price)], bps).items;
        expect(i.platformShareUzs).toBeGreaterThanOrEqual(0);
        expect(i.sellerShareUzs).toBeGreaterThanOrEqual(0);
        expect(i.platformShareUzs + i.sellerShareUzs).toBe(price);
      }
  });
  it("bepul qator narxi 0, ulushlar 0", () => {
    const { items, totalUzs } = buildOrderItems([line(0)], 1500);
    expect(totalUzs).toBe(0);
    expect(items[0]).toMatchObject({ unitPriceUzs: 0, platformShareUzs: 0, sellerShareUzs: 0 });
  });
  it("noto'g'ri narx yoki komissiya rad etiladi, juda katta jami ham", () => {
    expect(() => buildOrderItems([line(-1)], 1500)).toThrow(RangeError);
    expect(() => buildOrderItems([line(1.5)], 1500)).toThrow(RangeError);
    expect(() => buildOrderItems([line(100)], 10_001)).toThrow(RangeError);
    expect(() => buildOrderItems(Array.from({ length: 3 }, (_, n) => line(MAX_ORDER_TOTAL_UZS, `x${n}`)), 1500)).toThrow(RangeError);
  });
  it("to'lov yozuvidagi nom", () => {
    expect(orderTitle(["Dars ishlanmasi"])).toBe("«Dars ishlanmasi»");
    expect(orderTitle(["A", "B", "C"])).toBe("«A» va yana 2 ta");
    expect(orderTitle([])).toBe("«Material»");
    expect(orderTitle(["x".repeat(200)]).length).toBeLessThan(90);
  });
});

describe("buyurtma so'rovi", () => {
  const ok = { ids: ["prod-aaaa1", "prod-bbbb2"], key: "k-1234567890", expectedTotalUzs: 35_000 };
  it("to'g'ri so'rov o'tadi", () => {
    expect(createOrderInput.safeParse(ok).success).toBe(true);
    expect(createOrderInput.safeParse({ ...ok, expectedTotalUzs: 0 }).success).toBe(true);
  });
  it("bo'sh savatcha, ko'p material, noto'g'ri id va kalit rad etiladi", () => {
    expect(createOrderInput.safeParse({ ...ok, ids: [] }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, ids: Array.from({ length: 31 }, (_, n) => `prod-${String(n).padStart(6, "0")}`) }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, ids: ["x"] }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, key: "qisqa" }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, key: "bo'sh joy bor kalit" }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, key: "x".repeat(65) }).success).toBe(false);
  });
  it("summa butun, manfiy emas va chegaradan oshmasin", () => {
    for (const expectedTotalUzs of [-1, 1.5, MAX_ORDER_TOTAL_UZS + 1, Number.NaN, "100"]) expect(createOrderInput.safeParse({ ...ok, expectedTotalUzs }).success).toBe(false);
    expect(createOrderInput.safeParse({ ids: ok.ids, key: ok.key }).success).toBe(false);
  });
});

describe("buyurtma holati va muddati", () => {
  const st = (paymentStatus: string, expiresAt = later, pendingReceipts = 0) => orderState({ paymentStatus, expiresAt, pendingReceipts }, NOW);

  it("to'lov holatidan hosil bo'ladi", () => {
    expect(st("PAID")).toBe("paid");
    expect(st("REFUNDED")).toBe("refunded");
    expect(st("CANCELED")).toBe("canceled");
    expect(st("FAILED")).toBe("failed");
    expect(st("EXPIRED")).toBe("expired");
    expect(st("REVIEW")).toBe("review");
  });
  it("kutilayotgan to'lov: chek bor → checking; muddati o'tgan → expired; aks holda pay", () => {
    expect(st("PENDING")).toBe("pay");
    expect(st("PENDING", later, 1)).toBe("checking");
    expect(st("PENDING", earlier)).toBe("expired");
    expect(st("PENDING", NOW)).toBe("expired");
    expect(st("PENDING", earlier, 2)).toBe("checking"); // tekshiruvdagi buyurtma muddati bilan tugamaydi: admin hal qiladi
  });
  it("noma'lum to'lov holati to'langan ham, to'lanmagan ham hisoblanmaydi", () => {
    expect(st("???")).toBe("review");
    expect(st("")).toBe("review");
  });
  it("to'langan buyurtma muddati o'tgani bilan o'zgarmaydi", () => {
    expect(st("PAID", earlier)).toBe("paid");
    expect(st("REFUNDED", earlier)).toBe("refunded");
  });
  it("har holatning nomi va rangi bor", () => {
    const states: OrderState[] = ["pay", "checking", "review", "paid", "canceled", "expired", "failed", "refunded"];
    for (const s of states) { expect(ORDER_STATE_LABEL[s].length).toBeGreaterThan(2); expect(ORDER_STATE_TONE[s]).toBeTruthy(); }
    expect(Object.keys(ORDER_STATE_LABEL).sort()).toEqual([...states].sort());
  });
  it("muddati tugash: faqat kutilayotgan, muddati o'tgan va cheksiz buyurtma", () => {
    const sx = (paymentStatus: string, expiresAt: Date, pendingReceipts = 0) => shouldExpire({ paymentStatus, expiresAt, pendingReceipts }, NOW);
    expect(sx("PENDING", earlier)).toBe(true);
    expect(sx("PENDING", NOW)).toBe(true);
    expect(sx("PENDING", later)).toBe(false);
    expect(sx("PENDING", earlier, 1)).toBe(false);
    for (const s of PAYMENT_STATUSES.filter((x) => x !== "PENDING")) expect(sx(s, earlier)).toBe(false);
  });
  it("muddati to'lov holatlar mashinasiga mos: kutilayotgan buyurtma EXPIRED ga o'ta oladi", () => {
    expect(canTransition("PENDING", "EXPIRED")).toBe(true);
    expect(orderExpiry(NOW).getTime() - NOW.getTime()).toBe(ORDER_TTL_HOURS * 3_600_000);
  });
});

describe("yuklab olish huquqi", () => {
  it("faqat to'langan buyurtma va tekshirilgan material", () => {
    expect(canBuyerDownload("PAID", "ON_SALE")).toBe(true);
    expect(canBuyerDownload("PAID", "APPROVED")).toBe(true);
  });
  it("to'lanmagan, bekor qilingan, qaytarilgan buyurtmada yo'q", () => {
    for (const p of PAYMENT_STATUSES.filter((s) => s !== "PAID")) expect(canBuyerDownload(p, "ON_SALE")).toBe(false);
  });
  it("tahrirdagi, tekshiruvdagi, rad etilgan yoki to'xtatilgan material fayli xaridorga berilmaydi", () => {
    for (const s of ["DRAFT", "REVIEW", "CHANGES", "REJECTED", "SUSPENDED", "???"]) expect(canBuyerDownload("PAID", s)).toBe(false);
  });
});

describe("chek yuklash qoidasi", () => {
  it("faqat chek bilan to'lanadigan buyurtmaga", () => {
    for (const m of ["free", "mock", "webhook"] as const) expect(receiptUploadPlan("PENDING", m)).toMatchObject({ allowed: false });
    expect(receiptUploadPlan("PENDING", "manual")).toEqual({ allowed: true, moveToReview: false });
  });
  it("tekshiruvdagi buyurtmaga ham; muddati tugaganiga yuklansa tekshiruvga o'tadi", () => {
    expect(receiptUploadPlan("REVIEW", "manual")).toEqual({ allowed: true, moveToReview: false });
    expect(receiptUploadPlan("EXPIRED", "manual")).toEqual({ allowed: true, moveToReview: true });
  });
  it("to'langan, qaytarilgan, bekor qilingan va rad etilgan buyurtmaga yuklanmaydi", () => {
    for (const s of ["PAID", "REFUNDED", "CANCELED", "FAILED", "???"]) expect(receiptUploadPlan(s, "manual")).toMatchObject({ allowed: false });
  });
  it("tekshiruvga o'tish to'lov holatlar mashinasiga mos", () => {
    expect(canTransition("EXPIRED", "REVIEW")).toBe(true);
  });
});

describe("buyurtma tugmalari", () => {
  const a = (state: OrderState, method: "free" | "mock" | "manual" | "webhook", paymentStatus: string, receiptCount = 0, nodeEnv: string | undefined = "development") =>
    orderActions({ state, method, paymentStatus, receiptCount, nodeEnv });

  it("bekor qilish: faqat to'lov kutilayotganda (chek tekshiruvda bo'lsa faqat admin hal qiladi)", () => {
    expect(a("pay", "manual", "PENDING").canCancel).toBe(true);
    for (const s of ["checking", "review", "paid", "canceled", "expired", "failed", "refunded"] as const) expect(a(s, "manual", "PENDING", 1).canCancel).toBe(false);
  });
  it("chek yuklash: chek bilan to'lanadigan, ochiq buyurtmada va chek soni chegaradan oshmaganda", () => {
    expect(a("pay", "manual", "PENDING").canUploadReceipt).toBe(true);
    expect(a("checking", "manual", "PENDING", 1).canUploadReceipt).toBe(true);
    expect(a("expired", "manual", "EXPIRED").canUploadReceipt).toBe(true);
    expect(a("checking", "manual", "PENDING", MAX_RECEIPTS_PER_ORDER).canUploadReceipt).toBe(false);
    expect(a("pay", "mock", "PENDING").canUploadReceipt).toBe(false);
    expect(a("paid", "manual", "PAID").canUploadReceipt).toBe(false);
  });
  it("soxta to'lov tugmasi: faqat mock usul, to'lov kutilayotganda va ishlab chiqish muhitida", () => {
    expect(a("pay", "mock", "PENDING").canMockPay).toBe(true);
    expect(a("pay", "mock", "PENDING", 0, "test").canMockPay).toBe(true);
    expect(a("pay", "mock", "PENDING", 0, "production").canMockPay).toBe(false);
    // (a() ning standart qiymati bor, shuning uchun noma'lum muhitni to'g'ridan-to'g'ri beramiz)
    expect(orderActions({ state: "pay", method: "mock", paymentStatus: "PENDING", receiptCount: 0, nodeEnv: undefined }).canMockPay).toBe(false);
    expect(a("pay", "manual", "PENDING").canMockPay).toBe(false);
    expect(a("paid", "mock", "PAID").canMockPay).toBe(false);
  });
});

describe("chekni tekshirish", () => {
  const pad = (head: number[], n = 300) => Uint8Array.from([...head, ...new Array(n).fill(7)]);
  const png = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpg = pad([0xff, 0xd8, 0xff, 0xe0]);
  const pdf = (body = "") => new TextEncoder().encode(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${body}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`);

  it("haqiqiy PNG, JPG (jpeg kengaytmasi ham) va PDF qabul qilinadi", () => {
    expect(inspectReceipt("chek.png", png)).toEqual({ ok: true, ext: "png", mime: "image/png" });
    expect(inspectReceipt("chek.JPG", jpg)).toEqual({ ok: true, ext: "jpg", mime: "image/jpeg" });
    expect(inspectReceipt("chek.jpeg", jpg)).toEqual({ ok: true, ext: "jpg", mime: "image/jpeg" });
    expect(inspectReceipt("chek.pdf", pdf())).toEqual({ ok: true, ext: "pdf", mime: "application/pdf" });
  });
  it("boshqa turdagi fayllar rad etiladi", () => {
    for (const name of ["chek.exe", "chek.html", "chek.svg", "chek.gif", "chek.docx", "chek", "chek.png.exe"]) expect(inspectReceipt(name, png)).toMatchObject({ ok: false });
  });
  it("kengaytmasi rasm, ichi esa boshqa narsa bo'lsa rad etiladi", () => {
    expect(inspectReceipt("chek.png", new TextEncoder().encode("<html><script>alert(1)</script></html>".padEnd(300, " ")))).toMatchObject({ ok: false });
    expect(inspectReceipt("chek.png", jpg)).toMatchObject({ ok: false });
    expect(inspectReceipt("chek.jpg", png)).toMatchObject({ ok: false });
    expect(inspectReceipt("chek.pdf", png)).toMatchObject({ ok: false });
  });
  it("bo'sh, juda kichik va juda katta fayl rad etiladi", () => {
    expect(inspectReceipt("chek.png", new Uint8Array(0))).toMatchObject({ ok: false, error: "Fayl bo'sh." });
    expect(inspectReceipt("chek.png", Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toMatchObject({ ok: false });
    expect(inspectReceipt("chek.png", png, 100)).toMatchObject({ ok: false });
    expect(inspectReceipt("chek.jpg", jpg, 299)).toMatchObject({ ok: false });
    expect(inspectReceipt("chek.jpg", jpg, 304)).toMatchObject({ ok: true });
  });
  it("faol tarkibli (skript, ilova) PDF rad etiladi, buzilgan PDF ham", () => {
    expect(inspectReceipt("chek.pdf", pdf("<< /S /JavaScript /JS (app.alert(1)) >>"))).toMatchObject({ ok: false });
    expect(inspectReceipt("chek.pdf", new TextEncoder().encode("%PDF-1.4\nbuzilgan"))).toMatchObject({ ok: false });
  });
  it("ombor yo'li serverda tuziladi va xavfsiz", () => {
    expect(receiptPath("pay1", "abcdef0123456789abcdef", "png")).toBe("receipts/pay1/abcdef0123456789.png");
    expect(receiptPath("pay1", "abcdef0123456789abcdef", "pdf")).not.toContain("..");
  });
});

describe("admin qarori", () => {
  it("tasdiqlash sababsiz, rad etish sabab bilan", () => {
    expect(receiptDecisionInput.safeParse({ action: "approve" }).success).toBe(true);
    expect(receiptDecisionInput.safeParse({ action: "reject", reason: "Summa mos emas" }).success).toBe(true);
    expect(receiptDecisionInput.safeParse({ action: "reject" }).success).toBe(false);
    expect(receiptDecisionInput.safeParse({ action: "reject", reason: "   yo'q " }).success).toBe(false);
    expect(receiptDecisionInput.safeParse({ action: "reject", reason: "x".repeat(301) }).success).toBe(false);
    expect(receiptDecisionInput.safeParse({ action: "delete" }).success).toBe(false);
  });
  it("tasdiqlash rejasi to'lov holatlar mashinasiga mos", () => {
    expect(approvePlan("PENDING")).toEqual({ action: "confirm" });
    expect(approvePlan("REVIEW")).toEqual({ action: "confirm" });
    expect(approvePlan("EXPIRED")).toEqual({ action: "review_then_confirm" });
    expect(approvePlan("PAID")).toEqual({ action: "already" });
    for (const s of ["CANCELED", "FAILED", "REFUNDED", "???"]) expect(approvePlan(s)).toMatchObject({ action: "refuse" });
    // "confirm" bo'lgan holatlardan to'g'ridan-to'g'ri PAID ga o'tish mumkin; EXPIRED dan REVIEW orqali.
    expect(canTransition("PENDING", "PAID") && canTransition("REVIEW", "PAID")).toBe(true);
    expect(canTransition("EXPIRED", "PAID")).toBe(false);
    expect(canTransition("EXPIRED", "REVIEW") && canTransition("REVIEW", "PAID")).toBe(true);
  });
  it("rad etish rejasi", () => {
    expect(rejectPlan("PENDING")).toEqual({ ok: true, paymentTo: null });
    expect(rejectPlan("EXPIRED")).toEqual({ ok: true, paymentTo: null });
    expect(rejectPlan("REVIEW")).toEqual({ ok: true, paymentTo: "FAILED" });
    expect(canTransition("REVIEW", "FAILED")).toBe(true);
    for (const s of ["PAID", "CANCELED", "FAILED", "REFUNDED"]) expect(rejectPlan(s)).toMatchObject({ ok: false });
  });
  it("admin ro'yxati filtri: noma'lum qiymat 'attention' ga tushadi", () => {
    expect(adminOrderFilter("paid")).toBe("paid");
    expect(adminOrderFilter("all")).toBe("all");
    for (const v of [null, undefined, "", "x", "ATTENTION"]) expect(adminOrderFilter(v)).toBe("attention");
  });
});
