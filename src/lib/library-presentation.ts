const known: readonly [RegExp, string, string][] = [
  [/Pedagogik mahorat/i, "Pedagogik mahorat", "O‘qituvchining kasbiy mahorati, pedagogik qobiliyat, muloqot va dars jarayonini samarali tashkil etish haqida o‘quv materiali."],
  [/Pedagogika nazariyasi va tarixi/i, "Pedagogika nazariyasi va tarixi", "Ta’lim va tarbiya nazariyasi, pedagogik fikrning rivojlanishi hamda o‘qitishning asosiy tamoyillari."],
  [/Pedagogik kompetentlik va kreativlik asoslari/i, "Pedagogik kompetentlik va kreativlik asoslari", "Kasbiy kompetensiyalar, ijodiy yondashuv va o‘qituvchi faoliyatini rivojlantirishga oid qo‘llanma."],
  [/Innovatsion pedagogika/i, "Innovatsion pedagogika", "Zamonaviy ta’lim yondashuvlari, innovatsion metodlar va pedagogik faoliyatni takomillashtirish bo‘yicha material."],
  [/Pedagogik texnologiyalar va kasb standarti/i, "Pedagogik texnologiyalar va kasb standarti", "Darsni loyihalash, pedagogik texnologiyalar va o‘qituvchining kasbiy vazifalariga oid material."],
  [/O[‘’ʻ']qituvchi nutq madaniyati/i, "O‘qituvchi nutq madaniyati", "Nutq madaniyati, aniq va ta’sirli fikr ifodalash hamda pedagogik muloqot bo‘yicha qo‘llanma."],
  [/Maktab pedagoglari .*Kasb standarti/i, "Maktab pedagoglari kasb standarti", "Maktab o‘qituvchilarining kasbiy faoliyati, mehnat vazifalari va kompetensiyalariga oid me’yoriy material."],
  [/Metodik qo[‘’ʻ']llanma/i, "Metodik qo‘llanma", "Darsga tayyorgarlik va o‘qitish metodikasiga oid yordamchi o‘quv materiali."],
  [/Metodika — uchta varaqa/i, "Metodika — uchta varaqa", "O‘qitish metodikasiga oid uchta varaqadan iborat qisqa material."],
  [/—\s*Pedagogika$/i, "Pedagogika", "Pedagogikaning asosiy tushunchalari, ta’lim va tarbiya jarayonlari, o‘qitish usullari haqida darslik."],
];

/** Imported titles use an author prefix; show the educational subject and retain any page range. */
export function libraryPresentation(title: string, subject: string | null, tags: string[]) {
  const range = title.match(/\(\d+\s*[–—-]\s*\d+\s*-bet\)$/)?.[0];
  const base = range ? title.slice(0,-range.length).trim() : title.trim();
  const match = known.find(([re,name]) => re.test(base) && (base.toLowerCase()===name.toLowerCase() || base.toLowerCase().endsWith(name.toLowerCase()) || /^Maktab pedagoglari\s*—\s*Kasb standarti$/i.test(base)));
  const kind = match?.[1] === "Pedagogika" ? (tags.includes("darslik") ? "darslik" : tags.includes("o‘quv qo‘llanma") ? "o‘quv qo‘llanma" : null) : null;
  const name = match ? [match[1], kind && `— ${kind}`, range].filter(Boolean).join(" ") : title;
  const description = match?.[2] ?? (subject || tags.length
    ? [subject && `${subject} faniga oid material.`, tags.length && `Mavzular: ${tags.join(", ")}.`].filter(Boolean).join(" ")
    : "Materialning batafsil mazmunini faylni ochib ko‘rishingiz mumkin.");
  return { name, description };
}
