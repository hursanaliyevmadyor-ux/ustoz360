"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, ExternalLink, FlaskConical, Upload } from "lucide-react";
import { api } from "@/lib/admin-client";
import { PAY_METHOD_LABEL, RECEIPT_ACCEPT, RECEIPT_MAX_BYTES, type OrderView } from "@/lib/market-orders";
import { modules } from "@/lib/modules";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { OrderItems, ReceiptBadge, ReferenceCode, StateBadge, fmtSize, fmtWhen } from "@/components/market/order-parts";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery<{ order: OrderView }>(`/api/materials/orders/${id}`);
  return (
    <>
      <PageHeader module={modules[3]} title="Buyurtma" description="To'lov holati va materiallar"
        actions={<Button asChild variant="outline"><Link href="/market/buyurtmalar"><ArrowLeft className="h-4 w-4" />Buyurtmalarim</Link></Button>} />
      <QueryView q={q}>{(d) => <Body o={d.order} reload={q.reload} />}</QueryView>
    </>
  );
}

function Body({ o, reload }: { o: OrderView; reload: () => void }) {
  const paid = o.state === "paid";
  return (
    <div className="max-w-3xl space-y-4">
      <Card><CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <StateBadge state={o.state} />
          <ReferenceCode code={o.reference} />
          <span className="text-sm text-muted-foreground">{fmtWhen(o.createdAt)}</span>
          <b className="ml-auto text-xl">{o.totalUzs ? fmtUzs(o.totalUzs) : "Bepul"}</b>
        </div>
        {paid && <p className="flex items-center gap-2 rounded-xl bg-success/10 px-3.5 py-2.5 text-sm text-success" role="status"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />{o.totalUzs ? "To'lov tasdiqlandi. " : ""}Materiallarni quyidan yuklab olishingiz mumkin.</p>}
        <OrderItems items={o.items} paid={paid} />
      </CardContent></Card>
      <Status o={o} />
      {o.method === "mock" && (o.state === "pay" || o.canMockPay) && <MockPay o={o} reload={reload} />}
      {o.method === "manual" && (o.canUploadReceipt || o.receipts.length > 0 || o.instructions) && <Receipts o={o} reload={reload} />}
      {o.method === "webhook" && o.checkoutUrl && (
        <Card><CardContent className="space-y-3">
          <p className="font-bold">Onlayn to'lov</p>
          <Button asChild><a href={o.checkoutUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />To'lovga o'tish</a></Button>
          <p className="text-sm text-muted-foreground">To'lov tasdiqlangach materiallar shu sahifada ochiladi.</p>
        </CardContent></Card>)}
      {o.canCancel && <Cancel id={o.id} onDone={reload} />}
    </div>
  );
}

/** Holatga mos qisqa tushuntirish. */
function Status({ o }: { o: OrderView }) {
  const text: Record<string, string | null> = {
    pay: o.method === "mock" ? null : `Buyurtma ${fmtWhen(o.expiresAt)} gacha to'lanishi kerak, aks holda u yopiladi.`,
    checking: "Chekingiz administratorga yuborilgan. Tekshirilgach natija haqida xabar keladi. Tekshiruv paytida buyurtmani bekor qilib bo'lmaydi.",
    review: "To'lovingiz tekshirilmoqda. Administrator natijani xabar qiladi.",
    expired: o.canUploadReceipt ? "Buyurtma muddati tugagan. Agar to'lovni allaqachon amalga oshirgan bo'lsangiz, chekni yuklang: administrator tekshiradi." : "Buyurtma muddati tugagan. Kerak bo'lsa, savatchadan yangi buyurtma bering.",
    canceled: "Buyurtma bekor qilingan. Kerak bo'lsa, savatchadan yangi buyurtma bering.",
    failed: "To'lov rad etilgan. Kerak bo'lsa, yangi buyurtma bering.",
    refunded: "To'lov qaytarilgan: yuklab olish yopilgan.",
    paid: null,
  };
  const t = text[o.state];
  return t ? <p className="rounded-xl bg-muted px-3.5 py-2.5 text-sm" role="status">{t}</p> : null;
}

/** Soxta to'lov (faqat ishlab chiqish muhiti: server ishlab chiqarishda bu usulni umuman yaratmaydi). */
function MockPay({ o, reload }: { o: OrderView; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true);
    const r = await api(`/api/materials/orders/${o.id}/mock-pay`, "POST");
    setBusy(false);
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", "Soxta to'lov qabul qilindi."); reload();
  };
  return (
    <Card><CardContent className="space-y-3">
      <p className="flex items-center gap-2 font-bold"><FlaskConical className="h-4 w-4" aria-hidden />{PAY_METHOD_LABEL.mock}</p>
      <p className="text-sm text-muted-foreground">Bu sinov muhiti: haqiqiy pul olinmaydi, tugma faqat butun jarayonni (to'lov, yuklab olish) sinash uchun. Ishlab chiqarishda bu usul umuman bo'lmaydi.</p>
      {o.canMockPay && <Button loading={busy} onClick={go}>Soxta to'lov qilish</Button>}
    </CardContent></Card>
  );
}

/** Bank o'tkazmasi: administrator yozgan ko'rsatma, chek yuklash va yuklangan cheklar. */
function Receipts({ o, reload }: { o: OrderView; reload: () => void }) {
  const toast = useToast();
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const send = async () => {
    if (!file) return;
    if (file.size > RECEIPT_MAX_BYTES) { toast("error", `Fayl ${Math.floor(RECEIPT_MAX_BYTES / 1048576)} MB dan oshmasin.`); return; }
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", file);
      const res = await fetch(`/api/materials/orders/${o.id}/receipt`, { method: "POST", body: fd });
      const d = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) { toast("error", d.error ?? "Chekni yuklab bo'lmadi."); return; }
      toast("success", "Chek yuborildi: administrator tekshiradi.");
      setFile(null); if (input.current) input.current.value = "";
      reload();
    } catch { toast("error", "Server bilan aloqa yo'q. Internetni tekshirib, qayta urinib ko'ring."); }
    finally { setBusy(false); }
  };
  return (
    <Card><CardContent className="space-y-4">
      <p className="font-bold">{PAY_METHOD_LABEL.manual}</p>
      {o.instructions && (
        <div className="space-y-2 rounded-xl bg-muted p-4 text-sm">
          <p className="font-semibold">To'lov ko'rsatmasi</p>
          <p className="whitespace-pre-wrap">{o.instructions}</p>
          <p className="text-muted-foreground">To'lov izohiga buyurtma kodini yozing: <b className="text-foreground">{o.reference}</b></p>
        </div>)}
      {o.canUploadReceipt && (
        <div className="space-y-2">
          <label htmlFor="receipt-file" className="text-sm font-semibold">To'lov chekini yuklang (rasm yoki PDF, 4 MB gacha)</label>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={input} id="receipt-file" type="file" accept={RECEIPT_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="min-w-0 max-w-full flex-1 basis-full rounded-xl border border-border bg-background px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-semibold sm:basis-0" />
            <Button disabled={!file} loading={busy} onClick={send}><Upload className="h-4 w-4" aria-hidden />Yuborish</Button>
          </div>
          <p className="text-xs text-muted-foreground">Chekni faqat administrator ko'radi. Faylda kartaning to'liq raqami yoki boshqa keraksiz shaxsiy ma'lumot ko'rinmasin.</p>
        </div>)}
      {o.receipts.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border" aria-label="Yuklangan cheklar">
          {o.receipts.map((r) => (
            <li key={r.id} className="space-y-1 px-3.5 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <ReceiptBadge status={r.status} />
                <span className="text-xs text-muted-foreground">{fmtSize(r.sizeBytes)} · {fmtWhen(r.createdAt)}</span>
              </div>
              <p className="break-words font-medium">{r.name}</p>
              {r.status === "REJECTED" && r.rejectReason && <p className="text-danger">Sabab: {r.rejectReason}</p>}
            </li>))}
        </ul>)}
    </CardContent></Card>
  );
}

function Cancel({ id, onDone }: { id: string; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const go = async () => {
    if (!window.confirm("Buyurtma bekor qilinadi. Davom etamizmi?")) return;
    setBusy(true);
    const r = await api(`/api/materials/orders/${id}/cancel`, "POST");
    setBusy(false);
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", "Buyurtma bekor qilindi."); onDone();
  };
  return <Button variant="outline" loading={busy} onClick={go}>Buyurtmani bekor qilish</Button>;
}
