"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/lib/use-query";
import { api } from "@/lib/admin-client";
import { useToast } from "@/components/ui/toast";
export function LivePollSave({title,results,pollId}:{title:string;results:{identity:string;name:string;score:number}[];pollId:number}){
  const classes=useQuery<{classes:{id:string;name:string}[]}>("/api/sinf");
  const [classId,setClassId]=React.useState(""),[topic,setTopic]=React.useState(""),[mapping,setMapping]=React.useState<Record<string,string>>({}),[busy,setBusy]=React.useState(false),[saved,setSaved]=React.useState(false);
  const detail=useQuery<{students:{id:string;alias:string}[]}>(classId?`/api/sinf/${classId}`:null);
  const toast=useToast();
  React.useEffect(()=>{setMapping({});setSaved(false);},[classId,pollId]);
  async function save(){const scores=results.filter(r=>mapping[r.identity]).map(r=>({studentId:mapping[r.identity],score:r.score}));if(!scores.length)return;setBusy(true);try{const r=await api(`/api/sinf/${classId}/live-poll`,"POST",{title:title.slice(0,80),topic:topic.trim().slice(0,80)||title.slice(0,80),scores});if(!r.ok)throw Error(r.error);setSaved(true);toast("success","Natijalar sinfga saqlandi.");}catch(e){toast("error",e instanceof Error?e.message:"Saqlanmadi.");}finally{setBusy(false);}}
  if(!results.length)return null;
  return <details className="rounded-xl border border-border p-3"><summary className="cursor-pointer font-semibold">Sinf analitikaga saqlash</summary><div className="mt-2 space-y-2">
    <select className="w-full rounded-lg border bg-card p-2" aria-label="Sinf tanlash" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Sinfni tanlang</option>{classes.data?.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
    {classId&&<><input className="w-full rounded-lg border bg-card p-2" placeholder="Mavzu" value={topic} onChange={e=>setTopic(e.target.value)}/>{results.map(r=><label key={r.identity} className="flex items-center justify-between gap-2 text-sm">{r.name} ({r.score}/1)<select aria-label={`${r.name} taxallusi`} className="max-w-[55%] rounded border bg-card p-1" value={mapping[r.identity]??""} onChange={e=>setMapping(m=>({...m,[r.identity]:e.target.value}))}><option value="">Tanlanmagan</option>{detail.data?.students.map(s=><option key={s.id} value={s.id}>{s.alias}</option>)}</select></label>)}<Button size="sm" disabled={busy||saved||!Object.values(mapping).some(Boolean)||Object.values(mapping).filter(Boolean).length!==new Set(Object.values(mapping).filter(Boolean)).size} onClick={save}>{saved?"Saqlandi":"Natijani saqlash"}</Button></>}
  </div></details>;
}
