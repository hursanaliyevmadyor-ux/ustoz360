"use client";
import * as React from "react";
import { Check, Eye, RotateCcw, X, Ban } from "lucide-react";
import { adminModule } from "@/lib/modules";
import { api } from "@/lib/admin-client";
import { useQuery } from "@/lib/use-query";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import { Table, Td, Th } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";

type A = { id: string; shopName: string; about: string; status: string; rejectReason: string | null; consent: boolean; reviewedAt: string | null; updatedAt: string; applicant: string; email: string | null };
type Settings = { enabled: boolean; commissionBps: number; minPriceUzs: number; maxFileMb: number };
const LABEL: Record<string, { t: string; v: "neutral" | "blue" | "amber" | "success" | "danger" }> = {
  SUBMITTED: { t: "Yuborilgan", v: "blue" }, REVIEW: { t: "Tekshiruvda", v: "amber" }, APPROVED: { t: "Tasdiqlangan", v: "success" },
  REJECTED: { t: "Rad etilgan", v: "danger" }, SUSPENDED: { t: "To'xtatilgan", v: "danger" }, DRAFT: { t: "Qoralama", v: "neutral" },
};
const fmtDate = (s: string) => new Date(s).toLocaleDateString("uz-UZ", { year: "numeric", month: "2-digit", day: "2-digit" });

export default function Page() {
  const toast = useToast();
  const [status, setStatus] = React.useState("SUBMITTED");
  const list = useQuery<{ applications: A[] }>(`/api/admin/materials/applications${status ? `?status=${status}` : ""}`);
  const settings = useQuery<Settings>("/api/admin/materials/settings");
  const [reason, setReason] = React.useState<{ a: A; action: "reject" | "suspend" } | null>(null);
  const [busy, setBusy] = React.useState("");

  const act = async (a: A, body: object, ok: string) => {
    setBusy(a.id);
    const r = await api(`/api/admin/materials/applications/${a.id}`, "PATCH", body);
    setBusy("");
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", ok); list.reload();
  };
  const toggle = async (on: boolean) => {
    if (on && !window.confirm("Materiallar bo'limi hamma foydalanuvchiga ochiladi. To'lov va huquqiy qoidalar tayyor ekaniga ishonch hosil qildingizmi?")) return;
    setBusy("enabled");
    const r = await api<Settings>("/api/admin/materials/settings", "PUT", { enabled: on });
    setBusy("");
    if (!r.ok) { toast("error", r.error); return; }
    toast("success", on ? "Materiallar bo'limi yoqildi." : "Materiallar bo'limi o'chirildi."); settings.reload();
  };

  return (
    <>
      <PageHeader module={adminModule} title="Sotuvchilar" description="Material sotmoqchi bo'lganlarning arizalarini ko'rib chiqing" />
      <Card className="mb-4 p-4">
        <QueryView q={settings} skeleton={<p className="text-sm text-muted-foreground">Sozlama yuklanmoqda…</p>}>{(s) => (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-bold">Materiallar bo'limi</p>
              <p className="text-sm text-muted-foreground">{s.enabled ? "Yoqilgan: katalog hamma uchun ochiq." : "O'chiq: katalog bo'sh ko'rinadi, faqat sotuvchi arizalari qabul qilinadi."} Komissiya: {(s.commissionBps / 100).toLocaleString("uz-UZ")}%.</p></div>
            <Switch checked={s.enabled} disabled={busy === "enabled"} onCheckedChange={toggle} aria-label="Materiallar bo'limini yoqish" />
          </div>)}</QueryView>
      </Card>
      <Card>
        <div className="p-4"><Select className="w-56" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Holat">
          <option value="">Hammasi</option>{Object.entries(LABEL).filter(([k]) => k !== "DRAFT").map(([k, v]) => <option key={k} value={k}>{v.t}</option>)}</Select></div>
        <QueryView q={list}>{(d) => d.applications.length === 0 ? <div className="p-4 pt-0"><EmptyState title="Ariza yo'q" text={status === "SUBMITTED" ? "Yangi ariza yo'q." : "Bu holatda ariza yo'q."} /></div> : (
          <Table><thead><tr><Th>Sotuvchi</Th><Th>Ariza egasi</Th><Th>Holat</Th><Th><span className="sr-only">Amallar</span></Th></tr></thead><tbody>
            {d.applications.map((a) => (
              <tr key={a.id}>
                <Td className="max-w-[320px]"><p className="font-semibold">{a.shopName}</p>
                  {a.about && <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{a.about}</p>}
                  {a.rejectReason && <p className="mt-1 text-xs text-danger">Sabab: {a.rejectReason}</p>}</Td>
                <Td><p>{a.applicant}</p>{a.email && <p className="text-xs text-muted-foreground">{a.email}</p>}</Td>
                <Td><Badge variant={LABEL[a.status]?.v}>{LABEL[a.status]?.t ?? a.status}</Badge><p className="mt-1 text-xs text-muted-foreground">{fmtDate(a.updatedAt)}</p></Td>
                <Td className="whitespace-nowrap text-right">
                  {a.status === "SUBMITTED" && <Button size="sm" variant="outline" loading={busy === a.id} onClick={() => act(a, { action: "start" }, "Ariza tekshiruvga olindi.")}><Eye className="h-4 w-4" />Tekshiruvga olish</Button>}{" "}
                  {(a.status === "SUBMITTED" || a.status === "REVIEW") && <>
                    <Button size="sm" variant="success" loading={busy === a.id} onClick={() => act(a, { action: "approve" }, "Sotuvchi tasdiqlandi. Foydalanuvchiga xabar yuborildi.")}><Check className="h-4 w-4" />Tasdiqlash</Button>{" "}
                    <Button size="sm" variant="outline" onClick={() => setReason({ a, action: "reject" })}><X className="h-4 w-4" />Rad etish</Button></>}
                  {a.status === "APPROVED" && <Button size="sm" variant="outline" onClick={() => setReason({ a, action: "suspend" })}><Ban className="h-4 w-4" />To'xtatish</Button>}
                  {a.status === "SUSPENDED" && <Button size="sm" variant="outline" loading={busy === a.id} onClick={() => act(a, { action: "restore" }, "Sotuvchi huquqi tiklandi.")}><RotateCcw className="h-4 w-4" />Tiklash</Button>}
                </Td>
              </tr>))}
          </tbody></Table>)}</QueryView>
      </Card>
      {reason && <ReasonDialog a={reason.a} action={reason.action} onClose={() => setReason(null)} onDone={() => { setReason(null); list.reload(); }} />}
    </>
  );
}

function ReasonDialog({ a, action, onClose, onDone }: { a: A; action: "reject" | "suspend"; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = React.useState(""); const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState("");
  const reject = action === "reject";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await api(`/api/admin/materials/applications/${a.id}`, "PATCH", { action, reason });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast("success", reject ? "Ariza rad etildi. Foydalanuvchiga xabar yuborildi." : "Sotuvchi to'xtatildi. Foydalanuvchiga xabar yuborildi."); onDone();
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent title={reject ? "Arizani rad etish" : "Sotuvchini to'xtatish"} description={a.shopName}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Sabab (foydalanuvchi ko'radi)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={300} autoFocus /></Field>
          {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}
          <div className="flex justify-end gap-3"><Button type="button" variant="outline" onClick={onClose}>Bekor qilish</Button><Button type="submit" variant="danger" loading={busy}>{reject ? "Rad etish" : "To'xtatish"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
