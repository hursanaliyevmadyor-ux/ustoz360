"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { reportXlsx } from "@/lib/class-report";
export function SpreadsheetImport({classId,assessmentId,onSaved}:{classId:string;assessmentId?:string;onSaved:()=>void}){
  const ref=React.useRef<HTMLInputElement>(null);
  const [busy,setBusy]=React.useState(false);
  const toast=useToast();
  async function upload(file:File){
    setBusy(true);try{const form=new FormData();form.append("file",file);if(assessmentId)form.append("assessmentId",assessmentId);
      const r=await fetch(`/api/sinf/${classId}/spreadsheet`,{method:"POST",body:form});const d=await r.json();if(!r.ok)throw Error(d.error);toast("success","Jadval saqlandi.");onSaved();
    }catch(e){toast("error",e instanceof Error?e.message:"Yuklash amalga oshmadi.");}finally{setBusy(false);if(ref.current)ref.current.value="";}
  }
  function template(){const rows=assessmentId?[["Ism-familiya","Ball"],["Ali Karimov",0]]:[["Ism-familiya"],["Ali Karimov"],["Lola Olimova"]];const url=URL.createObjectURL(new Blob([reportXlsx(rows) as BlobPart],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));const a=document.createElement("a");a.href=url;a.download="sinf-namuna.xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <div className="space-y-1"><input ref={ref} type="file" accept=".xlsx,.csv" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}}/><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" loading={busy} onClick={()=>ref.current?.click()}>{assessmentId?"Ballar faylini yuklash":"O‘quvchilar ro‘yxatini yuklash"}</Button><Button type="button" variant="outline" size="sm" onClick={template}>Excel namuna</Button></div><p className="text-xs text-muted-foreground">XLSX yoki CSV. Ustunlar: Ism-familiya{assessmentId?", Ball":""}. Sinf tanlangan jurnal bo‘yicha belgilanadi.</p></div>;
}
