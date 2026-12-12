"use client";
import * as React from "react";
import { AlertTriangle, Ban, Check, Download, Eye, MessageSquareWarning, RotateCcw, X } from "lucide-react";
import { adminModule } from "@/lib/modules";
import { api } from "@/lib/admin-client";
import { ADMIN_STATUS_FILTERS, FILE_ROLE_LABEL, fmtSize, priceRule, priceSplit, PRODUCT_STATUS, shownPrice, type Limits, type ProductFileView } from "@/lib/market-products";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/states";
import { Table, Td, Th } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";

type Row = { id: string; title: string; status: string; category: string; format: string; pageCount: number | null; sizeBytes: number | null; proposedPriceUzs: number; priceUzs: number; rejectReason: string | null; updatedAt: string; seller: string };
type List = { products: Row[]; total: number; page: number; pages: number };
type Detail = {
  product: Row & {
    slug: string; description: string; subject: string | null; grade: string | null; topic: string | null; tags: string[]; createdAt: string;
    files: (ProductFileView & { sha256: string })[];
    sellerInfo: { shopName: string | null; applicationStatus: string | null; name: string | null; email: string | null };
  };
  duplicates: { role: string; productId: string; title: string; status: string; seller: string }[];
  inspection: { warnings: string[]; links: string[] } | { error: string } | null;
  split: { amountUzs: number; commissionBps: number; platformUzs: number; sellerUzs: number };
  limits: Limits;
};
type Ask = "changes" | "reject" | "suspend";

const fmtDate = (s: string) => new Date(s).toLocaleDateString("uz-UZ", { year: "numeric", month: "2-digit", day: "2-digit" });
const money = (n: number) => (n ? fmtUzs(n) : "Bepul");

