"use client";
import * as React from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, FileText, Plus, Send, Store, Wallet } from "lucide-react";
import type { Earnings } from "@/server/earningslogic";
import { modules } from "@/lib/modules";
import { api } from "@/lib/admin-client";
import { PRODUCT_STATUS, shownPrice, type Limits, type SellerProduct } from "@/lib/market-products";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

type App = { id: string; shopName: string; about: string; status: string; rejectReason: string | null; consent: boolean; reviewedAt: string | null };
type Data = { application: App | null; enabled: boolean };
const ST: Record<string, { t: string; v: "neutral" | "blue" | "amber" | "success" | "danger" }> = {
  DRAFT: { t: "Qoralama", v: "neutral" }, SUBMITTED: { t: "Yuborilgan", v: "blue" }, REVIEW: { t: "Tekshiruvda", v: "amber" },
  APPROVED: { t: "Tasdiqlangan", v: "success" }, REJECTED: { t: "Rad etilgan", v: "danger" }, SUSPENDED: { t: "To'xtatilgan", v: "danger" },
};

export default function Page() {
  const q = useQuery<Data>("/api/materials/seller/application");
  return (
    <>
      <PageHeader module={modules[3]} title="Sotuvchi kabineti" description="Material sotish uchun ariza bering va holatini kuzating"
        actions={<Button asChild variant="outline"><Link href="/market/materiallar">Materiallar katalogi</Link></Button>} />
      <QueryView q={q}>{(d) => <Body d={d} reload={q.reload} />}</QueryView>
    </>
  );
}

