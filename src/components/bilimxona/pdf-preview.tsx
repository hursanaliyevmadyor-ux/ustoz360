"use client";
import * as React from "react";
import { api } from "@/lib/admin-client";

export default function PdfPreview({id}:{id:string}) {
  const canvas=React.useRef<HTMLCanvasElement>(null);
  const [state,setState]=React.useState<"loading"|"ready"|"error">("loading");
  const [pages,setPages]=React.useState(0);
  React.useEffect(()=>{
    let disposed=false;
    let destroy:(()=>Promise<void>)|undefined;
    void (async()=>{
      try{
        const [pdfjs,download]=await Promise.all([import("pdfjs-dist"),api<{url:string}>(`/api/library/${id}/download`)]);
        if(disposed)return;
        if(!download.ok)throw Error(download.error);
        pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/build/pdf.worker.min.mjs",import.meta.url).toString();
        const task=pdfjs.getDocument({url:download.data.url,disableAutoFetch:true,disableStream:true,isEvalSupported:false});
        destroy=()=>task.destroy();
        const pdf=await task.promise;
        const page=await pdf.getPage(1);
        if(disposed||!canvas.current)return;
        const original=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:Math.min(800/original.width,1100/original.height)});
        const element=canvas.current;
        element.width=Math.ceil(viewport.width);element.height=Math.ceil(viewport.height);
        await page.render({canvas:element,viewport}).promise;
        if(!disposed){setPages(pdf.numPages);setState("ready");}
      }catch{if(!disposed)setState("error");}
    })();
    return ()=>{disposed=true;void destroy?.().catch(()=>{});};
  },[id]);
  return <div className="rounded-xl border border-border bg-muted/40 p-3 text-center">
    {state==="loading"&&<p role="status" className="py-6 text-sm text-muted-foreground">Birinchi sahifa yuklanmoqda…</p>}
    {state==="error"&&<p role="status" className="py-4 text-sm text-muted-foreground">Birinchi sahifani ko‘rsatib bo‘lmadi. Faylni ochib ko‘ring.</p>}
    <canvas ref={canvas} aria-label="PDF birinchi sahifasi" className={`mx-auto max-h-[550px] max-w-full bg-white shadow-sm ${state==="ready"?"block":"hidden"}`}/>
    {state==="ready"&&<p className="mt-2 text-xs text-muted-foreground">{pages} sahifa · asl hujjatning birinchi sahifasi</p>}
  </div>;
}
