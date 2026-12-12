"use client";
import * as React from "react";
import { Wallet } from "lucide-react";
import { modules } from "@/lib/modules";
import { useQuery } from "@/lib/use-query";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Card, CardContent } from "@/components/ui/card";
import { serviceLabel } from "@/server/walletlogic";

type D = { enabled: boolean; balance: number; services: { key: string; label: string; price: number | null }[]; history: { id: string; type: string; delta: number; service: string | null; note: string | null; createdAt: string }[] };
const T: Record<string, string> = { GRANT: "Qo'shildi", HOLD: "Band qilindi", RELEASE: "Qaytarildi" };

export default function Page() {
  const q = useQuery<D>("/api/wallet");
  return (
    <>
      <PageHeader module={modules[3]} title="USTOZ HAMYON" description="UstCoin (UC): AI xizmatlari uchun hisob. 1 UC = 100 so'm. Market xaridiga ishlatilmaydi va boshqaga o'tkazilmaydi." />
      <Card><CardContent className="space-y-4">
        <QueryView q={q}>{(d) => (
          <>
            <div className="flex items-center gap-3 rounded-xl bg-muted p-4"><Wallet className="h-6 w-6 text-[#7C3AED]" aria-hidden /><div><p className="text-xs text-muted-foreground">Balans</p><p className="text-2xl font-extrabold">{d.balance} UC</p></div></div>
            {!d.enabled && <p className="rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">Hamyon hozircha yopiq: xizmatlar UC bilan ishlamaydi.</p>}
            <div><p className="mb-1 text-sm font-semibold">Xizmat narxlari</p>
              <ul className="divide-y divide-border text-sm">{d.services.map((s) => <li key={s.key} className="flex justify-between py-2"><span>{s.label}</span><span className="text-muted-foreground">{s.price == null ? "narx belgilanmagan" : `${s.price} UC`}</span></li>)}</ul></div>
            <div><p className="mb-1 text-sm font-semibold">Tarix</p>
              {d.history.length === 0 ? <p className="text-sm text-muted-foreground">Hali yozuv yo'q.</p> : (
                <ul className="divide-y divide-border text-sm">{d.history.map((h) => <li key={h.id} className="flex justify-between gap-3 py-2"><span className="min-w-0">{T[h.type] ?? h.type}{h.service ? ` · ${serviceLabel(h.service)}` : ""}{h.note ? ` · ${h.note}` : ""}<span className="block text-xs text-muted-foreground">{h.createdAt.slice(0, 10)}</span></span><b className="shrink-0">{h.delta > 0 ? "+" : ""}{h.delta} UC</b></li>)}</ul>)}</div>
            <p className="text-xs text-muted-foreground">UC hozircha administrator tomonidan beriladi. Onlayn to'ldirish keyinroq.</p>
          </>)}</QueryView>
      </CardContent></Card>
    </>
  );
}