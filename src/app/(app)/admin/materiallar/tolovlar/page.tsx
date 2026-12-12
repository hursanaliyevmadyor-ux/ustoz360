"use client";
import * as React from "react";
import { Check, X } from "lucide-react";
import { adminModule } from "@/lib/modules";
import { api } from "@/lib/admin-client";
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
import { Switch } from "@/components/ui/switch";
import { Table, Td, Th } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";

type P = { id: string; shop: string; email: string | null; amountUzs: number; status: string; destination: string; rejectReason: string | null; reference: string | null; createdAt: string; processedAt: string | null; coveredNow: boolean | null };
type List = { payouts: P[]; total: number; page: number; pages: number; open: number };
type Settings = { payoutsEnabled: boolean; minPayoutUzs: number };
const ST: Record<string, { t: string; v: "neutral" | "amber" | "success" | "danger" }> = { REQUESTED: { t: "Kutilmoqda", v: "amber" }, PAID: { t: "To'langan", v: "success" }, REJECTED: { t: "Rad etilgan", v: "danger" }, CANCELED: { t: "Bekor qilingan", v: "neutral" } };
const when = (s: string) => new Date(s).toLocaleString("uz-UZ", { dateStyle: "short", timeStyle: "short" });

export default function Page() {
  const toast = useToast();
  const [filter, setFilter] = React.useState("open"); const [page, setPage] = React.useState(1);
  const [dlg, setDlg] = React.useState<{ p: P; action: "pay" | "reject" } | null>(null);
  const [busy, setBusy] = React.useState("");
  const list = useQuery<List>(`/api/admin/materials/payouts?${new URLSearchParams({ filter, ...(page > 1 && { page: String(page) }) })}`);
  const settings = useQuery<Settings>("/api/admin/materials/settings");
  const [min, setMin] = React.useState("");
  const save = async (body: object, ok: string) => {
    setBusy("set");
    const r = await api("/api/admin/materials/settings", "PUT", body);
    setBusy("");
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", ok); settings.reload();
  };
  return (
    <>
      <PageHeader module={adminModule} title="Sotuvchi to'lovlari" description="Sotuvchilarning pul chiqarish so'rovlari: pulni o'zingiz o'tkazib, keyin «To'landi» deb belgilang" />
      <Card className="mb-4 p-4">
        <QueryView q={settings}>{(s) => (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="font-bold">Pul chiqarish</p><p className="text-sm text-muted-foreground">{s.payoutsEnabled ? "Ochiq: sotuvchilar so'rov yubora oladi." : "Yopiq: sotuvchilar so'rov yubora olmaydi."}</p></div>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Eng kam summa (so'm)"><Input className="w-40" inputMode="numeric" value={min || String(s.minPayoutUzs)} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} /></Field>
              <Button variant="outline" loading={busy === "set"} disabled={!min || Number(min) < 1 || Number(min) === s.minPayoutUzs} onClick={() => save({ minPayoutUzs: Number(min) }, "Eng kam summa saqlandi.")}>Saqlash</Button>
              <Switch checked={s.payoutsEnabled} disabled={busy === "set"} aria-label="Pul chiqarishni yoqish" onCheckedChange={(on) => {
                if (on && !window.confirm("Sotuvchilar pul so'rashi mumkin bo'ladi. To'lov tartibi va qaytarish qoidalari tayyormi?")) return;
                save({ payoutsEnabled: on }, on ? "Pul chiqarish ochildi." : "Pul chiqarish yopildi.");
              }} />
            </div>
          </div>)}</QueryView>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <Select className="w-64" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} aria-label="Filtr"><option value="open">Kutayotganlar</option><option value="all">Hammasi</option></Select>
          {list.data && list.data.open > 0 && <Badge variant="amber">{list.data.open} ta kutmoqda</Badge>}
        </div>
        <QueryView q={list}>{(d) => d.payouts.length === 0 ? <div className="p-4 pt-0"><EmptyState title="So'rov yo'q" text="Bu filtrda pul chiqarish so'rovi yo'q." /></div> : (
          <>
            <Table><thead><tr><Th>Sotuvchi</Th><Th>Summa va manzil</Th><Th>Holat</Th></tr></thead><tbody>
              {d.payouts.map((p) => (
                <tr key={p.id}>
                  <Td className="align-top"><b>{p.shop}</b><p className="text-xs text-muted-foreground">{p.email}</p><p className="text-xs text-muted-foreground">{when(p.createdAt)}</p></Td>
                  <Td className="align-top"><p className="font-semibold">{fmtUzs(p.amountUzs)}</p><p className="mt-1 break-words text-sm">{p.destination}</p></Td>
                  <Td className="min-w-[220px] align-top">
                    <Badge variant={ST[p.status]?.v ?? "neutral"}>{ST[p.status]?.t ?? p.status}</Badge>
                    {p.processedAt && <p className="mt-1 text-xs text-muted-foreground">{when(p.processedAt)}</p>}
                    {p.reference && <p className="mt-1 text-xs">Izoh: {p.reference}</p>}
                    {p.rejectReason && <p className="mt-1 text-xs text-danger">Sabab: {p.rejectReason}</p>}
                    {p.status === "REQUESTED" && (
                      <>
                        {p.coveredNow === false && <p className="mt-1 text-xs font-semibold text-danger">Savdo qaytarilgan: sotuvchi ulushi endi yetmaydi.</p>}
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button size="sm" onClick={() => setDlg({ p, action: "pay" })}><Check className="h-4 w-4" aria-hidden />To'landi</Button>
                          <Button size="sm" variant="outline" onClick={() => setDlg({ p, action: "reject" })}><X className="h-4 w-4" aria-hidden />Rad etish</Button>
                        </div>
                      </>)}
                  </Td>
                </tr>))}
            </tbody></Table>
            {d.pages > 1 && <div className="flex items-center justify-center gap-3 p-4"><Button variant="outline" size="sm" disabled={d.page <= 1} onClick={() => setPage(d.page - 1)}>Oldingi</Button><span className="text-sm text-muted-foreground">{d.page} / {d.pages}</span><Button variant="outline" size="sm" disabled={d.page >= d.pages} onClick={() => setPage(d.page + 1)}>Keyingi</Button></div>}
          </>)}</QueryView>
      </Card>
      {dlg && <Decide p={dlg.p} action={dlg.action} onClose={() => setDlg(null)} onDone={() => { setDlg(null); list.reload(); }} />}
    </>
  );
}

