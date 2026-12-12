import { describe, expect, it } from "vitest";
import {
  ADMIN_LIST_STATUSES, DELETABLE, EDITABLE, MAX_PRICE_UZS, MAX_TAGS, PRODUCT_ACTIONS, PRODUCT_STATUSES, SELLER_ACTIONS, canProductTransition, dedupeTags,
  fmtUzs, makeSlug, productActionInput, productInput, productReviewInput, slugify, submitProblems, validatePrice,
} from "./productlogic";

describe("material holatlari", () => {
  it("qoralama va o'zgartirish so'ralgan tekshiruvga yuboriladi, boshqa holatdan yuborib bo'lmaydi", () => {
    expect(canProductTransition("DRAFT", "REVIEW")).toBe(true);
    expect(canProductTransition("CHANGES", "REVIEW")).toBe(true);
    for (const s of ["REVIEW", "APPROVED", "ON_SALE", "REJECTED", "SUSPENDED"]) expect(canProductTransition(s, "REVIEW"), s).toBe(false);
  });

  it("admin tekshiruvdagi materialni tasdiqlaydi, o'zgartirish so'raydi yoki rad etadi; qoralamani tasdiqlay olmaydi", () => {
    for (const to of ["APPROVED", "CHANGES", "REJECTED"]) expect(canProductTransition("REVIEW", to), to).toBe(true);
    for (const to of ["APPROVED", "ON_SALE", "REJECTED", "CHANGES"]) expect(canProductTransition("DRAFT", to), to).toBe(false);
    expect(canProductTransition("REJECTED", "REVIEW")).toBe(false); // rad etilgan yakuniy
    expect(canProductTransition("REJECTED", "APPROVED")).toBe(false);
  });

  it("sotuvga faqat tasdiqlangan chiqadi (admin tasdig'isiz sotuvga chiqib bo'lmaydi)", () => {
    expect(canProductTransition("APPROVED", "ON_SALE")).toBe(true);
    for (const s of ["DRAFT", "REVIEW", "CHANGES", "REJECTED", "SUSPENDED"]) expect(canProductTransition(s, "ON_SALE"), s).toBe(false);
  });

  it("to'xtatilgan material sotuvga o'zi qaytmaydi: tiklanganda APPROVED, sotuvchi qayta chiqaradi", () => {
    expect(canProductTransition("ON_SALE", "SUSPENDED")).toBe(true);
    expect(canProductTransition("APPROVED", "SUSPENDED")).toBe(true);
    expect(canProductTransition("SUSPENDED", "APPROVED")).toBe(true);
    expect(canProductTransition("SUSPENDED", "ON_SALE")).toBe(false);
  });

  it("tasdiqlangan mazmun qulflangan: tahrirlash uchun avval qoralamaga qaytariladi, bunda sotuvdan ham olinadi", () => {
    expect(EDITABLE).toEqual(["DRAFT", "CHANGES"]);
    expect(canProductTransition("APPROVED", "DRAFT")).toBe(true);
    expect(canProductTransition("ON_SALE", "DRAFT")).toBe(false); // avval sotuvdan olinadi
    expect(canProductTransition("ON_SALE", "APPROVED")).toBe(true);
    expect(canProductTransition("REVIEW", "DRAFT")).toBe(true); // qaytarib olish
  });

  it("hech bir holat o'ziga o'tmaydi; noma'lum holatdan o'tish yo'q", () => {
    for (const s of PRODUCT_STATUSES) expect(canProductTransition(s, s), s).toBe(false);
    expect(canProductTransition("???", "REVIEW")).toBe(false);
  });

  it("har amalning 'from' va 'to' holatlari ma'lum holatlar; sotuvchi amallari ro'yxati jadvaldagi sotuvchi amallariga teng", () => {
    for (const [name, a] of Object.entries(PRODUCT_ACTIONS)) {
      expect(PRODUCT_STATUSES, name).toContain(a.to);
      for (const f of a.from) expect(PRODUCT_STATUSES, name).toContain(f);
    }
    const seller = Object.entries(PRODUCT_ACTIONS).filter(([, a]) => a.by === "seller").map(([n]) => n).sort();
    expect([...SELLER_ACTIONS].sort()).toEqual(seller);
  });

  it("o'chirish faqat ommaga chiqmagan holatlarda; admin ro'yxatida qoralama yo'q", () => {
    expect(DELETABLE).toEqual(["DRAFT", "CHANGES", "REJECTED"]);
    for (const s of ["REVIEW", "APPROVED", "ON_SALE", "SUSPENDED"]) expect(DELETABLE as readonly string[], s).not.toContain(s);
    expect(ADMIN_LIST_STATUSES).not.toContain("DRAFT");
    expect(ADMIN_LIST_STATUSES).toHaveLength(PRODUCT_STATUSES.length - 1);
  });
});

