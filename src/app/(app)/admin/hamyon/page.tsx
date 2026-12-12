"use client";
import * as React from "react";
import { adminModule } from "@/lib/modules";
import { api } from "@/lib/admin-client";
import { useQuery } from "@/lib/use-query";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";

type D = { enabled: boolean; prices: Record<string, number | null>; services: readonly { key: string; label: string }[]; recent: { id: string; email: string | null; type: string; delta: number; service: string | null; note: string | null; createdAt: string }[] };

export default function Page() {
  const toast = useToast(); const q = useQuery<D>("/api/admin/wallet");
  const [draft, setDraft] = React.useState<Record<string, string>>({}); const [busy, setBusy] = React.useState("");
  const [g, setG] = React.useState({ email: "", amount: "", note: "" });
  const put = async (body: object, ok: string) => { setBusy("set"); const r = await api("/api/admin/wallet/settings", "PUT", body); setBusy(""); if (!r.ok) { toast("error", r.error); return false; } toast("success", ok); q.reload(); return true; };
  const grant = async () => { setBusy("grant"); const r = await api("/api/admin/wallet", "POST", { email: g.email, amountUc: Number(g.amount), note: g.note }); setBusy(""); if (!r.ok) { toast("error", r.error); return; } toast("success", "UC berildi."); setG({ email: "", amount: "", note: "" }); q.reload(); };
  const saveOne = async (key: string) => {
    const v = draft[key];
    if (await put({ prices: { [key]: v === "" ? null : Number(v) } }, "Narx saqlandi.")) setDraft((x) => { const n = { ...x }; delete n[key]; return n; });
  };
  return (
    <>
      <PageHeader module={adminModule} title="UstCoin hamyoni" description="Xizmat narxlarini belgilang va foydalanuvchilarga UC bering. Narx qo'yilmagan xizmat avvalgidek BEPUL ishlaydi (UC olinmaydi)." />
      <QueryView q={q}>{(d) => (
        <div className="space-y-4">
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-3"><div><p className="font-bold">Hamyon</p><p className="text-sm text-muted-foreground">{d.enabled ? "Yoqilgan." : "O'chiq: xizmatlar UC bilan ishlamaydi."}</p></div>
              <Switch checked={d.enabled} disabled={busy === "set"} aria-label="Hamyonni yoqish" onCheckedChange={(on) => { if (on && !window.confirm("Hamyon yoqiladi. Narxlar va UC qoidalari tayyormi?")) return; put({ enabled: on }, on ? "Yoqildi." : "O'chirildi."); }} /></div>
            <div className="grid gap-3 sm:grid-cols-2">{d.services.map((s) => (
              <Field key={s.key} label={`${s.label} (UC)`} hint={d.prices[s.key] == null ? "Narx yo'q: bepul (UC olinmaydi)" : "1 UC = 100 so'm"}>
                <div className="flex gap-2"><Input inputMode="numeric" value={draft[s.key] ?? (d.prices[s.key] ?? "")} onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value.replace(/\D/g, "") })} />
                  <Button variant="outline" loading={busy === "set"} disabled={draft[s.key] === undefined} onClick={() => saveOne(s.key)}>Saqlash</Button></div>
              </Field>))}</div>
            <p className="text-xs text-muted-foreground">Bo'sh qoldirib saqlasangiz xizmat yana bepul bo'ladi.</p>
          </Card>
          <Card className="space-y-3 p-4">
            <p className="font-bold">UC berish</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Foydalanuvchi emaili"><Input value={g.email} onChange={(e) => setG({ ...g, email: e.target.value })} /></Field>
              <Field label="UC miqdori"><Input inputMode="numeric" value={g.amount} onChange={(e) => setG({ ...g, amount: e.target.value.replace(/\D/g, "") })} /></Field>
              <Field label="Izoh (sabab)"><Input value={g.note} maxLength={200} onChange={(e) => setG({ ...g, note: e.target.value })} /></Field>
            </div>
            <Button loading={busy === "grant"} disabled={!g.email || !g.amount || g.note.trim().length < 3} onClick={grant}>Berish</Button>
          </Card>
          <Card className="p-4"><p className="mb-2 font-bold">So'nggi yozuvlar</p>
            {d.recent.length === 0 ? <p className="text-sm text-muted-foreground">Hali yozuv yo'q.</p> : <ul className="divide-y divide-border text-sm">{d.recent.map((r) => <li key={r.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 break-words">{r.email} · {r.type}{r.service ? ` · ${r.service}` : ""}{r.note ? ` · ${r.note}` : ""}<span className="block text-xs text-muted-foreground">{r.createdAt.slice(0, 16).replace("T", " ")}</span></span><b className="shrink-0">{r.delta > 0 ? "+" : ""}{r.delta}</b></li>)}</ul>}
          </Card>
        </div>)}</QueryView>
    </>
  );
}