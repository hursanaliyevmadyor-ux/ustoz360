import { describe, expect, it } from "vitest";
import { CART_MAX, addToCart, cartKey, parseCart, removeFromCart, serializeCart, type CartEntry } from "./market-cart";

const id = (n: number) => `cm${String(n).padStart(8, "0")}x`; // 11 belgi: haqiqiy id'dan qisqa, lekin shakli to'g'ri
const entry = (n: number): CartEntry => ({ id: id(n), title: `Material ${n}` });

describe("parseCart", () => {
  it("bo'sh, buzilgan yoki ro'yxat bo'lmagan matn bo'sh savatcha beradi", () => {
    for (const raw of [null, undefined, "", "{", "null", "42", '"abc"', '{"id":"cm00000001x"}']) expect(parseCart(raw), String(raw)).toEqual([]);
  });
  it("to'g'ri yozuvlarni tartib bilan saqlaydi", () => {
    expect(parseCart(JSON.stringify([entry(1), entry(2)]))).toEqual([entry(1), entry(2)]);
  });
  it("noto'g'ri id, ob'ekt bo'lmagan yozuv va takrorlarni tashlaydi", () => {
    const raw = JSON.stringify([entry(1), { id: "qisqa", title: "x" }, { id: "../../etc/passwd", title: "x" }, { id: 5, title: "x" }, null, "matn", entry(1), entry(2)]);
    expect(parseCart(raw).map((e) => e.id)).toEqual([id(1), id(2)]);
  });
  it("nom kesiladi va bo'sh joydan tozalanadi; nom bo'lmasa bo'sh matn", () => {
    const [a, b] = parseCart(JSON.stringify([{ id: id(1), title: `  ${"a".repeat(300)}  ` }, { id: id(2) }]));
    expect(a.title).toHaveLength(120);
    expect(b.title).toBe("");
  });
  it(`${CART_MAX} tadan ortig'ini qabul qilmaydi`, () => {
    const many = Array.from({ length: CART_MAX + 20 }, (_, i) => entry(i));
    expect(parseCart(JSON.stringify(many))).toHaveLength(CART_MAX);
  });
  it("saqlash va qayta o'qish bir xil natija beradi (ortiqcha maydonlarsiz)", () => {
    const items = [entry(1), entry(2)];
    expect(parseCart(serializeCart([{ ...items[0], narx: 1 } as CartEntry, items[1]]))).toEqual(items);
    expect(serializeCart([{ ...items[0], narx: 1 } as CartEntry])).not.toContain("narx");
  });
});

describe("addToCart", () => {
  it("yangi materialni oxiriga qo'shadi va eski ro'yxatni o'zgartirmaydi", () => {
    const before = [entry(1)];
    const r = addToCart(before, entry(2));
    expect(r.result).toBe("added");
    expect(r.items).toEqual([entry(1), entry(2)]);
    expect(before).toEqual([entry(1)]);
  });
  it("shu material allaqachon bo'lsa 'exists'", () => {
    const before = [entry(1)];
    const r = addToCart(before, { id: id(1), title: "boshqa nom" });
    expect(r).toEqual({ items: before, result: "exists" });
  });
  it("savatcha to'lgan bo'lsa 'full'", () => {
    const full = Array.from({ length: CART_MAX }, (_, i) => entry(i));
    expect(addToCart(full, entry(999)).result).toBe("full");
    expect(addToCart(full, entry(0)).result).toBe("exists"); // takror: to'lganda ham avvalo 'exists'
  });
  it("noto'g'ri id 'invalid'", () => {
    expect(addToCart([], { id: "x", title: "a" }).result).toBe("invalid");
    expect(addToCart([], { id: "a/b/c/d/e/f/g/h", title: "a" }).result).toBe("invalid");
  });
});

describe("removeFromCart va cartKey", () => {
  it("faqat shu materialni olib tashlaydi", () => {
    expect(removeFromCart([entry(1), entry(2), entry(3)], id(2)).map((e) => e.id)).toEqual([id(1), id(3)]);
    expect(removeFromCart([entry(1)], id(9))).toEqual([entry(1)]);
  });
  it("har foydalanuvchiga alohida kalit", () => {
    expect(cartKey("u1")).not.toBe(cartKey("u2"));
    expect(cartKey("u1")).toBe(cartKey("u1"));
  });
});
