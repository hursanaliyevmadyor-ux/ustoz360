"use client";
import * as React from "react";
import { Check, FileSearch, ShieldAlert, X } from "lucide-react";
import { adminModule } from "@/lib/modules";
import { api } from "@/lib/admin-client";
import type { AdminOrderView } from "@/lib/market-orders";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { ReceiptBadge, StateBadge, fmtSize, fmtWhen } from "@/components/market/order-parts";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/states";
import { Table, Td, Th } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";

type List = { orders: AdminOrderView[]; total: number; page: number; pages: number; attention: number };
const FILTERS = [{ v: "attention", t: "Tekshirishni kutayotganlar" }, { v: "paid", t: "To'langanlar" }, { v: "all", t: "Hammasi" }] as const;

export default function Page() {
  const [filter, setFilter] = React.useState<string>("attention");
  const [page, setPage] = React.useState(1);
  const [reject, setReject] = React.useState<AdminOrderView | null>(null);
  const toast = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const list = useQuery<List>(`/api/admin/materials/orders?${new URLSearchParams({ filter, ...(page > 1 && { page: String(page) }) })}`);

  const approve = async (o: AdminOrderView) => {
    if (!window.confirm(`Pul tushganini tekshirdingizmi? Tasdiqlansa xaridorga materiallar ochiladi (${fmtUzs(o.totalUzs)}, kod ${o.reference}).`)) return;
    setBusy(o.id);
    const r = await api(`/api/admin/materials/orders/${o.id}`, "PATCH", { action: "approve" });
    setBusy(null);
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", "Tasdiqlandi: materiallar xaridorga ochildi."); list.reload();
  };

  return (
    <>
      <PageHeader module={adminModule} title="Material buyurtmalari" description="Xaridorlar cheklarini tekshiring: pul tushganini bank hisobingizda ko'rib, keyin tasdiqlang" />
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <Select className="w-72" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} aria-label="Filtr">
            {FILTERS.map((f) => <option key={f.v} value={f.v}>{f.t}</option>)}
          </Select>
          {list.data && list.data.attention > 0 && <Badge variant="amber">{list.data.attention} ta tekshirishni kutmoqda</Badge>}
        </div>
        <QueryView q={list}>{(d) => d.orders.length === 0 ? (
          <div className="p-4 pt-0"><EmptyState title="Buyurtma yo'q" text={filter === "attention" ? "Tekshirishni kutayotgan chek yo'q." : "Bu filtrda buyurtma yo'q."} /></div>
        ) : (
          <>
            <Table><thead><tr><Th>Buyurtma</Th><Th>Materiallar</Th><Th>Cheklar va amallar</Th></tr></thead><tbody>
              {d.orders.map((o) => (
                <tr key={o.id}>
                  <Td className="align-top">
                    <code className="font-bold tracking-wider">{o.reference}</code>
                    <p className="mt-1 text-xs text-muted-foreground">{o.buyer}</p>
                    <p className="text-xs text-muted-foreground">{fmtWhen(o.createdAt)}</p>
                    <div className="mt-1.5"><StateBadge state={o.state} /></div>
                    <p className="mt-1.5 whitespace-nowrap font-semibold">{o.totalUzs ? fmtUzs(o.totalUzs) : "Bepul"}</p>
                  </Td>
                  <Td className="align-top">
                    <ul className="space-y-1.5 text-sm">{o.items.map((it) => <li key={it.productId}>{it.title}{it.priceUzs ? <span className="whitespace-nowrap text-muted-foreground"> · {fmtUzs(it.priceUzs)}</span> : null}</li>)}</ul>
                  </Td>
                  <Td className="min-w-[230px] align-top">
                    {o.receipts.length === 0 ? <span className="text-sm text-muted-foreground">Chek yuklanmagan</span> : (
                      <ul className="space-y-2">
                        {o.receipts.map((r) => (
                          <li key={r.id} className="space-y-0.5 text-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <ReceiptBadge status={r.status} />
                              <a href={`/api/admin/materials/receipts/${r.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><FileSearch className="h-4 w-4" aria-hidden />Chekni ochish</a>
                            </div>
                            <p className="text-xs text-muted-foreground">{r.name} · {fmtSize(r.sizeBytes)} · {fmtWhen(r.createdAt)}</p>
                            {r.elsewhere > 0 && <p className="flex items-center gap-1 text-xs font-semibold text-danger"><ShieldAlert className="h-3.5 w-3.5" aria-hidden />Bu fayl boshqa {r.elsewhere} ta buyurtmada ham bor: tekshiring</p>}
                            {r.status === "REJECTED" && r.rejectReason && <p className="text-xs text-danger">Sabab: {r.rejectReason}</p>}
                          </li>))}
                      </ul>)}
                    {(o.canApprove || o.canReject) && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {o.canApprove && <Button size="sm" loading={busy === o.id} onClick={() => approve(o)}><Check className="h-4 w-4" aria-hidden />Tasdiqlash</Button>}
                        {o.canReject && <Button size="sm" variant="outline" onClick={() => setReject(o)}><X className="h-4 w-4" aria-hidden />Rad etish</Button>}
                      </div>)}
                  </Td>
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
      {reject && <RejectDialog order={reject} onClose={() => setReject(null)} onDone={() => { setReject(null); list.reload(); }} />}
    </>
  );
}

/** Rad etish: sabab shart, u xaridorga ko'rinadi (u tuzatib yangi chek yuklaydi). */
function RejectDialog({ order, onClose, onDone }: { order: AdminOrderView; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true);
    const r = await api(`/api/admin/materials/orders/${order.id}`, "PATCH", { action: "reject", reason });
    setBusy(false);
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", "Chek rad etildi: xaridorga sabab yuborildi."); onDone();
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent title="Chekni rad etish" description={`${order.reference} · ${order.buyer}`}>
        <div className="space-y-4">
          <Field label="Sabab" hint="Xaridor shuni ko'radi: nima noto'g'ri ekanini aniq yozing (masalan, summa mos kelmadi, chek o'qilmayapti).">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={4} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Bekor</Button>
            <Button loading={busy} disabled={reason.trim().length < 5} onClick={go}>Rad etish</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
