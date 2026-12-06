"use client";
import * as React from "react";
import qrcode from "qrcode-generator";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/lib/use-query";
import { api } from "@/lib/admin-client";
import { cardPayload,LETTERS } from "@/lib/qr-card";
import { reportXlsx } from "@/lib/class-report";
import { questionTally } from "@/lib/paper-count";

type Data={title:string;expiresAt:string;paperQuestion:number;compatible:boolean;questions:{text:string;options:string[];correct:number[]}[];students:{code:string;alias:string;submitted:boolean;answers:number[][]|null}[]};
type Draft=Record<string,number[]>;
const label=(n:number)=>n>=0&&n<8?String.fromCharCode(65+n):"—";
function download(rows:(string|number)[][]){const url=URL.createObjectURL(new Blob([reportXlsx(rows) as BlobPart],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));const a=document.createElement("a");a.href=url;a.download="sinf-javoblari.xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function printCards(data:Data){
  const w=window.open("","_blank");if(!w)return;
  const d=w.document;d.title="QR kartochkalar";const style=d.createElement("style");style.textContent="body{font:16px Arial;color:#000;background:#fff}main{display:grid;grid-template-columns:repeat(2,1fr);gap:8mm}article{border:1px dashed #aaa;padding:5mm;text-align:center;break-inside:avoid}section{display:grid;grid-template-columns:18mm 1fr 18mm;align-items:center;justify-items:center;font-size:28px;font-weight:bold}svg{width:100%;height:auto;max-width:75mm}h2,p{margin:4px}@media print{body{margin:0}}";d.head.append(style);const main=d.createElement("main");
  for(const s of data.students){const card=d.createElement("article"),title=d.createElement("h2");title.textContent=s.alias;card.append(title);const grid=d.createElement("section");for(const v of ["","A","","D","QR","B","","C",""]){const cell=d.createElement("div");if(v==="QR"){const qr=qrcode(0,"M");qr.addData(cardPayload(s.code));qr.make();cell.innerHTML=qr.createSvgTag({cellSize:5,margin:4,scalable:true});}else cell.textContent=v;grid.append(cell);}card.append(grid);const foot=d.createElement("p");foot.textContent="Tanlangan javobni tepaga aylantiring";card.append(foot);main.append(card);}d.body.append(main);w.focus();w.print();
}
export function PaperQuiz({classId,assignmentId,onSaved}:{classId:string;assignmentId:string;onSaved:()=>void}){
  const path=`/api/sinf/${classId}/assignments/${assignmentId}/paper`,q=useQuery<Data>(path);
  const key=`u360-paper-${assignmentId}`;
  const [notes,setNotes]=React.useState<Record<string,string>>(()=>{try{return JSON.parse(sessionStorage.getItem(key+"-notes")??"{}")??{};}catch{return {};}});
  const [draft,setDraft]=React.useState<Draft>(()=>{try{const value=JSON.parse(sessionStorage.getItem(key)??"{}");return value&&typeof value==="object"&&!Array.isArray(value)?value:{};}catch{return {};}});
  const [index,setIndex]=React.useState(0),[message,setMessage]=React.useState(""),[busy,setBusy]=React.useState(false),[camera,setCamera]=React.useState(false);
  const video=React.useRef<HTMLVideoElement>(null),stream=React.useRef<MediaStream|null>(null),projector=React.useRef<Window|null>(null),alive=React.useRef(true);
  React.useEffect(()=>{alive.current=true;return()=>{alive.current=false;stream.current?.getTracks().forEach(t=>t.stop());projector.current?.close();};},[]);
  React.useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(draft));}catch{setMessage("Qurilmada vaqtincha saqlash ishlamadi. Sahifani yopmang.");}},[draft,key]);
  const data=q.data,question=data?.questions[index];
  const displayApi=`/api/sinf/${classId}/assignments/${assignmentId}/display`;
  const [initialized,setInitialized]=React.useState(false);
  React.useEffect(()=>{if(data&&!initialized){setIndex(data.paperQuestion);setInitialized(true);}},[data,initialized]);
  React.useEffect(()=>{if(!initialized)return;let active=true;const sync=()=>{void api(displayApi,"POST",{index}).then(r=>{if(active&&!r.ok)setMessage("Katta ekran sinxronlanmadi; internetni tekshiring.");});};sync();window.addEventListener("online",sync);return()=>{active=false;window.removeEventListener("online",sync);};},[index,initialized,displayApi]);
  function renderProjector(w:Window){if(!question)return;const d=w.document;d.title="Jonli test";d.body.replaceChildren();d.body.style.cssText="font:clamp(22px,4vw,60px) Arial;padding:5vw;background:#fff;color:#172b45";const h=d.createElement("h1");h.textContent=`${index+1}. ${question.text}`;d.body.append(h);question.options.forEach((o,i)=>{const p=d.createElement("p");p.textContent=`${LETTERS[i]}. ${o}`;d.body.append(p);});}
  React.useEffect(()=>{if(projector.current&&!projector.current.closed)renderProjector(projector.current);},[index,data]);
  function mark(code:string,n:number){if(!data)return;setDraft(old=>{const a=Array.from({length:data.questions.length},(_,i)=>old[code]?.[i]??-1);a[index]=n;return {...old,[code]:a};});}
  async function start(){try{if(!navigator.mediaDevices?.getUserMedia)throw Error("Kamera mavjud emas. Javobni qo‘lda belgilang.");const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},audio:false});if(!alive.current){s.getTracks().forEach(t=>t.stop());return;}stream.current?.getTracks().forEach(t=>t.stop());stream.current=s;setCamera(true);if(video.current){video.current.srcObject=s;await video.current.play();}}catch(e){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setCamera(false);setMessage(e instanceof Error?e.message:"Kamerani ochib bo‘lmadi.");}}
  function stop(){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setCamera(false);}
  async function scan(){if(!data||!video.current?.videoWidth)return;setBusy(true);try{const {readQrFrame}=await import("@/lib/qr-frame");const v=video.current,c=document.createElement("canvas");const scale=Math.min(1,1800/v.videoWidth);c.width=Math.round(v.videoWidth*scale);c.height=Math.round(v.videoHeight*scale);const ctx=c.getContext("2d",{willReadFrequently:true})!;ctx.drawImage(v,0,0,c.width,c.height);const image=ctx.getImageData(0,0,c.width,c.height);const found=Object.fromEntries(Object.entries(readQrFrame(image.data,c.width,c.height)).filter(([code])=>data.students.some(s=>s.code===code&&!s.submitted)));
    setDraft(old=>{const out={...old};for(const [code,n] of Object.entries(found)){const a=Array.from({length:data.questions.length},(_,i)=>old[code]?.[i]??-1);a[index]=n;out[code]=a;}return out;});setMessage(`${Object.keys(found).length} ta kartochka o‘qildi. Jadvalni tekshiring; qolganlarini qayta skanerlang.`);
  }catch{setMessage("Skanerlash amalga oshmadi. Qayta urinib ko‘ring.");}finally{setBusy(false);}}
  async function save(){
    if(!data)return;
    const students=data.students.filter(s=>!s.submitted&&draft[s.code]?.some(n=>n>=0));
    if(!students.length){setMessage("Avval kamida bitta javobni qayd eting.");return;}
    const gaps=students.flatMap(s=>{
      const numbers=data.questions.flatMap((_,i)=>draft[s.code]?.[i]>=0?[]:[i+1]);
      return numbers.length ? [s.alias+" — savol "+numbers.join(", ")] : [];
    });
    const warning=gaps.length ? ["Qayd etilmagan javoblar",...gaps,"Bu savollarga 0 ball beriladi. Qayta skanerlash uchun bekor qiling."].join("\n") : "";
    if(!window.confirm(warning+"\n"+students.length+" o‘quvchining bahosi saqlansinmi?"))return;
    setBusy(true);
    const r=await api(path,"POST",{rows:students.map(s=>({code:s.code,answers:draft[s.code]}))});
    setBusy(false);
    if(!r.ok){setMessage(r.error);q.reload();return;}
    setMessage("Javoblar saqlandi va avtomatik baholandi.");setDraft({});q.reload();onSaved();
  }
  function exportAnswers(only?:string){if(!data)return;const format=(a:number[]|undefined)=>a?.slice().sort((a,b)=>a-b).map(label).join(", ")||"—";const keys=data.questions.map(q=>format(q.correct));const rows:(string|number)[][]=[["Taxallus",...keys.map((_,i)=>`Savol ${i+1}`),"Ball"],["To‘g‘ri javob",...keys,keys.length]];for(const s of data.students.filter(s=>!only||s.code===only)){const answers=s.submitted?s.answers: draft[s.code]?.map(n=>n<0?[]:[n]);const letters=data.questions.map((_,i)=>format(answers?.[i]));rows.push([s.alias,...letters,answers?letters.filter((v,i)=>v===keys[i]).length:"—"]);}download(rows);}
  if(!data)return <p role="status">{q.error??"Yuklanmoqda…"}</p>;
  const tally=questionTally(data.students,draft,index);
  return <section className="space-y-3 rounded-xl border p-3">
    <h3 className="font-bold">QR kartochkali jonli test</h3>
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>exportAnswers()}>Barcha javoblar — Excel</Button><Button variant="outline" onClick={q.reload}>Natijalarni yangilash</Button></div>
    {!data.compatible?<p>Bu testda QR kartochka uchun har savolda aynan 4 variant va bitta to‘g‘ri javob bo‘lishi kerak.</p>:<>
      <div className="flex flex-wrap gap-2"><Button onClick={()=>printCards(data)} variant="outline">Kartochkalarni chop etish / PDF</Button><Button variant="outline" onClick={()=>{const w=window.open("","u360-projector");if(w){projector.current=w;renderProjector(w);}else setMessage("Yangi oyna ochishga ruxsat bering.");}}>Katta ekranga chiqarish</Button></div>
      <div className="rounded-lg bg-muted p-3"><p className="text-xs">Savol {index+1}/{data.questions.length}</p><h4 className="font-bold">{question?.text}</h4>{question?.options.map((o,i)=><p key={i}>{label(i)}. {o}</p>)}<div className="mt-2 flex gap-2"><Button disabled={!index||busy} onClick={()=>setIndex(i=>i-1)} variant="outline">Oldingi</Button><Button disabled={index+1>=data.questions.length||busy} onClick={()=>setIndex(i=>i+1)}>Keyingi</Button></div></div>
      <video ref={video} muted playsInline className={camera?"w-full rounded-lg bg-black":"hidden"}/>
      <div className="flex flex-wrap gap-2">{camera?<><Button loading={busy} onClick={scan}>Bir kadrni skanerlash</Button><Button variant="outline" onClick={stop}>Kamerani yopish</Button></>:<Button onClick={start}>Telefon kamerasini ochish</Button>}</div>
      <p className="text-sm">Kartochkalarni to‘liq ko‘rinadigan qilib tuting. Kamera tasviri serverga yuborilmaydi. O‘qilmagan kartochkalarni yana skanerlang.</p>
      <p className="font-semibold">Bu savolga {data.students.length} o‘quvchidan {tally.answered} tasi javob berdi.</p>
      <ul>{tally.counts.map((n,i)=><li key={i}>{LETTERS[i]} · {n} ta{question?.correct.includes(i)?" · to‘g‘ri javob":""}
        {n>0&&!question?.correct.includes(i)&&<label className="block text-sm">Bu variantni tanlashga nima sabab bo‘lishi mumkin?
          <input className="block w-full rounded border p-2" maxLength={300} placeholder="Ustozning shu oynadagi izohi" value={notes[index+"-"+i]??""} onChange={e=>{
            const next={...notes,[index+"-"+i]:e.target.value};setNotes(next);
            try{sessionStorage.setItem(key+"-notes",JSON.stringify(next));}catch{setMessage("Izohni qurilmada saqlab bo‘lmadi.");}
          }}/></label>}</li>)}</ul>
      {tally.missing.length>0&&<details><summary>Javobi qayd etilmagan ({tally.missing.length})</summary><p>{tally.missing.join(", ")}</p></details>}
      {tally.unknown.length>0&&<p>Javob tafsiloti saqlanmagan eski natijalar · {tally.unknown.length}</p>}
    </>}
    <div className="max-h-80 overflow-auto">{data.students.map(s=><div key={s.code} className="flex flex-wrap items-center gap-1 border-b py-2"><span className="mr-auto">{s.alias}</span>{s.submitted?<span>Yakunlangan</span>:data.compatible&&LETTERS.map((letter,i)=><Button key={letter} size="sm" disabled={busy} variant={draft[s.code]?.[index]===i?"primary":"outline"} onClick={()=>mark(s.code,i)}>{letter}</Button>)}<Button size="sm" variant="ghost" onClick={()=>exportAnswers(s.code)}>Excel</Button></div>)}</div>
    {data.compatible&&<Button loading={busy} onClick={save} disabled={new Date(data.expiresAt)<=new Date()}>Yakunlash va baholash</Button>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
