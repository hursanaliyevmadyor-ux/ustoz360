"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { reportRows,reportXlsx,reportDocx,type ReportSource } from "@/lib/class-report";
import { Dialog,DialogContent } from "@/components/ui/dialog";
export function ReportPanel({d}:{d:ReportSource}){
  const [days,setDays]=React.useState(30),[open,setOpen]=React.useState(false);
  const rows=reportRows(d,days);
  function download(type:"xlsx"|"docx"){
    const bytes=type==="xlsx"?reportXlsx(rows):reportDocx(rows);
    const blob=new Blob([bytes as BlobPart],{type:type==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=`sinf-hisoboti.${type}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function printReport(){
    const win=window.open("","_blank");if(!win)return;
    const doc=win.document;doc.title="Sinf hisoboti";const main=doc.createElement("main");
    for(const row of rows){const p=doc.createElement("p");p.textContent=row.join(" | ");main.append(p);}
    doc.body.append(main);win.focus();win.print();
  }
  return <><Button variant="outline" onClick={()=>setOpen(true)}>Hisobot olish</Button>{open&&<Dialog open onOpenChange={setOpen}><DialogContent title="Sinf hisoboti" description="Davrni tanlang va hisobotni saqlang."><select aria-label="Hisobot davri" className="rounded-lg border bg-card p-2" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>Haftalik</option><option value={30}>Oylik</option><option value={90}>So‘nggi 90 kun</option></select><div className="flex flex-wrap gap-2"><Button onClick={()=>download("xlsx")}>Excel</Button><Button onClick={()=>download("docx")} variant="outline">Word</Button><Button onClick={printReport} variant="outline">PDF / chop etish</Button></div><div className="max-h-64 overflow-auto text-sm">{rows.map((r,i)=><p key={i} className="border-b py-1">{r.join(" · ")}</p>)}</div></DialogContent></Dialog>}</>;
}
