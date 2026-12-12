import { describe, expect, it } from "vitest";
import { applicationReviewInput, canSellerTransition, catalogQueryInput, normalizeSearch, searchDocument, searchTokens, searchWhere, sellerApplicationInput, SELLER_STATUSES } from "./materiallogic";

describe("sotuvchi arizasi holatlari", () => {
  it("qoralama yuboriladi; yuborilgan tekshiruvga, tasdiqqa yoki rad etishga o'tadi", () => {
    expect(canSellerTransition("DRAFT", "SUBMITTED")).toBe(true);
    for (const to of ["REVIEW", "APPROVED", "REJECTED"]) expect(canSellerTransition("SUBMITTED", to)).toBe(true);
    for (const to of ["APPROVED", "REJECTED"]) expect(canSellerTransition("REVIEW", to)).toBe(true);
  });

  it("rad etilgan qayta yuborishi mumkin, tasdiqlanmagan sotuvchi to'xtatilmaydi", () => {
    expect(canSellerTransition("REJECTED", "SUBMITTED")).toBe(true);
    expect(canSellerTransition("REJECTED", "APPROVED")).toBe(false);
    expect(canSellerTransition("DRAFT", "APPROVED")).toBe(false);
    expect(canSellerTransition("SUBMITTED", "SUSPENDED")).toBe(false);
  });

  it("tasdiqlangan to'xtatiladi va tiklanadi; boshqa o'tish yo'q", () => {
    expect(canSellerTransition("APPROVED", "SUSPENDED")).toBe(true);
    expect(canSellerTransition("SUSPENDED", "APPROVED")).toBe(true);
    expect(canSellerTransition("APPROVED", "REJECTED")).toBe(false);
    expect(canSellerTransition("???", "APPROVED")).toBe(false);
    for (const s of SELLER_STATUSES) expect(canSellerTransition(s, s)).toBe(false);
  });
});

describe("ariza va admin qarori tekshiruvi", () => {
  it("do'kon nomi 3–60 belgi; tavsif ixtiyoriy; rozilik standart: yo'q", () => {
    expect(sellerApplicationInput.parse({ shopName: "  Matematika olami " })).toEqual({ shopName: "Matematika olami", about: "", consent: false });
    expect(sellerApplicationInput.safeParse({ shopName: "ab" }).success).toBe(false);
    expect(sellerApplicationInput.safeParse({ shopName: "x".repeat(61) }).success).toBe(false);
    expect(sellerApplicationInput.safeParse({ shopName: "Yaxshi nom", about: "y".repeat(501) }).success).toBe(false);
  });

  it("rad etish va to'xtatish uchun sabab shart, tasdiqlash uchun shart emas", () => {
    expect(applicationReviewInput.safeParse({ action: "approve" }).success).toBe(true);
    expect(applicationReviewInput.safeParse({ action: "reject" }).success).toBe(false);
    expect(applicationReviewInput.safeParse({ action: "reject", reason: "  " }).success).toBe(false);
    expect(applicationReviewInput.safeParse({ action: "suspend", reason: "Mualliflik huquqi buzilgan" }).success).toBe(true);
    expect(applicationReviewInput.safeParse({ action: "delete" }).success).toBe(false);
  });

  it("katalog so'rovi: sahifa standart 1, noto'g'ri qiymat rad etiladi", () => {
    expect(catalogQueryInput.parse({}).page).toBe(1);
    expect(catalogQueryInput.parse({ page: "3", price: "free" })).toMatchObject({ page: 3, price: "free" });
    expect(catalogQueryInput.safeParse({ price: "arzon" }).success).toBe(false);
    expect(catalogQueryInput.safeParse({ page: "0" }).success).toBe(false);
  });
});

describe("qidiruv matnini normallashtirish", () => {
  it("apostrof variantlari bir xil natija beradi", () => {
    for (const v of ["o'qish", "o‘qish", "o’qish", "oʻqish", "oʼqish", "o`qish", "o´qish", "oqish"]) expect(normalizeSearch(v)).toBe("oqish");
  });

  it("kirill lotinga o'giriladi", () => {
    expect(normalizeSearch("Ўқиш матнлари")).toBe("oqish matnlari");
    expect(normalizeSearch("Математика, 3-синф")).toBe("matematika 3 sinf");
    expect(normalizeSearch("Ҳаракат ва ғоя")).toBe("harakat va goya");
  });

  it("belgilar va ortiqcha bo'shliqlar olib tashlanadi", () => {
    expect(normalizeSearch("  3-sinf:   kasrlar!!  ")).toBe("3 sinf kasrlar");
    expect(normalizeSearch("")).toBe("");
    expect(normalizeSearch("!!!")).toBe("");
  });

  it("so'zlar takrorsiz va ko'pi bilan 6 ta", () => {
    expect(searchTokens("3-sinf kasrlar 3 SINF")).toEqual(["3", "sinf", "kasrlar"]);
    expect(searchTokens("a b c d e f g h")).toHaveLength(6);
    expect(searchTokens("   ")).toEqual([]);
  });

  it("mahsulot matni boshida bo'shliq bilan, so'z boshi bo'yicha moslashadi", () => {
    const doc = searchDocument({ title: "Kasrlar bo'yicha test", subject: "Matematika", grade: "3-sinf", tags: ["kasr", "test"], category: "Testlar va baholash", subcategory: "Mavzuli test" });
    expect(doc.startsWith(" ")).toBe(true);
    const has = (q: string) => searchWhere(searchTokens(q)).every((w) => doc.includes(w.searchText.contains));
    expect(has("3-sinf kasrlar")).toBe(true);
    expect(has("matematika test")).toBe(true);
    expect(has("KASR")).toBe(true);
    expect(has("sinf 5")).toBe(false);
    expect(has("tematika")).toBe(false); // so'z o'rtasidan emas, so'z boshidan
  });

  it("bo'sh so'rov shart qo'ymaydi", () => {
    expect(searchWhere(searchTokens(""))).toEqual([]);
  });
});