describe("narx qoidasi", () => {
  it("0 bepul; pullik narx eng kam narxdan past bo'lmaydi; yuqori chegaradan oshmaydi", () => {
    expect(validatePrice(0, 5000)).toBeNull();
    expect(validatePrice(5000, 5000)).toBeNull();
    expect(validatePrice(4999, 5000)).toMatch(/kamida 5 000/);
    expect(validatePrice(MAX_PRICE_UZS, 0)).toBeNull();
    expect(validatePrice(MAX_PRICE_UZS + 1, 0)).toMatch(/oshmasin/);
  });

  it("kasr, manfiy va noaniq narx qabul qilinmaydi", () => {
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(validatePrice(bad, 0), String(bad)).toMatch(/butun/);
  });

  it("summani o'qish uchun minglar bo'shliq bilan ajratiladi", () => {
    expect(fmtUzs(0)).toBe("0");
    expect(fmtUzs(999)).toBe("999");
    expect(fmtUzs(15000)).toBe("15 000");
    expect(fmtUzs(10_000_000)).toBe("10 000 000");
  });
});

describe("material formasi tekshiruvi", () => {
  const ok = { title: "  5-sinf matematika testlari ", description: "Choraklik nazorat ishlari to'plami", categoryId: "cat1", proposedPriceUzs: 12000 };

  it("bo'sh joylar kesiladi; ixtiyoriy maydonlar bo'sh bo'lsa null", () => {
    expect(productInput.parse({ ...ok, subject: "  ", grade: "", topic: undefined })).toMatchObject({ title: "5-sinf matematika testlari", subject: null, grade: null, topic: null, tags: [] });
    expect(productInput.parse({ ...ok, subject: " Matematika " }).subject).toBe("Matematika");
  });

  it("nom kamida 3 belgi; narx butun, manfiy emas va chegaradan oshmaydi; kategoriya shart", () => {
    expect(productInput.safeParse({ ...ok, title: "ab" }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, title: "x".repeat(121) }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, proposedPriceUzs: -1 }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, proposedPriceUzs: 10.5 }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, proposedPriceUzs: MAX_PRICE_UZS + 1 }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, proposedPriceUzs: "5000" }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, categoryId: "" }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, proposedPriceUzs: 0 }).success).toBe(true);
  });

  it("teglar: takrorlar (katta-kichik harfsiz) olib tashlanadi, ko'pi bilan " + MAX_TAGS + " ta", () => {
    expect(productInput.parse({ ...ok, tags: ["Test", "test", " TEST ", "nazorat  ishi", ""] }).tags).toEqual(["Test", "nazorat ishi"]);
    expect(dedupeTags(["a", "A", "b", " ", "B"])).toEqual(["a", "b"]);
    expect(productInput.safeParse({ ...ok, tags: Array.from({ length: MAX_TAGS + 1 }, (_, i) => `t${i}`) }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, tags: ["x".repeat(31)] }).success).toBe(false);
  });

  it("tavsif 2000 belgidan oshmaydi, bo'sh bo'lishi mumkin (yuborishda talab qilinadi)", () => {
    expect(productInput.parse({ ...ok, description: undefined }).description).toBe("");
    expect(productInput.safeParse({ ...ok, description: "y".repeat(2001) }).success).toBe(false);
  });

  it("sotuvchi amali ro'yxatdagilardan biri; admin amallarini sotuvchi yuborolmaydi", () => {
    for (const a of SELLER_ACTIONS) expect(productActionInput.safeParse({ action: a }).success, a).toBe(true);
    for (const a of ["approve", "reject", "suspend", "restore", "changes", "delete", ""]) expect(productActionInput.safeParse({ action: a }).success, a).toBe(false);
  });

  it("admin qarori: o'zgartirish so'rash, rad etish va to'xtatish uchun sabab shart; tasdiqlashda narx ixtiyoriy", () => {
    expect(productReviewInput.safeParse({ action: "approve" }).success).toBe(true);
    expect(productReviewInput.parse({ action: "approve", priceUzs: 9000 })).toEqual({ action: "approve", priceUzs: 9000 });
    expect(productReviewInput.safeParse({ action: "approve", priceUzs: -5 }).success).toBe(false);
    expect(productReviewInput.safeParse({ action: "approve", priceUzs: 1.5 }).success).toBe(false);
    for (const a of ["changes", "reject", "suspend"]) {
      expect(productReviewInput.safeParse({ action: a }).success, a).toBe(false);
      expect(productReviewInput.safeParse({ action: a, reason: "  " }).success, a).toBe(false);
      expect(productReviewInput.safeParse({ action: a, reason: "Sifat past" }).success, a).toBe(true);
    }
    expect(productReviewInput.safeParse({ action: "restore" }).success).toBe(true);
    expect(productReviewInput.safeParse({ action: "submit" }).success).toBe(false);
  });
});

