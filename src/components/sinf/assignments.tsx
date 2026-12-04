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
type Item={id:string;expiresAt:string;assessment:{title:string;maxScore:number};invites:{id:string;alias:string;submitted:boolean}[]};
export function Assignments({classId}:{classId:string}){
  const q=useQuery<{assignments:Item[]}>(`/api/sinf/${classId}/assignments`);
  const [opened,setOpened]=React.useState("");
  const [paper,setPaper]=React.useState("");
  const [topicId,setTopicId]=React.useState(""),[busy,setBusy]=React.useState(false);
  const topics=useQuery<{topics:{id:string;name:string}[]}>("/api/sinf/question-topics");
  const toast=useToast();
  const add=async()=>{setBusy(true);try{const r=await api(`/api/sinf/${classId}/assignments`,"POST",{topicId});if(!r.ok)throw Error(r.error);q.reload();toast("success","Mashq sinfga berildi.");}catch(e){toast("error",e instanceof Error?e.message:"Mashq yaratilmadi.");}finally{setBusy(false);}};
  return <section className="space-y-4"><Button asChild><Link href={`/darsyor/test-generator?classId=${classId}`}>DARSYOR'da test yaratish</Link></Button>
    <Card className="space-y-2 p-3"><h3 className="font-bold">USTOZ AI savollar bankidan mashq</h3><select aria-label="Mavzu tanlash" className="w-full rounded-lg border bg-card p-2" value={topicId} onChange={e=>setTopicId(e.target.value)}><option value="">Mavzuni tanlang</option>{topics.data?.topics.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><Button loading={busy} disabled={!topicId} onClick={add}>Mashq berish</Button></Card>
    <p className="text-sm text-muted-foreground">Har o‘quvchiga o‘z havolasi yoki QR kodi beriladi. Javoblar avtomatik hisoblanadi.</p>
    {q.error&&<p role="alert">{q.error}</p>}
    {q.data?.assignments.map(a=><Card key={a.id} className="p-4"><h3 className="font-bold">{a.assessment.title}</h3><p className="text-sm">{a.invites.filter(i=>i.submitted).length}/{a.invites.length} yakunlagan · {a.assessment.maxScore} ball</p><p className="text-xs text-muted-foreground">Muddati: {new Date(a.expiresAt).toLocaleString("uz-UZ")}</p>
    <Button className="my-2" variant="outline" onClick={()=>setPaper(paper===a.id?"":a.id)}>QR kartochkali test</Button>{paper===a.id&&<><div className="flex flex-wrap gap-2 pb-2"><Button asChild variant="outline"><Link target="_blank" href={`/sinf/ekran/${classId}/${a.id}`}>Monitor rejimi</Link></Button><Button variant="outline" onClick={()=>{void navigator.clipboard.writeText(window.location.origin+`/sinf/ekran/${classId}/${a.id}`).then(()=>toast("success","Monitor havolasi nusxalandi."));}}>Monitor havolasini olish</Button></div><PaperQuiz key={a.id} classId={classId} assignmentId={a.id} onSaved={q.reload}/></>}
    {a.invites.map(i=>{const url=typeof window==="undefined"?"":window.location.origin+`/topshiriq/${i.id}`;return <div key={i.id} className="border-t py-2"><div className="flex flex-wrap items-center gap-2"><span className="mr-auto">{i.alias} · {i.submitted?"Yakunlangan":"Kutilmoqda"}</span><Button size="sm" variant="outline" onClick={()=>{void navigator.clipboard.writeText(url).then(()=>toast("success","Havola nusxalandi.")).catch(()=>toast("error","Havola nusxalanmadi."));}}>Havola</Button><Button size="sm" variant="outline" onClick={()=>setOpened(opened===i.id?"":i.id)}>QR</Button></div>{opened===i.id&&<QrCode value={url} label="O‘quvchi topshiriq QR kodi" className="mx-auto my-3 w-40 bg-white"/>}</div>})}</Card>)}
  </section>;
}