function Body({ d, reload }: { d: Data; reload: () => void }) {
  const a = d.application;
  const editable = !a || a.status === "DRAFT" || a.status === "REJECTED";
  return (
    <div className="max-w-2xl space-y-4">
      {!d.enabled && <p className="rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm">Materiallar bo'limi hozircha ochilmagan. Ariza berishingiz mumkin: u ko'rib chiqiladi, bo'lim ochilganda material yuklay olasiz.</p>}
      {a && (
        <Card><CardContent className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2"><p className="text-lg font-extrabold">{a.shopName}</p><Badge variant={ST[a.status]?.v}>{ST[a.status]?.t ?? a.status}</Badge></div>
          {a.status === "SUBMITTED" && <p className="text-sm text-muted-foreground">Arizangiz yuborildi. Administrator ko'rib chiqadi, natija haqida xabar keladi.</p>}
          {a.status === "REVIEW" && <p className="text-sm text-muted-foreground">Arizangiz tekshiruvda. Natija haqida xabar keladi.</p>}
          {a.status === "REJECTED" && <p className="text-sm text-danger">Ariza rad etildi{a.rejectReason ? `: ${a.rejectReason}` : "."} Tuzatib, qayta yuborishingiz mumkin.</p>}
          {a.status === "SUSPENDED" && <p className="text-sm text-danger">Sotuvchi huquqingiz to'xtatilgan{a.rejectReason ? `: ${a.rejectReason}` : "."} Savol bo'lsa administratorga murojaat qiling.</p>}
          {a.status === "APPROVED" && <p className="flex items-center gap-1.5 text-sm text-success"><CheckCircle2 className="h-4 w-4" aria-hidden />Siz tasdiqlangan sotuvchisiz.</p>}
        </CardContent></Card>)}
      {a?.status === "APPROVED" && <MyProducts />}
      {a?.status === "APPROVED" && <EarningsCard />}
      {a?.status === "APPROVED" && <PayoutCard />}
      {editable && <ApplicationForm app={a} onDone={reload} />}
    </div>
  );
}

/** Tasdiqlangan sotuvchining materiallari: holati bilan ro'yxat va yangi material qo'shish. */
function MyProducts() {
  const q = useQuery<{ products: SellerProduct[]; limits: Limits }>("/api/materials/seller/products");
  return (
    <Card><CardContent className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-extrabold">Mening materiallarim</p>
        <Button asChild size="sm"><Link href="/market/sotuvchi/materiallar/yangi"><Plus className="h-4 w-4" />Yangi material</Link></Button>
      </div>
      <QueryView q={q}>{(d) => d.products.length === 0 ? (
        <p className="rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">Hali material yo'q. «Yangi material» tugmasi bilan birinchisini qo'shing: ma'lumot va fayl yuklaysiz, narx taklif qilasiz, administrator tasdiqlagach sotuvga chiqarasiz.</p>
      ) : (
        <ul className="divide-y divide-border">
          {d.products.map((p) => {
            const st = PRODUCT_STATUS[p.status];
            const price = shownPrice(p);
            return (
              <li key={p.id}>
                <Link href={`/market/sotuvchi/materiallar/${p.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-muted">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7C3AED]/10 text-[#7C3AED]"><FileText className="h-5 w-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p.category} · {price ? fmtUzs(price) : "Bepul"}{p.format ? ` · ${p.format.toUpperCase()}` : " · fayl yo'q"}</span>
                  </span>
                  <Badge variant={st?.v}>{st?.t ?? p.status}</Badge>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>);
          })}
        </ul>)}</QueryView>
      <p className="text-xs text-muted-foreground">Komissiya: {(q.data ? q.data.limits.commissionBps / 100 : 15).toLocaleString("uz-UZ")}%. Narxni administrator tasdiqlaydi; tasdiqlanmagan material sotuvga chiqmaydi.</p>
    </CardContent></Card>
  );
}

/** Hisoblangan daromad (faqat ko'rish). Pul hali to'lab berilmaydi: to'lov tartibi tasdiqlanmagan. */
function EarningsCard() {
  const q = useQuery<{ earnings: Earnings; truncated: boolean }>("/api/materials/seller/earnings");
  return (
    <Card><CardContent className="space-y-3">
      <p className="flex items-center gap-2 text-lg font-extrabold"><Wallet className="h-5 w-5 text-[#7C3AED]" aria-hidden />Daromad</p>
      <QueryView q={q}>{({ earnings: e, truncated }) => (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Hisoblangan (sizga)</dt><dd className="mt-0.5 text-xl font-extrabold">{fmtUzs(e.confirmedUzs)}</dd><dd className="text-xs text-muted-foreground">{e.confirmedCount} ta to'langan savdo</dd></div>
            <div className="rounded-xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">To'lov kutilmoqda</dt><dd className="mt-0.5 text-xl font-extrabold">{fmtUzs(e.pendingUzs)}</dd><dd className="text-xs text-muted-foreground">{e.pendingCount} ta buyurtma, kafolatsiz</dd></div>
            <div className="rounded-xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Qaytarilgan</dt><dd className="mt-0.5 text-xl font-extrabold">{fmtUzs(e.refundedUzs)}</dd><dd className="text-xs text-muted-foreground">{e.refundedCount} ta, daromaddan chiqarilgan</dd></div>
          </dl>
          {e.confirmedCount > 0 && <p className="text-sm text-muted-foreground">Umumiy savdo {fmtUzs(e.grossUzs)}, platforma komissiyasi {fmtUzs(e.platformUzs)}.{e.freeCount ? ` Bepul yuklab olish: ${e.freeCount} ta.` : ""}</p>}
          {e.byProduct.length > 0 ? (
            <div>
              <p className="mb-1 text-sm font-semibold">Materiallar bo'yicha</p>
              <ul className="divide-y divide-border text-sm">{e.byProduct.map((p) => <li key={p.productId} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{p.title}</span><span className="shrink-0 text-muted-foreground">{p.sales} ta · <b className="text-foreground">{fmtUzs(p.sellerUzs)}</b></span></li>)}</ul>
            </div>
          ) : <p className="rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">Hali to'langan savdo yo'q.</p>}
          {e.recent.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-semibold">So'nggi savdolar</p>
              <ul className="divide-y divide-border text-sm">{e.recent.map((s, i) => <li key={`${s.productId}-${s.at}-${i}`} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{s.title}<span className="text-muted-foreground"> · {s.at.slice(0, 10)}</span></span><span className="shrink-0">{fmtUzs(s.sellerUzs)}</span></li>)}</ul>
            </div>)}
          {truncated && <p className="text-xs text-muted-foreground">Ro'yxat juda uzun: faqat so'nggi savdolar hisobga olindi.</p>}
        </>)}</QueryView>
      <p className="rounded-xl bg-amber/10 px-3.5 py-2.5 text-xs">Bu hisoblangan summa. Pulni so'rash uchun pastdagi «Pul chiqarish» kartasidan foydalaning.</p>
    </CardContent></Card>
  );
}

type Payouts = { enabled: boolean; minUzs: number; earnedUzs: number; paidOutUzs: number; availableUzs: number; debtUzs: number; openId: string | null; payouts: { id: string; amountUzs: number; status: string; destination: string; rejectReason: string | null; reference: string | null; createdAt: string; processedAt: string | null }[] };
const PST: Record<string, { t: string; v: "neutral" | "blue" | "amber" | "success" | "danger" }> = { REQUESTED: { t: "Kutilmoqda", v: "amber" }, PAID: { t: "To'langan", v: "success" }, REJECTED: { t: "Rad etilgan", v: "danger" }, CANCELED: { t: "Bekor qilingan", v: "neutral" } };

/** Pul chiqarish: qo'lda. So'rov yuboriladi, admin pulni o'zi o'tkazib "to'landi" deb belgilaydi. */
function PayoutCard() {
  const q = useQuery<Payouts>("/api/materials/seller/payouts");
  const toast = useToast();
  const [amount, setAmount] = React.useState(""); const [dest, setDest] = React.useState(""); const [busy, setBusy] = React.useState("");
  const send = async () => {
    setBusy("send");
    const r = await api("/api/materials/seller/payouts", "POST", { amountUzs: Number(amount.replace(/\s/g, "")), destination: dest });
    setBusy("");
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", "So'rov yuborildi. Administrator pulni o'tkazgach, shu yerda «To'langan» deb ko'rinadi."); setAmount(""); q.reload();
  };
  const cancel = async (id: string) => {
    setBusy(id);
    const r = await api(`/api/materials/seller/payouts/${id}`, "DELETE");
    setBusy("");
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", "So'rov bekor qilindi."); q.reload();
  };
  return (
    <Card><CardContent className="space-y-3">
      <p className="flex items-center gap-2 text-lg font-extrabold"><Wallet className="h-5 w-5 text-[#7C3AED]" aria-hidden />Pul chiqarish</p>
      <QueryView q={q}>{(d) => (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Yechib olish mumkin</dt><dd className="mt-0.5 text-xl font-extrabold">{fmtUzs(d.availableUzs)}</dd></div>
            <div className="rounded-xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Hisoblangan jami</dt><dd className="mt-0.5 text-xl font-extrabold">{fmtUzs(d.earnedUzs)}</dd></div>
            <div className="rounded-xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Sizga to'langan</dt><dd className="mt-0.5 text-xl font-extrabold">{fmtUzs(d.paidOutUzs)}</dd></div>
          </dl>
          {d.debtUzs > 0 && <p className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm">Qaytarilgan savdolar tufayli {fmtUzs(d.debtUzs)} ortiqcha to'langan: yangi so'rov yuborib bo'lmaydi.</p>}
          {!d.enabled ? <p className="rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">Pul chiqarish hozircha yopiq. Administrator ochgach shu yerda so'rov yuborasiz.</p>
            : d.openId ? <p className="rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">Kutilayotgan so'rovingiz bor: u hal bo'lgunicha yangisini yuborib bo'lmaydi.</p>
            : d.debtUzs === 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Summa (so'm)" hint={`Eng kam ${fmtUzs(d.minUzs)}`}><Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d\s]/g, ""))} placeholder={String(d.availableUzs)} /></Field>
                <Field label="Pul qayerga o'tkazilsin" hint="Masalan: karta egasi va oxirgi 4 raqam. Pasport yoki JShShIR yozmang."><Input value={dest} maxLength={200} onChange={(e) => setDest(e.target.value)} /></Field>
                <div className="sm:col-span-2"><Button loading={busy === "send"} disabled={!amount || dest.trim().length < 5} onClick={send}><Send className="h-4 w-4" aria-hidden />So'rov yuborish</Button></div>
              </div>)}
          {d.payouts.length > 0 && (
            <ul className="divide-y divide-border text-sm">{d.payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0"><b>{fmtUzs(p.amountUzs)}</b><span className="text-muted-foreground"> · {p.createdAt.slice(0, 10)}</span>
                  {p.status === "REJECTED" && p.rejectReason && <span className="block text-xs text-danger">Sabab: {p.rejectReason}</span>}
                  {p.status === "PAID" && p.reference && <span className="block text-xs text-muted-foreground">Izoh: {p.reference}</span>}</span>
                <span className="flex items-center gap-2"><Badge variant={PST[p.status]?.v ?? "neutral"}>{PST[p.status]?.t ?? p.status}</Badge>
                  {p.status === "REQUESTED" && <Button size="sm" variant="outline" loading={busy === p.id} onClick={() => cancel(p.id)}>Bekor qilish</Button>}</span>
              </li>))}</ul>)}
          <p className="text-xs text-muted-foreground">Pul qo'lda o'tkaziladi: so'rovingizni administrator ko'rib chiqadi. Qaytarilgan savdo uchun ulush balansdan chiqariladi.</p>
        </>)}</QueryView>
    </CardContent></Card>
  );
}

function ApplicationForm({ app, onDone }: { app: App | null; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = React.useState({ shopName: app?.shopName ?? "", about: app?.about ?? "", consent: app?.consent ?? false });
  const [busy, setBusy] = React.useState<"" | "save" | "send">(""); const [err, setErr] = React.useState("");
  const save = async () => api("/api/materials/seller/application", "PUT", f);
  const run = (send: boolean) => async (e?: React.FormEvent) => {
    e?.preventDefault(); setErr(""); setBusy(send ? "send" : "save");
    let r = await save();
    if (r.ok && send) r = await api("/api/materials/seller/application", "POST");
    setBusy("");
    if (!r.ok) { setErr(r.error); return; }
    toast("success", send ? "Ariza yuborildi. Administrator ko'rib chiqadi." : "Qoralama saqlandi."); onDone();
  };
  return (
    <Card><CardContent>
      <form onSubmit={run(false)} className="space-y-4">
        <p className="flex items-center gap-2 text-lg font-extrabold"><Store className="h-5 w-5 text-[#7C3AED]" aria-hidden />{app ? "Arizani tahrirlash" : "Sotuvchi bo'lish"}</p>
        <Field label="Do'kon yoki muallif nomi" hint="Xaridorlarga ko'rinadi (3–60 belgi)"><Input value={f.shopName} onChange={(e) => setF({ ...f, shopName: e.target.value })} required minLength={3} maxLength={60} /></Field>
        <Field label="O'zingiz haqingizda" hint="Ixtiyoriy: qaysi fan va sinflar bo'yicha material tayyorlaysiz"><Textarea value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} maxLength={500} /></Field>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[hsl(var(--primary))]" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
          <span>Yuklaydigan materiallarim o'zimniki yoki ularni sotishga huquqim borligini tasdiqlayman. Boshqalarning mualliflik huquqini buzmayman. Materiallar tekshiruvdan o'tgach sotuvga chiqishini va platforma komissiya olishini bilaman.</span>
        </label>
        {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="submit" variant="outline" loading={busy === "save"} disabled={busy === "send"}>Qoralamani saqlash</Button>
          <Button type="button" loading={busy === "send"} disabled={busy === "save" || !f.consent || f.shopName.trim().length < 3} onClick={() => void run(true)()}><Send className="h-4 w-4" />Tekshiruvga yuborish</Button>
        </div>
      </form>
    </CardContent></Card>
  );
}
