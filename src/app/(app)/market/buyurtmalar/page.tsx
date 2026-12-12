"use client";
import Link from "next/link";
import { ChevronRight, ReceiptText } from "lucide-react";
import type { OrderView } from "@/lib/market-orders";
import { modules } from "@/lib/modules";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { CartLink } from "@/components/market/cart";
import { OrderItems, StateBadge, fmtWhen } from "@/components/market/order-parts";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";

export default function Page() {
  const q = useQuery<{ orders: OrderView[] }>("/api/materials/orders");
  return (
    <>
      <PageHeader module={modules[3]} title="Buyurtmalarim" description="Materiallar buyurtmalari va xaridlaringiz"
        actions={<><Button asChild variant="outline"><Link href="/market/materiallar">Materiallar</Link></Button><CartLink /></>} />
      <QueryView q={q}>{(d) => d.orders.length === 0 ? (
        <EmptyState icon={ReceiptText} title="Hali buyurtma yo'q" text="Materiallar bo'limidan kerakli materialni tanlab, savatcha orqali buyurtma bering."
          action={<Button asChild variant="outline"><Link href="/market/materiallar">Materiallarga o'tish</Link></Button>} />
      ) : (
        <ul className="max-w-3xl space-y-3" aria-label="Buyurtmalar">
          {d.orders.map((o) => (
            <li key={o.id}>
              <Card><CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <StateBadge state={o.state} />
                  <code className="text-sm font-bold tracking-wider">{o.reference}</code>
                  <span className="text-sm text-muted-foreground">{fmtWhen(o.createdAt)}</span>
                  <b className="ml-auto">{o.totalUzs ? fmtUzs(o.totalUzs) : "Bepul"}</b>
                </div>
                <OrderItems items={o.items} paid={o.state === "paid"} />
                <Button asChild variant="outline" size="sm"><Link href={`/market/buyurtmalar/${o.id}`}>{o.state === "pay" || o.state === "checking" ? "To'lov va holat" : "Batafsil"}<ChevronRight className="h-4 w-4" aria-hidden /></Link></Button>
              </CardContent></Card>
            </li>))}
        </ul>)}
      </QueryView>
    </>
  );
}
