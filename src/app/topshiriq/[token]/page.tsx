"use client";
import * as React from "react";
import { useParams } from "next/navigation";
type Data={title:string;submitted:boolean;questions:{text:string;options:string[];multi:boolean}[]};
export default function Page(){
  const {token}=useParams<{token:string}>();
  const [data,setData]=React.useState<Data|null>(null),[answers,setAnswers]=React.useState<number[][]>([]),[result,setResult]=React.useState<{score:number;total:number}|null>(null),[error,setError]=React.useState(""),[busy,setBusy]=React.useState(false);
  React.useEffect(()=>{fetch(`/api/class-task/${token}`,{cache:"no-store"}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);setData(d);setAnswers(d.questions.map(()=>[]));}).catch(e=>setError(e.message));},[token]);
  async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const r=await fetch(`/api/class-task/${token}`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({answers})});const d=await r.json();if(!r.ok)throw Error(d.error);setResult(d);}catch(e){setError(e instanceof Error?e.message:"Natija yuborilmadi.");}finally{setBusy(false);}}
  return <main className="mx-auto max-w-2xl p-5"><h1 className="mb-4 text-2xl font-bold">{data?.title??"Sinf topshirig‘i"}</h1>
    {error&&<p role="alert" className="mb-3 text-danger">{error}</p>}
    {result?<p role="status">Natijangiz: {result.score}/{result.total}. Saqlandi.</p>:data?.submitted?<p>Topshiriq yakunlangan.</p>:data?<form onSubmit={submit} className="space-y-4">{data.questions.map((q,i)=><fieldset key={i} className="rounded-xl border border-border p-4"><legend className="font-semibold">{i+1}. {q.text}</legend>{q.options.map((o,j)=><label key={j} className="flex gap-2 p-2"><input type={q.multi?"checkbox":"radio"} name={`q-${i}`} checked={answers[i]?.includes(j)??false} onChange={()=>setAnswers(old=>old.map((a,k)=>k===i?(q.multi?(a.includes(j)?a.filter(x=>x!==j):[...a,j]):[j]):a))}/>{o}</label>)}</fieldset>)}<button disabled={busy||answers.some(a=>!a.length)} className="rounded-xl bg-primary px-5 py-3 font-bold text-white disabled:opacity-50">Yakunlash</button></form>:!error&&<p>Yuklanmoqda…</p>}
  </main>;
}
