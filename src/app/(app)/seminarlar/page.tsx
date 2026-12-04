"use client";
import * as React from "react";
import { CalendarDays, Clock, ExternalLink, MapPin, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import { useShell } from "@/components/layout/shell-context";

type S = { id: string; title: string; description: string | null; speaker: string | null; startsAt: string; durationMin: number | null; place: string | null; link: string | null; capacity: number | null; ended: boolean; registered: boolean; seatsTaken: number; certificateId: string | null; recordingUrl: string | null; presentationUrl: string | null; mine: boolean; active:boolean };

export default function Page() {
  const [rows, setRows] = React.useState<S[] | null>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [mine, setMine] = React.useState(false);
  const { me } = useShell();
  const load = React.useCallback(() => {
    fetch("/api/seminars").then(async (r) => { const d = await r.json().catch(() => ({})); if (r.ok) setRows(d.seminars); else setErr(d.error ?? "Seminarlarni yuklab bo'lmadi."); }).catch(() => setErr("Server bilan aloqa yo'q."));
  }, []);
  React.useEffect(load, [load]);
  const host = async (s:S) => {
    setBusy(s.id);setErr("");
    try {
      const r=await fetch(`/api/seminars/${s.id}/host`,{method:"POST"});
      const d=await r.json();if(!r.ok)throw new Error(d.error);
      window.location.assign(d.hostUrl);
    } catch(e) {setErr(e instanceof Error?e.message:"Xona ochilmadi.");} finally {setBusy(null);}
  };
  const cancel = async(s:S) => {
    if(!window.confirm("Rejalashtirilgan seminar bekor qilinsinmi?"))return;
    setBusy(s.id);setErr("");
    try{const r=await fetch(`/api/seminars/${s.id}/cancel`,{method:"POST"});const d=await r.json();if(!r.ok)throw new Error(d.error);load();}
    catch(e){setErr(e instanceof Error?e.message:"Seminar bekor qilinmadi.");}finally{setBusy(null);}
  };
  const register = async (s: S) => {
    setBusy(s.id); setErr("");
    try {
      const r = await fetch(`/api/seminars/${s.id}/registration`, { method: s.registered ? "DELETE" : "POST" });
      if (!r.ok) { const d = await r.json(); setErr(d.error ?? "So‘rov bajarilmadi."); }
      load();
    } catch { setErr("Server bilan aloqa yo'q."); } finally { setBusy(null); }
  };
  return (
    <>
      <PageHeader title="Seminarlar" description="Jonli seminarlar, ro‘yxatdan o‘tish, yozuvlar va sertifikatlar" actions={me && <Button onClick={()=>setCreating(true)}>Seminar ochish</Button>} />
      {creating && <CreateSeminar onClose={()=>setCreating(false)} onSaved={()=>{setCreating(false);load();setMine(true);}} />}
      {rows && rows.length>0 && <div className="mb-4 flex flex-wrap gap-2"><Button variant={!mine?"primary":"outline"} onClick={()=>setMine(false)}>Barcha seminarlar</Button><Button variant={mine?"primary":"outline"} onClick={()=>setMine(true)}>Seminarlarim</Button></div>}
      {mine&&rows&&!rows.some(s=>s.mine)&&<EmptyState title="Seminarlaringiz yo‘q" text="Seminar ochish tugmasi bilan birinchi seminaringizni yarating." />}
      {err && <p role="alert" className="mb-4 rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}
      {rows === null && !err ? <p className="text-sm text-muted-foreground">Yuklanmoqda...</p>
        : rows && rows.length === 0 ? <EmptyState title="Hozircha seminarlar yo'q" text="Yangi seminarlar e'lon qilinganda shu yerda ko'rinadi." />
        : (
          <div className="grid gap-4 md:grid-cols-2">
            {rows?.filter(s=>mine?s.mine:s.active).map((s) => {
              const d = new Date(s.startsAt);
              return (
                <Card key={s.id} className="flex gap-4 p-5">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-primary/10 text-center text-primary" aria-hidden>
                    <span><b className="block text-2xl leading-none">{d.getDate()}</b><span className="text-xs font-semibold uppercase">{d.toLocaleString("uz-UZ", { month: "short" })}</span></span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-extrabold leading-snug">{s.title}</p>
                    {s.speaker && <p className="text-sm text-muted-foreground">{s.speaker}</p>}
                    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" aria-hidden />{d.toLocaleString("uz-UZ", { hour: "2-digit", minute: "2-digit" })}</span>
                      {s.durationMin && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden />{s.durationMin} daqiqa</span>}
                      {s.place && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{s.place}</span>}
                    <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden />{s.seatsTaken}{s.capacity ? `/${s.capacity}` : ""} qatnashuvchi</span>
                    </p>
                    {s.description && <p className="mt-2 whitespace-pre-wrap text-sm">{s.description}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {s.mine&&s.active&&!s.ended&&<Button size="sm" loading={busy===s.id} disabled={busy!==null} onClick={()=>host(s)}>Seminarni boshlash</Button>}
                      {s.mine&&s.active&&new Date(s.startsAt).getTime()>Date.now()&&<Button variant="outline" size="sm" disabled={busy!==null} onClick={()=>cancel(s)}>Bekor qilish</Button>}
                      {s.active && !s.mine && !s.ended && new Date(s.startsAt).getTime() > Date.now() && <Button size="sm" variant={s.registered ? "outline" : "primary"} loading={busy === s.id} disabled={busy !== null || (!s.registered && s.capacity !== null && s.seatsTaken >= s.capacity)} onClick={() => register(s)}>{s.registered ? "Ro‘yxatdan chiqish" : s.capacity !== null && s.seatsTaken >= s.capacity ? "Joy qolmagan" : "Ro‘yxatdan o‘tish"}</Button>}
                      {!s.ended && s.link && <Button asChild size="sm"><a href={s.link} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Qatnashish</a></Button>}
                      {s.recordingUrl && <Button asChild size="sm" variant="outline"><a href={s.recordingUrl} target="_blank" rel="noopener noreferrer">Seminar yozuvi</a></Button>}
                      {s.presentationUrl && <Button asChild size="sm" variant="outline"><a href={s.presentationUrl} target="_blank" rel="noopener noreferrer">Taqdimot</a></Button>}
                      {s.certificateId && <Button asChild size="sm" variant="outline"><a href={`/seminarlar/sertifikat/${s.certificateId}`}>Sertifikat</a></Button>}
                    </div>
                    {s.ended && <p className="mt-2 text-xs text-muted-foreground">Seminar yakunlangan</p>}
                    {!s.active&&<p className="mt-2 text-xs text-muted-foreground">Seminar yashirilgan</p>}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
    </>
  );
}

function CreateSeminar({onClose,onSaved}:{onClose:()=>void;onSaved:()=>void}) {
  const [title,setTitle]=React.useState("");
  const [later,setLater]=React.useState(false);
  const [date,setDate]=React.useState("");
  const [minutes,setMinutes]=React.useState(60);
  const [busy,setBusy]=React.useState(false);
  const [err,setErr]=React.useState("");
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();setBusy(true);setErr("");
    try {
      const r=await fetch("/api/seminars/create",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title,durationMin:minutes,...(later?{startsAt:new Date(date).toISOString()}:{})})});
      const d=await r.json();if(!r.ok)throw new Error(d.error);
      if(later)onSaved();else window.location.assign(d.hostUrl);
    }catch(e){setErr(e instanceof Error?e.message:"Seminar yaratilmadi.");}finally{setBusy(false);}
  };
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent title="Seminar ochish" description="Mavzuni yozing va jonli seminarni boshlang.">
    <form onSubmit={submit} className="space-y-4">
      <Field label="Seminar mavzusi"><Input value={title} onChange={e=>setTitle(e.target.value)} required minLength={3} maxLength={160} autoFocus placeholder="Masalan: Boshlang‘ich ta’lim metodikasi" /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={later} onChange={e=>setLater(e.target.checked)}/>Keyinroq o‘tkazaman</label>
      {later&&<Field label="Sana va vaqt"><Input type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/></Field>}
      <Field label="Davomiyligi (daqiqa)"><Input type="number" min={15} max={180} value={minutes} onChange={e=>setMinutes(Number(e.target.value))} required/></Field>
      {err&&<p role="alert" className="text-danger">{err}</p>}
      <Button type="submit" className="w-full" loading={busy}>{later?"Seminarni rejalash":"Hoziroq boshlash"}</Button>
    </form>
  </DialogContent></Dialog>;
}
