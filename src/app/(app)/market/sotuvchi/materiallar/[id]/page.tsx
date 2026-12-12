"use client";
import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Download, FileText, Pencil, Save, Send, Store, Trash2, Undo2, Upload, Eye, EyeOff, X } from "lucide-react";
import { api } from "@/lib/admin-client";
import { FILE_ROLE_LABEL, fmtSize, isPriceApproved, parseTags, priceRule, priceSplit, PRODUCT_STATUS, type Limits, type ProductFileView, type SellerProduct } from "@/lib/market-products";
import { modules } from "@/lib/modules";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

type Detail = { product: SellerProduct; limits: Limits; problems: string[] };
type Cat = { id: string; name: string; children: { id: string; name: string }[] };
type Form = { title: string; description: string; categoryId: string; subject: string; grade: string; topic: string; tags: string; price: string };
type Action = "submit" | "withdraw" | "publish" | "unpublish" | "reopen";

const toForm = (p: SellerProduct | null): Form => ({
  title: p?.title ?? "", description: p?.description ?? "", categoryId: p?.categoryId ?? "", subject: p?.subject ?? "", grade: p?.grade ?? "", topic: p?.topic ?? "",
  tags: (p?.tags ?? []).join(", "), price: p ? String(p.proposedPriceUzs) : "",
});
const priceOf = (s: string) => (/^\d{1,8}$/.test(s.trim()) ? Number(s.trim()) : null);
const pct = (bps: number) => (bps / 100).toLocaleString("uz-UZ");

const STATUS_NOTE: Record<string, string> = {
  DRAFT: "Qoralama. Ma'lumot va faylni to'ldirib, tekshiruvga yuboring.",
  REVIEW: "Administrator tekshirmoqda. Bu vaqtda o'zgartirib bo'lmaydi; xohlasangiz qaytarib olishingiz mumkin.",
  CHANGES: "Administrator o'zgartirish so'radi. Tuzatib, qayta yuboring.",
  APPROVED: "Tasdiqlandi. Sotuvga chiqarishingiz mumkin. Mazmunni o'zgartirish uchun uni tahrirlashga ochasiz: u qayta tekshiriladi.",
  ON_SALE: "Material sotuvga chiqarilgan. Materiallar bo'limi ochiq bo'lganda u katalogda ko'rinadi.",
  REJECTED: "Material rad etildi. Uni o'chirib, sabab bo'yicha tuzatilgan yangisini yuklashingiz mumkin.",
  SUSPENDED: "Material sotuvdan olingan. Savol bo'lsa administratorga murojaat qiling.",
};
const DONE: Record<Action, string> = {
  submit: "Tekshiruvga yuborildi. Administrator ko'rib chiqadi.",
  withdraw: "Tekshiruvdan qaytarib olindi: material qoralamaga o'tdi.",
  publish: "Material sotuvga chiqarildi.",
  unpublish: "Material sotuvdan olindi.",
  reopen: "Material tahrirlash uchun ochildi. Tuzatib, qayta tekshiruvga yuboring.",
};

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "yangi";
  const list = useQuery<{ limits: Limits }>(isNew ? "/api/materials/seller/products" : null); // yangi material uchun faqat chegaralar kerak
  const one = useQuery<Detail>(isNew ? null : `/api/materials/seller/products/${encodeURIComponent(id)}`);
  const cur = isNew ? list : one;
  return (
    <>
      <PageHeader module={modules[3]} title={isNew ? "Yangi material" : one.data?.product.title ?? "Material"} description="Material ma'lumoti, fayli va narxi"
        actions={<Button asChild variant="outline"><Link href="/market/sotuvchi"><ArrowLeft className="h-4 w-4" />Materiallarim</Link></Button>} />
      {cur.status === 403 ? (
        <Card className="max-w-xl"><CardContent className="space-y-3">
          <p className="flex items-center gap-2 font-bold"><Store className="h-5 w-5 text-[#7C3AED]" aria-hidden />Avval sotuvchi bo'ling</p>
          <p className="text-sm text-muted-foreground">Material yuklash uchun sotuvchi arizangiz administrator tomonidan tasdiqlangan bo'lishi kerak.</p>
          <Button asChild><Link href="/market/sotuvchi">Sotuvchi kabineti</Link></Button>
        </CardContent></Card>
      ) : isNew
        ? <QueryView q={list}>{(d) => <Editor key="new" product={null} limits={d.limits} problems={[]} reload={list.reload} />}</QueryView>
        : <QueryView q={one}>{(d) => <Editor key={d.product.id} product={d.product} limits={d.limits} problems={d.problems} reload={one.reload} />}</QueryView>}
    </>
  );
}

