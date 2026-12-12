import { describe, expect, it } from "vitest";
import { COVER_MAX_BYTES, inspectCover } from "./coverimage";

/** FAQAT SINOV: tuzilmasi to'g'ri (dekodlanmaydigan) kichik JPG va PNG. */
function png(w: number, h: number, extra = 0): Buffer {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0); ihdr.write("IHDR", 4, "latin1"); ihdr.writeUInt32BE(w, 8); ihdr.writeUInt32BE(h, 12);
  const iend = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(extra), iend]);
}
function jpg(w: number, h: number, opts: { eoi?: boolean; sof?: boolean; app?: number } = {}): Buffer {
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  if (opts.app) { const a = Buffer.alloc(2 + 2 + opts.app); a[0] = 0xff; a[1] = 0xe0; a.writeUInt16BE(2 + opts.app, 2); parts.push(a); }
  if (opts.sof !== false) { const s = Buffer.alloc(2 + 2 + 6); s[0] = 0xff; s[1] = 0xc0; s.writeUInt16BE(8, 2); s[4] = 8; s.writeUInt16BE(h, 5); s.writeUInt16BE(w, 7); parts.push(s); }
  parts.push(Buffer.from([0xff, 0xda, 0x00, 0x02]));
  if (opts.eoi !== false) parts.push(Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
}
const err = (r: ReturnType<typeof inspectCover>) => (r.ok ? "" : r.error);

describe("muqova rasmi: to'g'ri fayllar", () => {
  it("JPG va PNG qabul qilinadi, o'lcham fayldan o'qiladi", () => {
    expect(inspectCover("a.jpg", jpg(800, 600))).toEqual({ ok: true, ext: "jpg", mime: "image/jpeg", width: 800, height: 600 });
    expect(inspectCover("a.jpeg", jpg(640, 480))).toMatchObject({ ok: true, ext: "jpg", width: 640, height: 480 });
    expect(inspectCover("A.PNG", png(1200, 800))).toEqual({ ok: true, ext: "png", mime: "image/png", width: 1200, height: 800 });
  });

  it("JPG: SOF'dan oldingi qo'shimcha bo'laklar (APP) o'tkazib yuboriladi", () => {
    expect(inspectCover("a.jpg", jpg(500, 300, { app: 40 }))).toMatchObject({ ok: true, width: 500, height: 300 });
  });
});

describe("muqova rasmi: rad etiladigan hollar", () => {
  it("boshqa kengaytma (SVG, GIF, WebP, PDF) va kengaytmasiz nom", () => {
    for (const n of ["a.svg", "a.gif", "a.webp", "a.pdf", "a", "a."]) expect(err(inspectCover(n, png(500, 500))), n).toMatch(/faqat JPG yoki PNG/);
  });

  it("kengaytma tarkibga mos emas yoki fayl rasm emas", () => {
    expect(err(inspectCover("a.png", jpg(500, 500)))).toMatch(/mos emas/);
    expect(err(inspectCover("a.jpg", png(500, 500)))).toMatch(/mos emas/);
    expect(err(inspectCover("a.png", Buffer.from("<svg onload=alert(1)>")))).toMatch(/haqiqiy JPG yoki PNG/);
    expect(err(inspectCover("a.jpg", Buffer.from("%PDF-1.4 ...")))).toMatch(/haqiqiy JPG yoki PNG/);
  });

  it("bo'sh va katta fayl", () => {
    expect(err(inspectCover("a.png", new Uint8Array(0)))).toBe("Fayl bo'sh.");
    expect(err(inspectCover("a.png", png(500, 500, COVER_MAX_BYTES)))).toBe("Muqova rasmi 2 MB dan oshmasin.");
    expect(inspectCover("a.png", png(500, 500, 1000)).ok).toBe(true);
  });

  it("buzilgan yoki to'liq bo'lmagan rasm", () => {
    expect(err(inspectCover("a.jpg", jpg(500, 500, { eoi: false })))).toMatch(/to'liq emas/);
    expect(err(inspectCover("a.jpg", jpg(500, 500, { sof: false })))).toMatch(/to'liq emas/);
    expect(err(inspectCover("a.png", png(500, 500).subarray(0, 20)))).toMatch(/to'liq emas/);
    const noEnd = png(500, 500); noEnd[noEnd.length - 5] = 0;
    expect(err(inspectCover("a.png", noEnd))).toMatch(/to'liq emas/);
  });

  it("juda kichik va juda katta o'lcham", () => {
    expect(err(inspectCover("a.png", png(199, 500)))).toMatch(/juda kichik/);
    expect(err(inspectCover("a.jpg", jpg(500, 100)))).toMatch(/juda kichik/);
    expect(inspectCover("a.png", png(200, 200)).ok).toBe(true);
    expect(err(inspectCover("a.png", png(6001, 500)))).toMatch(/juda katta/);
    expect(err(inspectCover("a.png", png(5000, 5001)))).toMatch(/juda katta/); // 25 mln pikseldan ko'p
    expect(inspectCover("a.png", png(5000, 5000)).ok).toBe(true);
  });
});