function Decide({ p, action, onClose, onDone }: { p: P; action: "pay" | "reject"; onClose: () => void; onDone: () => void }) {
  const toast = useToast(); const [text, setText] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true);
    const r = await api(`/api/admin/materials/payouts/${p.id}`, "PATCH", action === "pay" ? { action, reference: text } : { action, reason: text });
    setBusy(false);
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", action === "pay" ? "To'langan deb belgilandi." : "So'rov rad etildi."); onDone();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={action === "pay" ? "To'landi deb belgilash" : "So'rovni rad etish"}>
        <p className="text-sm">{p.shop}: <b>{fmtUzs(p.amountUzs)}</b>. {action === "pay" ? "Pulni avval o'zingiz o'tkazing, keyin belgilang." : "Sabab sotuvchiga ko'rinadi."}</p>
        <p className="mt-1 break-words text-sm text-muted-foreground">{p.destination}</p>
        <Field label={action === "pay" ? "Izoh (ixtiyoriy: o'tkazma raqami)" : "Sabab"} className="mt-3">
          {action === "pay" ? <Input value={text} maxLength={120} onChange={(e) => setText(e.target.value)} /> : <Textarea rows={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Bekor</Button><Button loading={busy} disabled={action === "reject" && text.trim().length < 5} onClick={go}>{action === "pay" ? "To'landi" : "Rad etish"}</Button></div>
      </DialogContent>
    </Dialog>
  );
}