function Editor({ product, limits, problems, reload }: { product: SellerProduct | null; limits: Limits; problems: string[]; reload: () => void }) {
  const router = useRouter(); const toast = useToast();
  const saved = React.useMemo(() => toForm(product), [product]);
  const [f, setF] = React.useState<Form>(saved);
  const [busy, setBusy] = React.useState(""); const [err, setErr] = React.useState(""); const [warn, setWarn] = React.useState<string[]>([]);
  const editable = !product || product.status === "DRAFT" || product.status === "CHANGES";
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const price = priceOf(f.price);
  const priced = product !== null && isPriceApproved(product.status); // tasdiqlangan bo'lsa daromad tasdiqlangan narxdan hisoblanadi, taklifdan emas
  const split = priced ? priceSplit(product.priceUzs, limits.commissionBps) : price ? priceSplit(price, limits.commissionBps) : null;
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  /** Shakldagi ma'lumotni saqlaydi (yangi bo'lsa yaratadi). Xatoda null. */
  const persist = async (): Promise<SellerProduct | null> => {
    if (price === null) { setErr("Narxni butun so'mda kiriting (bepul bo'lsa 0)."); return null; }
    const body = { title: f.title.trim(), description: f.description.trim(), categoryId: f.categoryId, subject: f.subject.trim(), grade: f.grade.trim(), topic: f.topic.trim(), tags: parseTags(f.tags), proposedPriceUzs: price };
    const r = product ? await api<{ product: SellerProduct }>(`/api/materials/seller/products/${product.id}`, "PUT", body) : await api<{ product: SellerProduct }>("/api/materials/seller/products", "POST", body);
    if (!r.ok) { setErr(r.error); return null; }
    return r.data.product;
  };
  const save = async (e?: React.FormEvent) => {
    e?.preventDefault(); setErr(""); setBusy("save");
    const p = await persist(); setBusy("");
    if (!p) return;
    if (!product) { toast("success", "Qoralama yaratildi. Endi asosiy faylni yuklang."); router.replace(`/market/sotuvchi/materiallar/${p.id}`); return; }
    toast("success", "Saqlandi."); setF(toForm(p)); reload();
  };
  const act = (action: Action, confirmText?: string) => async () => {
    if (!product || (confirmText && !window.confirm(confirmText))) return;
    setErr(""); setBusy(action);
    if (action === "submit" && dirty) { const p = await persist(); if (!p) { setBusy(""); return; } setF(toForm(p)); } // yuborishdan oldin o'zgarishlar saqlanadi
    const r = await api(`/api/materials/seller/products/${product.id}/action`, "POST", { action });
    setBusy("");
    if (!r.ok) { setErr(r.error); reload(); return; }
    toast("success", DONE[action]); reload();
  };
  const remove = async () => {
    if (!product || !window.confirm("Material va uning fayllari o'chiriladi. Bu amalni qaytarib bo'lmaydi. Davom etamizmi?")) return;
    setErr(""); setBusy("delete");
    const r = await api(`/api/materials/seller/products/${product.id}`, "DELETE"); setBusy("");
    if (!r.ok) { setErr(r.error); return; }
    toast("success", "Material o'chirildi."); router.push("/market/sotuvchi");
  };

  const st = product ? PRODUCT_STATUS[product.status] : null;
  const main = product?.files.find((x) => x.role === "MAIN"); const preview = product?.files.find((x) => x.role === "PREVIEW"); const cover = product?.files.find((x) => x.role === "COVER");
  const locked = busy !== "";
  return (
    <div className="max-w-3xl space-y-4">
      {product && st && (
        <Card><CardContent className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2"><Badge variant={st.v}>{st.t}</Badge>
            {isPriceApproved(product.status) && <span className="text-sm font-semibold">Tasdiqlangan narx: {product.priceUzs ? fmtUzs(product.priceUzs) : "Bepul"}</span>}
            <Button asChild variant="outline" size="sm" className="ml-auto"><Link href={`/market/materiallar/${product.slug}`}><Eye className="h-4 w-4" />Xaridor ko'rinishi</Link></Button></div>
          <p className="text-sm text-muted-foreground">{STATUS_NOTE[product.status]}</p>
          {product.rejectReason && ["CHANGES", "REJECTED", "SUSPENDED"].includes(product.status) && (
            <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger"><b>Sabab:</b> {product.rejectReason}</p>)}
        </CardContent></Card>)}

      <form onSubmit={save}>
        <Card><CardContent>
          <fieldset disabled={!editable || locked} className="space-y-4">
            <legend className="mb-3 flex items-center gap-2 text-lg font-extrabold"><FileText className="h-5 w-5 text-[#7C3AED]" aria-hidden />Material ma'lumoti</legend>
            <Field label="Nom" hint="Xaridorga ko'rinadi (3–120 belgi)"><Input value={f.title} onChange={set("title")} required minLength={3} maxLength={120} /></Field>
            <Field label="Kategoriya" hint="Kichik kategoriyani tanlang"><CategorySelect value={f.categoryId} onChange={set("categoryId")} /></Field>
            <Field label="Tavsif" hint={`Material nimadan iborat, kimga mos (kamida ${limits.minDescription} belgi, ko'pi bilan 2000)`}><Textarea value={f.description} onChange={set("description")} maxLength={2000} rows={5} /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Fan" hint="Ixtiyoriy"><Input value={f.subject} onChange={set("subject")} maxLength={60} placeholder="Matematika" /></Field>
              <Field label="Sinf" hint="Ixtiyoriy"><Input value={f.grade} onChange={set("grade")} maxLength={30} placeholder="5-sinf" /></Field>
              <Field label="Mavzu" hint="Ixtiyoriy"><Input value={f.topic} onChange={set("topic")} maxLength={120} /></Field>
            </div>
            <Field label="Teglar" hint="Vergul bilan ajrating, ko'pi bilan 8 ta (qidiruvga yordam beradi)"><Input value={f.tags} onChange={set("tags")} placeholder="nazorat ishi, test" /></Field>
            <Field label="Taklif qilingan narx (so'm)" hint={`${priceRule(limits)} Yakuniy narxni administrator tasdiqlaydi.`}>
              <Input value={f.price} onChange={set("price")} required inputMode="numeric" pattern="\d{1,8}" placeholder="12000" />
            </Field>
            {split && <p className="rounded-xl bg-muted px-3.5 py-2.5 text-sm">{priced ? "Tasdiqlangan narx bo'yicha: p" : "P"}latforma komissiyasi {pct(limits.commissionBps)}%: {fmtUzs(split.platformUzs)}. Sizga: <b>{fmtUzs(split.sellerUzs)}</b>.{priced ? "" : " Bu taxminiy hisob: tasdiqlangan narx boshqacha bo'lishi mumkin."}</p>}
          </fieldset>
          {editable && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">{dirty ? "Saqlanmagan o'zgarishlar bor." : product ? "Hamma o'zgarish saqlangan." : ""}</p>
              <Button type="submit" variant={product ? "outline" : "primary"} loading={busy === "save"} disabled={locked || (product !== null && !dirty)}><Save className="h-4 w-4" />{product ? "Saqlash" : "Qoralamani yaratish"}</Button>
            </div>)}
        </CardContent></Card>
      </form>

      {!product && <p className="rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm">Fayllar qoralama yaratilgandan keyin yuklanadi.</p>}
      {product && (
        <Card><CardContent className="space-y-4">
          <div>
            <p className="text-lg font-extrabold">Fayllar</p>
            <p className="text-sm text-muted-foreground">PDF, DOCX, PPTX yoki XLSX · {limits.maxMb} MB gacha. Makrosli, parolli va faol tarkibli (skript, ilova) fayllar qabul qilinmaydi.</p>
          </div>
          <FileSlot product={product} role="MAIN" file={main} editable={editable && !locked} limits={limits} onChanged={reload} onError={setErr} onWarn={setWarn} />
          <FileSlot product={product} role="PREVIEW" file={preview} editable={editable && !locked} limits={limits} onChanged={reload} onError={setErr} onWarn={setWarn} />
          <FileSlot product={product} role="COVER" file={cover} editable={editable && !locked} limits={limits} onChanged={reload} onError={setErr} onWarn={setWarn} />
          {warn.length > 0 && (
            <div role="status" className="space-y-1 rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm">
              <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden />Fayl yuklandi, lekin e'tibor bering:</p>
              <ul className="list-disc pl-5">{warn.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>)}
        </CardContent></Card>)}

      {product && editable && !dirty && problems.length > 0 && (
        <div className="rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm"><p className="font-semibold">Tekshiruvga yuborishdan oldin:</p><ul className="list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul></div>)}
      {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}

      {product && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {(product.status === "DRAFT" || product.status === "CHANGES" || product.status === "REJECTED") && (
            <Button variant="outline" className="mr-auto text-danger" loading={busy === "delete"} disabled={locked} onClick={remove}><Trash2 className="h-4 w-4" />O'chirish</Button>)}
          {product.status === "REVIEW" && <Button variant="outline" loading={busy === "withdraw"} disabled={locked} onClick={act("withdraw")}><Undo2 className="h-4 w-4" />Qaytarib olish</Button>}
          {product.status === "APPROVED" && <>
            <Button variant="outline" loading={busy === "reopen"} disabled={locked} onClick={act("reopen", "Material qoralamaga qaytadi va sotuvga chiqarishdan oldin qayta tekshiruvdan o'tadi. Davom etamizmi?")}><Pencil className="h-4 w-4" />Tahrirlash uchun ochish</Button>
            <Button loading={busy === "publish"} disabled={locked} onClick={act("publish")}><Eye className="h-4 w-4" />Sotuvga chiqarish</Button></>}
          {product.status === "ON_SALE" && <Button variant="outline" loading={busy === "unpublish"} disabled={locked} onClick={act("unpublish")}><EyeOff className="h-4 w-4" />Sotuvdan olish</Button>}
          {editable && <Button loading={busy === "submit"} disabled={locked || (!dirty && problems.length > 0)} onClick={act("submit")}><Send className="h-4 w-4" />Tekshiruvga yuborish</Button>}
        </div>)}
    </div>
  );
}

function CategorySelect({ value, onChange }: { value: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void }) {
  const q = useQuery<{ categories: Cat[] }>("/api/materials/categories");
  return (
    <Select value={value} onChange={onChange} required disabled={!q.data}>
      <option value="">{q.data ? "Tanlang" : q.error ? "Kategoriyalarni yuklab bo'lmadi" : "Yuklanmoqda…"}</option>
      {q.data?.categories.map((c) => <optgroup key={c.id} label={c.name}>{c.children.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</optgroup>)}
    </Select>
  );
}

/** Bitta fayl joyi: asosiy (MAIN), ochiq namuna (PREVIEW) yoki muqova rasmi (COVER). Yuklash, almashtirish, yuklab olish; namuna va muqovani olib tashlash. */
const COVER_MAX_MB = 2;
function FileSlot({ product, role, file, editable, limits, onChanged, onError, onWarn }: {
  product: SellerProduct; role: "MAIN" | "PREVIEW" | "COVER"; file: ProductFileView | undefined; editable: boolean; limits: Limits;
  onChanged: () => void; onError: (m: string) => void; onWarn: (w: string[]) => void;
}) {
  const toast = useToast(); const ref = React.useRef<HTMLInputElement>(null); const [busy, setBusy] = React.useState(false);
  const url = `/api/materials/seller/products/${product.id}/files`;
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]; e.target.value = ""; // bir xil faylni qayta tanlash mumkin bo'lsin
    if (!chosen) return;
    onError(""); onWarn([]);
    const maxMb = role === "COVER" ? Math.min(COVER_MAX_MB, limits.maxMb) : limits.maxMb;
    if (chosen.size > maxMb * 1048576) { onError(`${role === "COVER" ? "Rasm" : "Fayl"} ${maxMb} MB dan oshmasin.`); return; }
    setBusy(true);
    const fd = new FormData(); fd.append("role", role); fd.append("file", chosen);
    try {
      const r = await fetch(url, { method: "POST", body: fd });
      const d = (await r.json().catch(() => ({}))) as { error?: string; warnings?: string[] };
      if (!r.ok) onError(d.error ?? "Faylni yuklab bo'lmadi.");
      else { onWarn(d.warnings ?? []); toast("success", "Fayl yuklandi."); onChanged(); }
    } catch { onError("Server bilan aloqa yo'q. Internetni tekshirib, qayta urinib ko'ring."); }
    setBusy(false);
  };
  const drop = async () => {
    const cover = role === "COVER";
    if (!window.confirm(cover ? "Muqova rasmini olib tashlaymizmi?" : "Ochiq namunani olib tashlaymizmi?")) return;
    onError(""); setBusy(true);
    const r = await api(cover ? `${url}?role=COVER` : url, "DELETE"); setBusy(false);
    if (!r.ok) { onError(r.error); return; }
    toast("success", cover ? "Muqova rasmi olib tashlandi." : "Namuna olib tashlandi."); onChanged();
  };
  return (
    <div className="rounded-xl border border-border p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{FILE_ROLE_LABEL[role]}{role === "PREVIEW" && <span className="font-normal text-muted-foreground"> (ixtiyoriy, faqat PDF)</span>}{role === "COVER" && <span className="font-normal text-muted-foreground"> (ixtiyoriy, JPG yoki PNG, {COVER_MAX_MB} MB gacha)</span>}</p>
          {file
            ? <p className="mt-0.5 break-words text-sm text-muted-foreground">{file.name} · {fmtSize(file.sizeBytes)}{file.pageCount ? ` · ${file.pageCount} bet` : ""} · {file.version}-versiya</p>
            : <p className="mt-0.5 text-sm text-muted-foreground">{role === "MAIN" ? "Hali yuklanmagan." : role === "COVER" ? "Katalogda va material sahifasida ko'rinadigan rasm (kamida 200×200 piksel)." : "Xaridor sotib olishdan oldin ko'radigan bepul qism (masalan, birinchi sahifalar)."}</p>}
          {role === "COVER" && file && (
            // eslint-disable-next-line @next/next/no-img-element -- yopiq API'dan keladigan rasm
            <img src={`/api/materials/cover/${product.id}?v=${file.version}`} alt="Muqova rasmi" className="mt-2 h-24 w-auto max-w-full rounded-lg border border-border bg-muted object-contain" />)}
        </div>
        <div className="flex flex-wrap gap-2">
          {file && role !== "COVER" && <Button asChild variant="outline" size="sm"><a href={`/api/materials/files/${file.id}`} download><Download className="h-4 w-4" />Yuklab olish</a></Button>}
          {editable && <>
            <input ref={ref} type="file" className="hidden" accept={role === "PREVIEW" ? ".pdf,application/pdf" : role === "COVER" ? ".jpg,.jpeg,.png,image/jpeg,image/png" : ".pdf,.docx,.pptx,.xlsx"} onChange={pick} aria-label={`${FILE_ROLE_LABEL[role]}ni tanlash`} />
            <Button variant="outline" size="sm" loading={busy} onClick={() => ref.current?.click()}><Upload className="h-4 w-4" />{file ? "Almashtirish" : "Yuklash"}</Button>
            {role !== "MAIN" && file && <Button variant="outline" size="sm" disabled={busy} onClick={drop}><X className="h-4 w-4" />Olib tashlash</Button>}</>}
        </div>
      </div>
    </div>
  );
}