describe("slug", () => {
  it("o'zbekcha va kirill sarlavhadan lotin slug; apostrof tushadi; juda uzun bo'lmaydi", () => {
    expect(slugify("5-sinf: O'zbekiston tarixi")).toBe("5-sinf-ozbekiston-tarixi");
    expect(slugify("Математика 5 синф")).toBe("matematika-5-sinf");
    expect(slugify("  !!!  ")).toBe("material");
    expect(slugify("so'z ".repeat(30)).length).toBeLessThanOrEqual(60);
    expect(slugify("bir ikki uch to'rt besh olti yetti sakkiz to'qqiz o'n").split("-")).toHaveLength(8);
  });

  it("noyob qo'shimchani chaqiruvchi beradi", () => {
    expect(makeSlug("Test varaqlari", "ab12cd")).toBe("test-varaqlari-ab12cd");
    expect(makeSlug("???", "x1y2z3")).toBe("material-x1y2z3");
  });
});

describe("tekshiruvga yuborishdan oldingi talablar", () => {
  const full = { title: "Matematika testi", description: "Choraklik nazorat ishi: 20 ta savol, javoblar bilan", proposedPriceUzs: 5000, hasMain: true };

  it("hammasi to'liq bo'lsa muammo yo'q", () => {
    expect(submitProblems(full, 0)).toEqual([]);
    expect(submitProblems({ ...full, proposedPriceUzs: 0 }, 5000)).toEqual([]);
  });

  it("asosiy fayl, tavsif va narx yetishmasa aniq aytiladi", () => {
    expect(submitProblems({ ...full, hasMain: false }, 0)).toEqual(["Asosiy faylni yuklang."]);
    expect(submitProblems({ ...full, description: "qisqa" }, 0)[0]).toMatch(/Tavsif kamida 20/);
    expect(submitProblems({ ...full, proposedPriceUzs: 100 }, 5000)[0]).toMatch(/kamida 5 000/);
    expect(submitProblems({ title: "", description: "", proposedPriceUzs: -1, hasMain: false }, 0)).toHaveLength(4);
  });
});
