import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/server/auth";
import { paperAssignment } from "@/server/class-assignment";
import PrintButton from "@/app/(app)/seminarlar/sertifikat/[id]/print-button";

export default async function Worksheet({params,searchParams}:{params:Promise<{id:string;aid:string}>;searchParams:Promise<{level?:string}>}){
  const {id,aid}=await params;
  const {level}=await searchParams;
  const levels=[["standard","Mustaqil ish"],["guided","Yordam bilan ishlash"],["extended","Javobni asoslash"]] as const;
  const selected=levels.find(([key])=>key===level)??levels[0];
  const assignment=await paperAssignment((await requireUser()).id,id,aid);
  if(!assignment.questions.length)notFound();
  return <main className="mx-auto max-w-3xl space-y-5 bg-white p-6 text-black">
    <PrintButton/>
    <nav aria-label="Varaq turi" className="flex flex-wrap gap-3 print:hidden">{levels.map(([key,label])=><Link key={key} aria-current={selected[0]===key?"page":undefined} className={selected[0]===key?"font-bold underline":"underline"} href={`?level=${key}`}>{label}</Link>)}</nav>
    <h1 className="text-2xl font-bold">{assignment.title}</h1>
    <p>{selected[1]}</p>
    <p>Ism va familiya _____________________　Sinf __________</p>
    <p>Har bir savolni o‘qing va tanlagan javobingizni doira bilan belgilang.</p>
    {assignment.questions.map((q,i)=><section key={i} className="break-inside-avoid">
      <h2 className="font-semibold">{i+1}. {q.text}</h2>
      {selected[0]==="guided"&&<p>1. Kalit so‘zning tagiga chizing. 2. Mos kelmaydigan variantni o‘chiring. 3. Qolgan variantlarni solishtiring.</p>}
      {q.correct.length>1&&<p>Bir nechta javobni belgilang.</p>}
      <ul>{q.options.map((text,j)=><li key={j}>{String.fromCharCode(65+j)}. {text}</li>)}</ul>
      {selected[0]==="extended"&&<div className="my-3 space-y-5"><p>Javobingizni qoida yoki misol bilan asoslang.</p><hr/><p>Boshqa bir variant nima uchun mos kelmaydi?</p><hr/></div>}
    </section>)}
  </main>;
}
