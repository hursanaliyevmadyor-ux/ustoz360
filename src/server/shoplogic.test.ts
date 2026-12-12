import { describe, expect, it } from "vitest";
import { PRODUCT_STATUSES } from "./productlogic";
import { CART_MAX, cartInput, isOpenForSale, lineState, pageAccess, sumPayable, uniqueIds, type SaleFacts, type Viewer } from "./shoplogic";

const open: SaleFacts = { status: "ON_SALE", sellerId: "s1", sellerApproved: true, sectionEnabled: true };
const guest: Viewer = { id: null, isAdmin: false };
const stranger: Viewer = { id: "u9", isAdmin: false };
const owner: Viewer = { id: "s1", isAdmin: false };
const admin: Viewer = { id: "a1", isAdmin: true };

describe("isOpenForSale", () => {
  it("faqat uch shart birga bo'lganda ochiq", () => {
    expect(isOpenForSale(open)).toBe(true);
    expect(isOpenForSale({ ...open, sectionEnabled: false })).toBe(false);
    expect(isOpenForSale({ ...open, sellerApproved: false })).toBe(false);
    for (const status of PRODUCT_STATUSES.filter((s) => s !== "ON_SALE")) expect(isOpenForSale({ ...open, status }), status).toBe(false);
  });
});

describe("pageAccess", () => {
  it("ochiq material hammaga ko'rinadi (mehmon ham)", () => {
    for (const v of [guest, stranger, owner, admin]) expect(pageAccess(open, v)).toBe("public");
  });
  it("ochiq bo'lmasa: begona va mehmon uchun yo'q", () => {
    for (const status of PRODUCT_STATUSES.filter((s) => s !== "ON_SALE")) {
      expect(pageAccess({ ...open, status }, guest), status).toBeNull();
      expect(pageAccess({ ...open, status }, stranger), status).toBeNull();
    }
  });
  it("ochiq bo'lmasa: egasi hamma holatda ko'radi", () => {
    for (const status of PRODUCT_STATUSES.filter((s) => s !== "ON_SALE")) expect(pageAccess({ ...open, status }, owner), status).toBe("owner");
  });
  it("ochiq bo'lmasa: admin qoralamadan boshqasini ko'radi", () => {
    for (const status of PRODUCT_STATUSES.filter((s) => s !== "ON_SALE" && s !== "DRAFT")) expect(pageAccess({ ...open, status }, admin), status).toBe("admin");
    expect(pageAccess({ ...open, status: "DRAFT" }, admin)).toBeNull();
  });
  it("bo'lim yopiq yoki sotuvchi huquqi to'xtatilgan bo'lsa sotuvdagi material ham yashirin, lekin egasi va admin ko'radi", () => {
    for (const over of [{ sectionEnabled: false }, { sellerApproved: false }]) {
      const p = { ...open, ...over };
      expect(pageAccess(p, guest)).toBeNull();
      expect(pageAccess(p, stranger)).toBeNull();
      expect(pageAccess(p, owner)).toBe("owner");
      expect(pageAccess(p, admin)).toBe("admin");
    }
  });
  it("egasi admin bo'lsa ham 'owner' (o'z materiali)", () => {
    expect(pageAccess({ ...open, status: "DRAFT" }, { id: "s1", isAdmin: true })).toBe("owner");
  });
});

describe("lineState", () => {
  it("ochiq va boshqa sotuvchiniki: ok", () => expect(lineState(open, "u9")).toBe("ok"));
  it("o'z materiali: own", () => expect(lineState(open, "s1")).toBe("own"));
  it("allaqachon sotib olingan: owned (sotuvda bo'lsa ham, sotuvdan olingan bo'lsa ham)", () => {
    expect(lineState(open, "u9", true)).toBe("owned");
    expect(lineState({ ...open, status: "SUSPENDED" }, "u9", true)).toBe("owned");
    expect(lineState({ ...open, sectionEnabled: false }, "u9", true)).toBe("owned");
    expect(lineState(null, "u9", true)).toBe("unavailable"); // material butunlay yo'q
    expect(lineState(open, "u9", false)).toBe("ok");
  });
  it("sumPayable: sotib olingan qator jamiga kirmaydi", () => {
    expect(sumPayable([{ state: "ok", priceUzs: 100 }, { state: "owned", priceUzs: 500 }, { state: "own", priceUzs: 700 }, { state: "unavailable", priceUzs: 900 }])).toBe(100);
  });
  it("yo'q yoki ochiq emas: unavailable (o'ziniki bo'lsa ham)", () => {
    expect(lineState(null, "u9")).toBe("unavailable");
    expect(lineState({ ...open, status: "SUSPENDED" }, "u9")).toBe("unavailable");
    expect(lineState({ ...open, status: "APPROVED" }, "s1")).toBe("unavailable");
    expect(lineState({ ...open, sectionEnabled: false }, "u9")).toBe("unavailable");
    expect(lineState({ ...open, sellerApproved: false }, "u9")).toBe("unavailable");
  });
});

describe("sumPayable", () => {
  it("faqat 'ok' qatorlar yig'iladi", () => {
    expect(sumPayable([{ state: "ok", priceUzs: 9000 }, { state: "ok", priceUzs: 0 }, { state: "own", priceUzs: 5000 }, { state: "unavailable" }, { state: "ok", priceUzs: 1500 }])).toBe(10500);
    expect(sumPayable([])).toBe(0);
  });
  it("eng katta savatcha ham xavfsiz butun son", () => {
    expect(Number.isSafeInteger(sumPayable(Array.from({ length: CART_MAX }, () => ({ state: "ok" as const, priceUzs: 10_000_000 }))))).toBe(true);
  });
});

describe("cartInput va uniqueIds", () => {
  it("to'g'ri id'lar o'tadi, bo'sh ro'yxat ham", () => {
    expect(cartInput.parse({ ids: [] }).ids).toEqual([]);
    expect(cartInput.parse({ ids: ["  cm00000001x  "] }).ids).toEqual(["cm00000001x"]);
  });
  it("ko'p yoki noto'g'ri id rad etiladi", () => {
    expect(() => cartInput.parse({ ids: Array.from({ length: CART_MAX + 1 }, (_, i) => `cm${String(i).padStart(8, "0")}x`) })).toThrow();
    expect(() => cartInput.parse({ ids: ["qisqa"] })).toThrow();
    expect(() => cartInput.parse({ ids: ["x".repeat(41)] })).toThrow();
    expect(() => cartInput.parse({})).toThrow();
    expect(() => cartInput.parse({ ids: "cm00000001x" })).toThrow();
  });
  it("takrorlar tartibni saqlab bittaga keltiriladi", () => {
    expect(uniqueIds(["b", "a", "b", "c", "a"])).toEqual(["b", "a", "c"]);
  });
});
