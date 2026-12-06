"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@/lib/use-query";
import { api } from "@/lib/admin-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { QrCode } from "@/components/dars/qr-code";
import { useToast } from "@/components/ui/toast";
import { PaperQuiz } from "./paper-quiz";
type Item={id:string;originalId:string|null;expiresAt:string;assessment:{title:string;maxScore:number};invites:{id:string;alias:string;submitted:boolean;before:number|null;after:number|null}[]};
export function Assignments({classId}:{classId:string}){
  const q=useQuery<{assignments:Item[]}>(`/api/sinf/${classId}/assignments`);
  const [opened,setOpened]=React.useState("");
  const [paper,setPaper]=React.useState("");
  const [topicId,setTopicId]=React.useState(""),[busy,setBusy]=React.useState(false);
  const topics=useQuery<{topics:{id:string;name:string}[]}>("/api/sinf/question-topics");
  const toast=useToast();
  const classes=useQuery<{classes:{id:string;name:string}[]}>("/api/sinf");
  const [target,setTarget]=React.useState("");
  type PreviewQuestion={id:string;text:string;options:string[];correct:number[]};
  const [preview,setPreview]=React.useState<{topic:string;classId:string;questions:PreviewQuestion[]}|null>(null);
  async function showPreview(){
    setBusy(true);
    try{
      const r=await api<{questions:PreviewQuestion[]}>(`/api/sinf/${classId}/assignments/preview?topic=${encodeURIComponent(topicId)}`,"GET");
      if(r.ok)setPreview({topic:topicId,classId,questions:r.data.questions});
      else toast("error",r.error);
    }finally{setBusy(false);}
  }
  async function issue(destination:string,source:{copyId:string;retest?:boolean}|{topicId:string;exitTicket:true;questionIds:string[]}){
    setBusy(true);
    try{
      const r=await api<{questionCount:number}>(`/api/sinf/${destination}/assignments`,"POST",source);
      if(!r.ok){toast("error",r.error);return;}
      toast("success",r.data.questionCount+" savollik topshiriq sinfga berildi.");
      setPreview(null);
      q.reload();
    }finally{setBusy(false);}
  }
  const add=async()=>{setBusy(true);try{const r=await api(`/api/sinf/${classId}/assignments`,"POST",{topicId});if(!r.ok)throw Error(r.error);q.reload();toast("success","Mashq sinfga berildi.");}catch(e){toast("error",e instanceof Error?e.message:"Mashq yaratilmadi.");}finally{setBusy(false);}};
  return <section className="space-y-4"><Button asChild><Link href={`/darsyor/test-generator?classId=${classId}`}>DARSYOR'da test yaratish</Link></Button>
    <Card className="space-y-2 p-3"><h3 className="font-bold">USTOZ AI savollar bankidan mashq</h3><select aria-label="Mavzu tanlash" className="w-full rounded-lg border bg-card p-2" value={topicId} onChange={e=>setTopicId(e.target.value)}><option value="">Mavzuni tanlang</option>{topics.data?.topics.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><Button loading={busy} disabled={!topicId} onClick={add}>Mashq berish</Button></Card>
    <Button variant="outline" disabled={!topicId||busy} onClick={showPreview}>Dars yakuni uchun 3 savolni ko‘rish</Button>
    {preview&&preview.topic===topicId&&preview.classId===classId&&<Card className="space-y-3 p-4"><h3 className="font-bold">Dars yakuni savollari</h3>
      {preview.questions.map((q,i)=><div key={q.id}><strong>{i+1}. {q.text}</strong><ul>{q.options.map((o,j)=><li key={j}>{String.fromCharCode(65+j)}. {o}{q.correct.includes(j)?" ✓":""}</li>)}</ul></div>)}
      <Button disabled={busy} onClick={()=>issue(classId,{topicId,exitTicket:true,questionIds:preview.questions.map(q=>q.id)})}>Shu savollarni sinfga berish</Button></Card>}
    <label className="block">Parallel sinf
      <select className="ml-2 rounded border p-2" value={target} onChange={e=>setTarget(e.target.value)}>
        <option value="">Sinfni tanlang</option>
        {classes.data?.classes.filter(c=>c.id!==classId).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
    <p className="text-sm text-muted-foreground">Har o‘quvchiga o‘z havolasi yoki QR kodi beriladi. Javoblar avtomatik hisoblanadi.</p>
    {q.error&&<p role="alert">{q.error}</p>}
    {q.data?.assignments.map(a=><Card key={a.id} className="p-4"><h3 className="font-bold">{a.assessment.title}</h3><p className="text-sm">{a.invites.filter(i=>i.submitted).length}/{a.invites.length} yakunlagan · {a.assessment.maxScore} ball</p><p className="text-xs text-muted-foreground">Muddati: {new Date(a.expiresAt).toLocaleString("uz-UZ")}</p>
    {target&&target!==classId&&<Button variant="outline" disabled={busy} onClick={()=>issue(target,{copyId:a.id})}>Tanlangan parallel sinfga berish</Button>}
    {a.originalId?<p className="text-sm">Qayta sinov · Asl topshiriq: {q.data?.assignments.find(item=>item.id===a.originalId)?.assessment.title}</p>:<Button variant="outline" disabled={busy} onClick={()=>issue(classId,{copyId:a.id,retest:true})}>Shu sinfda qayta sinov o‘tkazish</Button>}
    <Button asChild variant="outline"><Link href={`/sinf/varaq/${classId}/${a.id}`} target="_blank">Dars qoldirganlar uchun topshiriq varag‘i</Link></Button>
    {a.originalId&&<details><summary>Avvalgi va hozirgi ballarni solishtirish</summary><table className="w-full text-left"><thead><tr><th>O‘quvchi</th><th>Avval</th><th>Qayta sinov</th></tr></thead><tbody>{a.invites.map(i=><tr key={i.id}><td>{i.alias}</td><td>{i.before??"Natija yo‘q"}</td><td>{i.after??"Kutilmoqda"}</td></tr>)}</tbody></table></details>}
    <Button className="my-2" variant="outline" onClick={()=>setPaper(paper===a.id?"":a.id)}>QR kartochkali test</Button>{paper===a.id&&<><div className="flex flex-wrap gap-2 pb-2"><Button asChild variant="outline"><Link target="_blank" href={`/sinf/ekran/${classId}/${a.id}`}>Monitor rejimi</Link></Button><Button variant="outline" onClick={()=>{void navigator.clipboard.writeText(window.location.origin+`/sinf/ekran/${classId}/${a.id}`).then(()=>toast("success","Monitor havolasi nusxalandi."));}}>Monitor havolasini olish</Button></div><PaperQuiz key={a.id} classId={classId} assignmentId={a.id} onSaved={q.reload}/></>}
    {a.invites.map(i=>{const url=typeof window==="undefined"?"":window.location.origin+`/topshiriq/${i.id}`;return <div key={i.id} className="border-t py-2"><div className="flex flex-wrap items-center gap-2"><span className="mr-auto">{i.alias} · {i.submitted?"Yakunlangan":"Kutilmoqda"}</span><Button size="sm" variant="outline" onClick={()=>{void navigator.clipboard.writeText(url).then(()=>toast("success","Havola nusxalandi.")).catch(()=>toast("error","Havola nusxalanmadi."));}}>Havola</Button><Button size="sm" variant="outline" onClick={()=>setOpened(opened===i.id?"":i.id)}>QR</Button></div>{opened===i.id&&<QrCode value={url} label="O‘quvchi topshiriq QR kodi" className="mx-auto my-3 w-40 bg-white"/>}</div>})}</Card>)}
  </section>;
}
