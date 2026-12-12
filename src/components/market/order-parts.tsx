"use client";
import * as React from "react";
import Link from "next/link";
import { Copy, Download } from "lucide-react";
import { ORDER_STATE_LABEL, ORDER_STATE_TONE, RECEIPT_LABEL, type OrderItemView, type OrderState, type ReceiptStatus } from "@/lib/market-orders";
import { fmtUzs } from "@/lib/plans";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Buyurtma sahifalari uchun umumiy bo'laklar (xaridor ro'yxati, buyurtma sahifasi va admin sahifasi bir xil ko'rinsin). */

const pad2 = (n: number) => String(n).padStart(2, "0");
/** Sana va vaqt: kun.oy.yil soat:daqiqa (brauzer tiliga bog'liq emas: «uz-UZ» ba'zi brauzerlarda «2026 M12 9» deb chiqadi). */
export const fmtWhen = (iso: string) => { const d = new Date(iso); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
export const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export const StateBadge = ({ state }: { state: OrderState }) => <Badge variant={ORDER_STATE_TONE[state]}>{ORDER_STATE_LABEL[state]}</Badge>;

const RECEIPT_TONE: Record<ReceiptStatus, "amber" | "success" | "danger"> = { PENDING: "amber", APPROVED: "success", REJECTED: "danger" };
export const ReceiptBadge = ({ status }: { status: ReceiptStatus }) => <Badge variant={RECEIPT_TONE[status]}>{RECEIPT_LABEL[status]}</Badge>;

/** Buyurtma kodi (bank izohiga yoziladi) va nusxalash tugmasi. */
export function ReferenceCode({ code }: { code: string }) {
  const toast = useToast();
  return (
    <span className="inline-flex items-center gap-2">
      <code className="text-base font-bold tracking-wider">{code}</code>
      <button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-border" aria-label="Kodni nusxalash"
        onClick={() => { void navigator.clipboard?.writeText(code); toast("success", "Kod nusxalandi."); }}><Copy className="h-4 w-4" aria-hidden /></button>
    </span>
  );
}

/**
 * Faylni yuklab oladi (to'langan materiallar). Oddiy havola emas: server xato qaytarsa (masalan material yangilanmoqda) sahifa JSON ga
 * o'tib ketmasin, foydalanuvchi tushunarli xabar ko'rsin.
 */
export function DownloadButton({ fileId, name }: { fileId: string; name: string }) {
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/materials/files/${fileId}`);
      if (!r.ok) { const d = await r.json().catch(() => ({})) as { error?: string }; toast("error", d.error ?? "Faylni yuklab bo'lmadi."); return; }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch { toast("error", "Server bilan aloqa yo'q. Internetni tekshirib, qayta urinib ko'ring."); }
    finally { setBusy(false); }
  };
  return <Button size="sm" loading={busy} onClick={go}><Download className="h-4 w-4" aria-hidden />Yuklab olish</Button>;
}

/** Buyurtmadagi materiallar: nomi, turi, narxi; to'langan bo'lsa yuklab olish tugmasi. */
export function OrderItems({ items, paid }: { items: OrderItemView[]; paid: boolean }) {
  return (
    <ul className="divide-y divide-border" aria-label="Buyurtmadagi materiallar">
      {items.map((it) => (
        <li key={it.productId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {it.format && <Badge variant="blue">{it.format.toUpperCase()}</Badge>}
              {it.sizeBytes ? <Badge>{fmtSize(it.sizeBytes)}</Badge> : null}
            </div>
            {it.slug ? <Link href={`/market/materiallar/${it.slug}`} className="mt-1 block font-bold leading-snug hover:underline">{it.title}</Link> : <p className="mt-1 font-bold leading-snug">{it.title}</p>}
          </div>
          <b className="shrink-0 text-sm">{it.priceUzs ? fmtUzs(it.priceUzs) : "Bepul"}</b>
          {paid && (it.fileId
            ? <DownloadButton fileId={it.fileId} name={it.fileName ?? "material"} />
            : <span className="basis-full text-sm text-muted-foreground sm:basis-auto">Fayl hozircha mavjud emas (material yangilanmoqda).</span>)}
        </li>
      ))}
    </ul>
  );
}
