"use client";
import * as React from "react";
import Link from "next/link";
import { Coins } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { useShell } from "@/components/layout/shell-context";

/** Fayl turiga qarab bir xil rang: PDF qizil, Word ko'k, PowerPoint to'q sariq, Excel yashil. Karta rasmi bo'lmasa shu ko'rinadi. */
const FORMAT_TONE: Record<string, string> = {
  pdf: "bg-danger/10 text-danger", docx: "bg-primary/10 text-primary", doc: "bg-primary/10 text-primary",
  pptx: "bg-amber/15 text-amber", xlsx: "bg-success/10 text-success",
};
export const formatTone = (f: string) => FORMAT_TONE[f.toLowerCase()] ?? "bg-muted text-muted-foreground";

/** Rasmsiz karta boshi: tekis rang va katta fayl turi (gradient yo'q). */
export function CoverTile({ label, sub, tone, className }: { label: string; sub?: string; tone?: string; className?: string }) {
  return (
    <div className={cn("flex h-28 flex-col items-center justify-center gap-0.5", tone ?? formatTone(label), className)} aria-hidden>
      <span className="text-3xl font-black tracking-wider">{label.toUpperCase()}</span>
      {sub && <span className="text-xs font-semibold opacity-80">{sub}</span>}
    </div>
  );
}

/** Narx: bepul bo'lsa yashil belgi, aks holda katta raqam va "so'm". */
export function PriceTag({ uzs, className }: { uzs: number; className?: string }) {
  if (!uzs) return <span className={cn("inline-flex items-center rounded-full bg-success/10 px-2.5 py-0.5 text-sm font-bold text-success", className)}>Bepul</span>;
  return <span className={cn("text-lg font-extrabold tabular-nums", className)}>{fmtUzs(uzs).replace(" so'm", "")}<span className="ml-1 text-xs font-semibold text-muted-foreground">so'm</span></span>;
}

/** Kirgan foydalanuvchining UC balansi (hamyonga havola). Kirmagan bo'lsa yoki yuklanmasa ko'rinmaydi. */
export function UcChip() {
  const { me } = useShell();
  const q = useQuery<{ balance: number }>(me ? "/api/wallet" : null);
  if (!me || !q.data) return null;
  return (
    <Link href="/market/hamyon" className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 text-sm font-semibold hover:bg-muted" title="UstCoin hamyoni">
      <Coins className="h-4 w-4 text-amber" aria-hidden /><span className="tabular-nums">{q.data.balance} UC</span>
    </Link>
  );
}