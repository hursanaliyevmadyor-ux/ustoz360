"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
export function SpreadsheetImport({classId,assessmentId,onSaved}:{classId:string;assessmentId?:string;onSaved:()=>void}){
  const ref=React.useRef<HTMLInputElement>(null);
  const [busy,setBusy]=React.useState(false);
  const toast=useToast();
  async function upload(file:File){
    setBusy(true);try{const form=new FormData();form.append("file",file);if(assessmentId)form.append("assessmentId",assessmentId);
      const r=await fetch(`/api/sinf/${classId}/spreadsheet`,{method:"POST",body:form});const d=await r.json();if(!r.ok)throw Error(d.error);toast("success","Jadval saqlandi.");onSaved();
    }catch(e){toast("error",e instanceof Error?e.message:"Yuklash amalga oshmadi.");}finally{setBusy(false);if(ref.current)ref.current.value="";}
  }
  return <div className="space-y-1"><input ref={ref} type="file" accept=".xlsx,.csv" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}}/><Button type="button" variant="outline" size="sm" loading={busy} onClick={()=>ref.current?.click()}>Excel / CSV yuklash</Button><p className="text-xs text-muted-foreground">Ustunlar: Taxallus{assessmentId?", Ball":""}. Ism-familiya va telefon yozmang.</p></div>;
}
