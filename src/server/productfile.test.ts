import { describe, expect, it } from "vitest";
import { FORMAT_MIME, PROXY_MAX_BYTES, effectiveMaxBytes, inspectProductFile, sha256Hex, zipEntries } from "./productfile";
import { buildZip, minimalOoxml, minimalPdf, relsXml } from "./zipfixture";

const MB = 1024 * 1024;
const inspect = (role: "MAIN" | "PREVIEW", name: string, bytes: Uint8Array, max = 4 * MB) => inspectProductFile(role, name, bytes, max);
const err = (r: ReturnType<typeof inspectProductFile>) => (r.ok ? "" : r.error);

describe("hajm chegarasi", () => {
  it("sozlamadagi chegara server orqali yuklash chegarasidan (4 MB) oshmaydi, kamida 1 MB", () => {
    expect(PROXY_MAX_BYTES).toBe(4 * MB);
    expect(effectiveMaxBytes(4)).toBe(4 * MB);
    expect(effectiveMaxBytes(50)).toBe(4 * MB);
    expect(effectiveMaxBytes(2.7)).toBe(2 * MB);
    for (const bad of [1, 0, -5, Number.NaN]) expect(effectiveMaxBytes(bad), String(bad)).toBe(1 * MB);
  });

  it("sha256 ma'lum qiymatga teng", () => {
    expect(sha256Hex(Buffer.from("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("umumiy qoidalar: kengaytma, bo'sh va katta fayl", () => {
  it("faqat PDF, DOCX, PPTX, XLSX; boshqa kengaytma va kengaytmasiz nom rad etiladi", () => {
    for (const n of ["a.txt", "a.exe", "a.docm", "a.xlsm", "a.doc", "a.zip", "a", "a."]) expect(err(inspect("MAIN", n, minimalPdf())), n).toMatch(/Faqat PDF, DOCX, PPTX yoki XLSX/);
  });

  it("kengaytma katta-kichik harfga bog'liq emas", () => {
    expect(inspect("MAIN", "Test.PDF", minimalPdf()).ok).toBe(true);
    expect(inspect("MAIN", "Test.DocX", minimalOoxml("docx")).ok).toBe(true);
  });

  it("bo'sh fayl va chegaradan katta fayl rad etiladi", () => {
    expect(err(inspect("MAIN", "a.pdf", new Uint8Array(0)))).toBe("Fayl bo'sh.");
    expect(err(inspect("MAIN", "a.pdf", Buffer.concat([minimalPdf(), Buffer.alloc(2 * MB)]), 2 * MB))).toBe("Fayl 2 MB dan oshmasin.");
    expect(inspect("MAIN", "a.pdf", minimalPdf(), 2 * MB).ok).toBe(true);
  });

  it("namuna (PREVIEW) faqat PDF", () => {
    expect(inspect("PREVIEW", "namuna.pdf", minimalPdf()).ok).toBe(true);
    expect(err(inspect("PREVIEW", "namuna.docx", minimalOoxml("docx")))).toBe("Namuna faqat PDF bo'lishi kerak.");
  });
});

describe("PDF", () => {
  it("to'g'ri PDF qabul qilinadi: tur, MIME va (ko'ringan bo'lsa) sahifalar soni", () => {
    expect(inspect("MAIN", "a.pdf", minimalPdf())).toEqual({ ok: true, format: "pdf", mime: FORMAT_MIME.pdf, pageCount: 1, warnings: [], links: [] });
  });

  it("nomi .pdf bo'lgan boshqa fayl (dastur, matn) rad etiladi: nomga emas, tarkibga qaraladi", () => {
    expect(err(inspect("MAIN", "a.pdf", Buffer.from("MZ\x90\x00 bu dastur edi")))).toBe("Fayl haqiqiy PDF emas.");
    expect(err(inspect("MAIN", "a.pdf", Buffer.from("oddiy matn")))).toBe("Fayl haqiqiy PDF emas.");
  });

  it("oxiri kesilgan PDF rad etiladi", () => {
    expect(err(inspect("MAIN", "a.pdf", Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n")))).toMatch(/to'liq emas/);
  });

  it("skript, ishga tushirish va ilova (faol tarkib) bor PDF rad etiladi", () => {
    for (const body of ["3 0 obj\n<< /S /JavaScript /JS (app.alert(1)) >>\nendobj", "4 0 obj\n<< /S /Launch /F (cmd.exe) >>\nendobj", "5 0 obj\n<< /Type /EmbeddedFile /Length 3 >>\nendobj", "6 0 obj\n<< /Subtype /RichMedia >>\nendobj"]) {
      expect(err(inspect("MAIN", "a.pdf", minimalPdf(body))), body).toMatch(/faol tarkib/);
    }
  });

  it("tasodifan o'xshash nom (/JavaScriptXYZ) va oddiy /JS qismi to'g'ri faylni rad etmaydi", () => {
    expect(inspect("MAIN", "a.pdf", minimalPdf("7 0 obj\n<< /JavaScriptXYZ 1 /JS 2 >>\nendobj")).ok).toBe(true);
  });

  it("tashqi havolalar ogohlantirish va domen ro'yxatida chiqadi (admin ko'radi), rad etilmaydi", () => {
    const r = inspect("MAIN", "a.pdf", minimalPdf("8 0 obj\n<< /S /URI /URI (https://t.me/kanal) >>\nendobj\n9 0 obj\n<< /URI (https://T.me/boshqa) >>\nendobj\n10 0 obj\n<< /URI (https://example.com/x?y=1) >>\nendobj"));
    expect(r).toMatchObject({ ok: true, links: ["t.me", "example.com"] });
    expect(r.ok && r.warnings).toEqual(["Faylda 3 ta tashqi havola bor."]);
  });

  it("sahifalar soni ko'rinmasa null (taxmin qilinmaydi); eng katta 'Pages' hisobi ildiz hisoblanadi", () => {
    const hidden = Buffer.from("%PDF-1.5\n1 0 obj\n<< /Type /ObjStm >>\nendobj\n%%EOF\n", "latin1");
    expect(inspect("MAIN", "a.pdf", hidden)).toMatchObject({ ok: true, pageCount: null });
    const nested = minimalPdf("11 0 obj\n<< /Type /Pages /Parent 2 0 R /Kids [] /Count 1 >>\nendobj\n12 0 obj\n<< /Type /Pages /Count 12 /Kids [3 0 R] >>\nendobj");
    expect(inspect("MAIN", "a.pdf", nested)).toMatchObject({ ok: true, pageCount: 12 });
    expect(inspect("MAIN", "a.pdf", minimalPdf("13 0 obj\n<< /Type /Pages /Count 999999 >>\nendobj"))).toMatchObject({ ok: true, pageCount: null });
  });
});

describe("OOXML (DOCX, PPTX, XLSX)", () => {
  it("to'g'ri tuzilgan uch tur qabul qilinadi, MIME mos keladi", () => {
    for (const f of ["docx", "pptx", "xlsx"] as const) {
      expect(inspect("MAIN", `a.${f}`, minimalOoxml(f)), f).toEqual({ ok: true, format: f, mime: FORMAT_MIME[f], pageCount: null, warnings: [], links: [] });
    }
  });

  it("PPTX da slaydlar soni aniq sanaladi", () => {
    const deck = minimalOoxml("pptx", [{ name: "ppt/slides/slide1.xml", data: "<s/>" }, { name: "ppt/slides/slide2.xml", data: "<s/>" }, { name: "ppt/slides/_rels/slide1.xml.rels", data: relsXml([]) }]);
    expect(inspect("MAIN", "a.pptx", deck)).toMatchObject({ ok: true, pageCount: 2 });
  });

  it("kengaytma tarkibga mos bo'lishi shart: DOCX ni .pptx deb yuklab bo'lmaydi", () => {
    expect(err(inspect("MAIN", "a.pptx", minimalOoxml("docx")))).toBe("Fayl haqiqiy PPTX emas.");
    expect(err(inspect("MAIN", "a.xlsx", minimalOoxml("pptx")))).toBe("Fayl haqiqiy XLSX emas.");
  });

  it("arxiv bo'lmagan yoki buzilgan fayl rad etiladi", () => {
    expect(err(inspect("MAIN", "a.docx", Buffer.from("oddiy matn")))).toBe("Fayl haqiqiy DOCX emas.");
    const good = minimalOoxml("docx");
    expect(err(inspect("MAIN", "a.docx", good.subarray(0, good.length - 10)))).toBe("Fayl buzilgan (arxiv tuzilmasi noto'g'ri).");
    expect(err(inspect("MAIN", "a.docx", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40)])))).toMatch(/buzilgan/);
  });

  it("makrosli fayl rad etiladi (makros qismi ham, makro turidagi kontent turi ham)", () => {
    expect(err(inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name: "word/vbaProject.bin", data: "x" }])))).toMatch(/Makrosli/);
    expect(err(inspect("MAIN", "a.xlsx", minimalOoxml("xlsx", [], '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/>')))).toMatch(/Makrosli/);
  });

  it("ActiveX, ichidagi dastur va xavfli yo'lli yozuv rad etiladi", () => {
    expect(err(inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name: "word/activeX/activeX1.xml", data: "x" }])))).toMatch(/ActiveX/);
    expect(err(inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name: "word/embeddings/payload.exe", data: "MZ" }])))).toMatch(/bajariladigan dastur/);
    expect(err(inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name: "word/media/run.js", data: "x" }])))).toMatch(/bajariladigan dastur/);
    for (const name of ["../evil.xml", "/abs.xml", "word\\x.xml", "C:evil.xml"]) expect(err(inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name, data: "x" }]))), name).toBe("Fayl ichida xavfli yo'l bor.");
  });

  it("parol bilan shifrlangan yozuv rad etiladi", () => {
    expect(err(inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name: "word/secret.xml", data: "x", flags: 1 }])))).toMatch(/shifrlangan/);
  });

  it("ochilganda juda katta bo'ladigan (zip-bomba) fayl rad etiladi", () => {
    const z = minimalOoxml("docx");
    const at = z.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); // markaziy katalogdagi birinchi yozuv
    z.writeUInt32LE(0x7fffffff, at + 24); z.writeUInt32LE(0x7fffffff, z.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), at + 4) + 24);
    expect(err(inspect("MAIN", "a.docx", z))).toBe("Fayl ochilganda juda katta bo'lib ketadi.");
  });

  it("tashqi shablon, tashqi rasm va tashqi obyekt (tashqaridan yuklanadigan narsa) rad etiladi", () => {
    for (const type of ["attachedTemplate", "image", "oleObject", "externalLink", "frame"]) {
      const z = minimalOoxml("docx", [{ name: "word/_rels/document.xml.rels", data: relsXml([{ type, target: "https://example.com/x", external: true }]) }]);
      expect(err(inspect("MAIN", "a.docx", z)), type).toMatch(/tashqi manbadan/);
    }
  });

  it("ichki bog'lanishlar va oddiy tashqi havola (hyperlink) ruxsat etiladi; havola domenlari admin uchun qaytadi", () => {
    const rels = relsXml([{ type: "image", target: "media/image1.png" }, { type: "hyperlink", target: "https://t.me/kanal", external: true }, { type: "hyperlink", target: "https://T.me/yana", external: true }, { type: "hyperlink", target: "mailto:a@b.uz", external: true }, { type: "hyperlink", target: "javascript:alert(1)", external: true }]);
    const r = inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name: "word/_rels/document.xml.rels", data: rels }, { name: "word/media/image1.png", data: "png" }]));
    expect(r).toMatchObject({ ok: true, links: ["t.me", "mailto"] });
    expect(r.ok && r.warnings).toEqual(["Faylda 4 ta tashqi havola bor."]);
  });

  it("ko'milgan OLE obyekti rad etilmaydi, lekin ogohlantiriladi (eski tenglama muharriri keng tarqalgan)", () => {
    const r = inspect("MAIN", "a.docx", minimalOoxml("docx", [{ name: "word/embeddings/oleObject1.bin", data: "ole" }, { name: "word/embeddings/oleObject2.bin", data: "ole" }]));
    expect(r.ok && r.warnings).toEqual(["Faylda 2 ta ko'milgan OLE obyekti bor (masalan, eski tenglama muharriri): ochishdan oldin tekshiring."]);
  });
});

describe("zipEntries", () => {
  it("yozuv nomlarini qaytaradi; axlat va kesilgan arxivda null", () => {
    expect(zipEntries(buildZip([{ name: "a.txt", data: "x" }, { name: "b/c.txt", data: "y", method: 0 }]))?.map((e) => e.name)).toEqual(["a.txt", "b/c.txt"]);
    expect(zipEntries(Buffer.from("axlat axlat axlat axlat axlat"))).toBeNull();
    expect(zipEntries(Buffer.alloc(10))).toBeNull();
    const z = buildZip([{ name: "a.txt", data: "x" }]);
    expect(zipEntries(z.subarray(0, z.length - 5))).toBeNull();
  });
});
