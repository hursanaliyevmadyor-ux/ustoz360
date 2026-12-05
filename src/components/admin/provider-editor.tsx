"use client";
import { useState } from "react";
import { providerUrls, slotPrefix } from "@/lib/provider-slots";
import { api } from "@/lib/admin-client";
import { useQuery } from "@/lib/use-query";
import { Button } from "@/components/ui/button";

type Slot = {slot:number;model:string;host:string};
export function ProviderEditor({checks}:{checks:{env?:string;ok:boolean}[]}) {
  const query = useQuery<{slots:Slot[]}>("/api/admin/ai/providers");
  const [slot, select] = useState(1);
  const [base, setBase] = useState<string>(providerUrls[0]);
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  function change(n:number) {
    select(n); setKey(""); setMessage("");
    const current = query.data?.slots.find(s=>s.slot===n);
    setModel(current?.model ?? "");
    setBase(providerUrls.find(url=>new URL(url).hostname===current?.host) ?? providerUrls[0]);
  }
  async function save(enabled:boolean) {
    if (!enabled && !window.confirm(slotPrefix(slot)+" ulanishi keyingi deployda o‘chirilsinmi?")) return;
    setBusy(true);
    const result = await api("/api/admin/ai/providers","PUT",enabled?{slot,enabled,base,model,key}:{slot,enabled});
    setBusy(false);
    if(result.ok) setKey("");
    setMessage(result.ok ? slotPrefix(slot)+" production sozlamasi saqlandi. Kuchga kirishi uchun Vercel’da qayta deploy qiling." : result.error);
  }
  const field="block w-full rounded-lg border bg-card p-2";
  return <section className="space-y-3 rounded-xl border bg-card p-5 lg:col-span-2">
    <h2 className="font-bold">Production AI ulanishlari</h2>
    {query.error && <p role="alert">{query.error}</p>}
    <label className="block">Amaldagi ulanish<select className={field} value={slot} disabled={busy} onChange={e=>change(Number(e.target.value))}>
      {query.data?.slots.map(s=>{
        const checked=checks.find(c=>c.env===slotPrefix(s.slot));
        return <option key={s.slot} value={s.slot}>{slotPrefix(s.slot)} · {s.host ? s.host+" / "+s.model : "Bo‘sh"}{checked ? checked.ok ? " · Ishladi" : " · Xato" : ""}</option>;
      })}
    </select></label>
    <form className="grid gap-3" onSubmit={e=>{e.preventDefault();void save(true);}}>
      <label>Xizmat<select className={field} value={base} onChange={e=>{setBase(e.target.value);setKey("");}}>{providerUrls.map(url=><option key={url}>{url}</option>)}</select></label>
      <label>Yangi model nomi<input className={field} required maxLength={200} value={model} onChange={e=>setModel(e.target.value)}/></label>
      <label>Shu xizmatning API kaliti<input className={field} required type="password" autoComplete="new-password" maxLength={2048} value={key} onChange={e=>setKey(e.target.value)}/></label>
      <div className="flex flex-wrap gap-2"><Button disabled={busy||!query.data}>Production uchun saqlash</Button>
      <Button type="button" variant="outline" disabled={busy||!query.data} onClick={()=>void save(false)}>Ulanishni o‘chirish</Button></div>
    </form>
    {message&&<p role="status">{message}</p>}
  </section>;
}