export default function Page() {
  const [status, setStatus] = React.useState<string>("REVIEW");
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<string | null>(null);
  const list = useQuery<List>(`/api/admin/materials/products?${new URLSearchParams({ ...(status && { status }), ...(page > 1 && { page: String(page) }) })}`);
  return (
    <>
      <PageHeader module={adminModule} title="Materiallar" description="Sotuvchilar yuborgan materiallarni tekshiring va narxni tasdiqlang" />
      <Card>
        <div className="p-4"><Select className="w-64" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Holat">
          <option value="">Hammasi (qoralamasiz)</option>{ADMIN_STATUS_FILTERS.map((s) => <option key={s} value={s}>{PRODUCT_STATUS[s]?.t ?? s}</option>)}</Select></div>
        <QueryView q={list}>{(d) => d.products.length === 0 ? <div className="p-4 pt-0"><EmptyState title="Material yo'q" text={status === "REVIEW" ? "Tekshiruvni kutayotgan material yo'q." : "Bu holatda material yo'q."} /></div> : (
          <>
            <Table><thead><tr><Th>Material</Th><Th>Sotuvchi</Th><Th>Narx</Th><Th>Holat</Th><Th><span className="sr-only">Amallar</span></Th></tr></thead><tbody>
              {d.products.map((r) => (
                <tr key={r.id}>
                  <Td className="max-w-[320px]"><p className="font-semibold">{r.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{r.category}{r.format ? ` · ${r.format.toUpperCase()}` : " · fayl yo'q"}{r.pageCount ? ` · ${r.pageCount} bet` : ""}{r.sizeBytes ? ` · ${fmtSize(r.sizeBytes)}` : ""}</p>
                    {r.rejectReason && <p className="mt-1 text-xs text-danger">Sabab: {r.rejectReason}</p>}</Td>
                  <Td>{r.seller}</Td>
                  <Td className="whitespace-nowrap">{money(shownPrice(r))}{r.status === "REVIEW" && <p className="text-xs text-muted-foreground">taklif</p>}</Td>
                  <Td><Badge variant={PRODUCT_STATUS[r.status]?.v}>{PRODUCT_STATUS[r.status]?.t ?? r.status}</Badge><p className="mt-1 text-xs text-muted-foreground">{fmtDate(r.updatedAt)}</p></Td>
                  <Td className="whitespace-nowrap text-right"><Button size="sm" variant={r.status === "REVIEW" ? "primary" : "outline"} onClick={() => setOpen(r.id)}><Eye className="h-4 w-4" />{r.status === "REVIEW" ? "Ko'rib chiqish" : "Ko'rish"}</Button></Td>
                </tr>))}
            </tbody></Table>
            {d.pages > 1 && (
              <div className="flex items-center justify-center gap-3 p-4">
                <Button variant="outline" size="sm" disabled={d.page <= 1} onClick={() => setPage(d.page - 1)}>Oldingi</Button>
                <span className="text-sm text-muted-foreground">{d.page} / {d.pages} · {d.total} ta</span>
                <Button variant="outline" size="sm" disabled={d.page >= d.pages} onClick={() => setPage(d.page + 1)}>Keyingi</Button>
              </div>)}
          </>)}</QueryView>
      </Card>
      {open && <ReviewDialog id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </>
  );
}

function ReviewDialog({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const q = useQuery<Detail>(`/api/admin/materials/products/${id}`);
  const p = q.data?.product;
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent title={p?.title ?? "Material"} description={p ? `${p.seller} · ${p.category}` : undefined} className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <QueryView q={q}>{(d) => <ReviewBody d={d} onDone={() => { onChanged(); onClose(); }} />}</QueryView>
      </DialogContent>
    </Dialog>
  );
}

function ReviewBody({ d, onDone }: { d: Detail; onDone: () => void }) {
  const toast = useToast(); const p = d.product;
  const [price, setPrice] = React.useState(String(p.proposedPriceUzs));
  const [ask, setAsk] = React.useState<Ask | null>(null); const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(""); const [err, setErr] = React.useState("");
  const main = p.files.find((x) => x.role === "MAIN");
  const priceNum = /^\d{1,8}$/.test(price.trim()) ? Number(price.trim()) : null;
  const split = priceNum ? priceSplit(priceNum, d.limits.commissionBps) : null;
  const st = PRODUCT_STATUS[p.status];

  const send = async (key: string, body: object, ok: string) => {
    setErr(""); setBusy(key);
    const r = await api(`/api/admin/materials/products/${p.id}`, "PATCH", body); setBusy("");
    if (!r.ok) { setErr(r.error); return; }
    toast("success", ok); onDone();
  };
  const sendReason = (e: React.FormEvent) => {
    e.preventDefault(); if (!ask) return;
    const ok = { changes: "O'zgartirish so'raldi. Sotuvchiga xabar yuborildi.", reject: "Material rad etildi. Sotuvchiga xabar yuborildi.", suspend: "Material sotuvdan olindi. Sotuvchiga xabar yuborildi." }[ask];
    void send(ask, { action: ask, reason }, ok);
  };
  const decidable = p.status === "REVIEW";
  const REASON_LABEL: Record<Ask, string> = { changes: "Nimani o'zgartirish kerak (sotuvchi ko'radi)", reject: "Rad etish sababi (sotuvchi ko'radi)", suspend: "To'xtatish sababi (sotuvchi ko'radi)" };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={st?.v}>{st?.t ?? p.status}</Badge>
        <span className="text-sm text-muted-foreground">Yuborilgan: {fmtDate(p.createdAt)} · yangilangan: {fmtDate(p.updatedAt)}</span>
        <Button asChild variant="outline" size="sm" className="ml-auto"><a href={`/market/materiallar/${p.slug}`} target="_blank" rel="noopener noreferrer"><Eye className="h-4 w-4" />Xaridor sahifasi</a></Button>
      </div>
      {p.rejectReason && <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger"><b>Sabab:</b> {p.rejectReason}</p>}

      <section className="space-y-1.5 text-sm">
        <p className="font-bold">Sotuvchi</p>
        <p>{p.sellerInfo.shopName ?? "—"}{p.sellerInfo.applicationStatus && p.sellerInfo.applicationStatus !== "APPROVED" && <Badge variant="danger" className="ml-2">Ariza: {p.sellerInfo.applicationStatus}</Badge>}</p>
        <p className="text-muted-foreground">{p.sellerInfo.name ?? "—"}{p.sellerInfo.email ? ` · ${p.sellerInfo.email}` : ""}</p>
      </section>

      <section className="space-y-1.5 text-sm">
        <p className="font-bold">Tavsif</p>
        <p className="whitespace-pre-wrap break-words">{p.description || <span className="text-muted-foreground">Tavsif yo'q.</span>}</p>
        <p className="text-muted-foreground">{[p.subject, p.grade, p.topic].filter(Boolean).join(" · ") || "Fan, sinf va mavzu ko'rsatilmagan"}{p.tags.length > 0 && ` · teglar: ${p.tags.join(", ")}`}</p>
      </section>

      <section className="space-y-2 text-sm">
        <p className="font-bold">Fayllar</p>
        {p.files.length === 0 && <p className="text-danger">Fayl yuklanmagan.</p>}
        {p.files.map((f) => (
          <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3">
            <div className="min-w-0"><p className="font-semibold">{FILE_ROLE_LABEL[f.role]}</p>
              <p className="break-words text-xs text-muted-foreground">{f.name} · {fmtSize(f.sizeBytes)}{f.pageCount ? ` · ${f.pageCount} bet` : ""} · {f.version}-versiya · sha256: {f.sha256}…</p></div>
            <Button asChild variant="outline" size="sm"><a href={`/api/materials/files/${f.id}`} download><Download className="h-4 w-4" />Yuklab olish</a></Button>
          </div>))}
        {d.inspection === null
          ? <p className="text-xs text-muted-foreground">Fayl tekshiruvi mavjud emas (asosiy fayl yo'q yoki fayl ombori ulanmagan).</p>
          : "error" in d.inspection
            ? <p className="rounded-xl bg-danger/10 px-3 py-2 text-danger">Fayl tekshiruvi: {d.inspection.error}</p>
            : (d.inspection.warnings.length > 0 || d.inspection.links.length > 0) && (
              <div className="space-y-1 rounded-xl bg-amber/10 px-3 py-2">
                <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden />Faylni ochishdan oldin e'tibor bering</p>
                <ul className="list-disc pl-5">{d.inspection.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                {d.inspection.links.length > 0 && <p>Havolalar (manzillar): <b>{d.inspection.links.join(", ")}</b></p>}
              </div>)}
        {d.duplicates.length > 0 && (
          <div className="space-y-1 rounded-xl bg-amber/10 px-3 py-2">
            <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden />Xuddi shu fayl boshqa sotuvchida ham bor (mualliflikni tekshiring)</p>
            <ul className="list-disc pl-5">{d.duplicates.map((x) => <li key={`${x.productId}-${x.role}`}>{x.seller}: «{x.title}» ({PRODUCT_STATUS[x.status]?.t ?? x.status})</li>)}</ul>
          </div>)}
      </section>

      <section className="space-y-2 text-sm">
        <p className="font-bold">Narx</p>
        <p>Sotuvchi taklifi: <b>{money(p.proposedPriceUzs)}</b>{p.status !== "REVIEW" && p.status !== "CHANGES" && p.status !== "REJECTED" && <> · tasdiqlangan: <b>{money(p.priceUzs)}</b></>}</p>
        {decidable ? (
          <>
            <Field label="Tasdiqlanadigan narx (so'm)" hint={`${priceRule(d.limits)} Taklifdan farq qilsa, sotuvchiga xabar boradi.`}>
              <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" pattern="\d{1,8}" className="block max-w-48" />
            </Field>
            {split && <p className="rounded-xl bg-muted px-3 py-2">Komissiya {(d.limits.commissionBps / 100).toLocaleString("uz-UZ")}%: platforma <b>{fmtUzs(split.platformUzs)}</b>, sotuvchiga <b>{fmtUzs(split.sellerUzs)}</b>.</p>}
          </>) : (
          <p className="text-muted-foreground">Komissiya {(d.limits.commissionBps / 100).toLocaleString("uz-UZ")}%: platforma {fmtUzs(d.split.platformUzs)}, sotuvchiga {fmtUzs(d.split.sellerUzs)} ({money(d.split.amountUzs)} dan).</p>)}
      </section>

      {ask && (
        <form onSubmit={sendReason} className="space-y-3 rounded-xl border border-border p-3">
          <Field label={REASON_LABEL[ask]}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={300} autoFocus /></Field>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" disabled={busy !== ""} onClick={() => { setAsk(null); setReason(""); }}>Bekor qilish</Button>
            <Button type="submit" variant={ask === "changes" ? "primary" : "danger"} loading={busy === ask}>{{ changes: "O'zgartirish so'rash", reject: "Rad etish", suspend: "To'xtatish" }[ask]}</Button>
          </div>
        </form>)}
      {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}

      {!ask && (
        <div className="flex flex-wrap justify-end gap-3">
          {decidable && <>
            <Button variant="outline" disabled={busy !== ""} onClick={() => { setAsk("reject"); setReason(""); }}><X className="h-4 w-4" />Rad etish</Button>
            <Button variant="outline" disabled={busy !== ""} onClick={() => { setAsk("changes"); setReason(""); }}><MessageSquareWarning className="h-4 w-4" />O'zgartirish so'rash</Button>
            <Button variant="success" loading={busy === "approve"} disabled={busy !== "" || priceNum === null || !main} title={!main ? "Asosiy fayl yo'q" : undefined}
              onClick={() => priceNum !== null && void send("approve", { action: "approve", priceUzs: priceNum }, "Material tasdiqlandi. Sotuvchiga xabar yuborildi.")}><Check className="h-4 w-4" />Tasdiqlash</Button></>}
          {(p.status === "APPROVED" || p.status === "ON_SALE") && <Button variant="outline" disabled={busy !== ""} onClick={() => { setAsk("suspend"); setReason(""); }}><Ban className="h-4 w-4" />To'xtatish</Button>}
          {p.status === "SUSPENDED" && <Button variant="outline" loading={busy === "restore"} onClick={() => void send("restore", { action: "restore" }, "Material tiklandi (tasdiqlangan holatga qaytdi). Sotuvchiga xabar yuborildi.")}><RotateCcw className="h-4 w-4" />Tiklash</Button>}
        </div>)}
    </div>
  );
}
