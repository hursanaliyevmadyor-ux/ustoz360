"use client";
import * as React from "react";
import Link from "next/link";
import { FileText, BookOpen, MessageSquare, Search, Star, Trash2, Download } from "lucide-react";
import { modules } from "@/lib/modules";
import { api } from "@/lib/admin-client";
import { cn } from "@/lib/utils";
import { useQuery } from "@/lib/use-query";
import { mb, type LibDoc, type LibList } from "@/components/bilimxona/types";
import { BookCover } from "@/components/bilimxona/book-cover";
import PdfPreview from "@/components/bilimxona/pdf-preview";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

const SCOPES = [["", "Hammasi"], ["mine", "Yuklaganlarim"], ["favorites", "Sevimlilar"]] as const;

export default function Page() {
  const toast = useToast();
  const [q, setQ] = React.useState(""); const [term, setTerm] = React.useState(""); const [subject, setSubject] = React.useState(""); const [scope, setScope] = React.useState(""); const [page, setPage] = React.useState(1);
  React.useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [q]);
  React.useEffect(()=>{const topic=new URLSearchParams(window.location.search).get("q");if(topic)setQ(topic);},[]);
  const list = useQuery<LibList>(`/api/library?${new URLSearchParams({ ...(term && { q: term }), ...(subject && { subject }), ...(scope && { scope }), page: String(page) })}`);
  const [busy, setBusy] = React.useState("");
  const [selected, setSelected] = React.useState<LibDoc|null>(null);

  const open = async (d: LibDoc) => {
    setBusy(d.id); const r = await api<{ url: string }>(`/api/library/${d.id}/download`); setBusy("");
    if (!r.ok) { toast("error", r.error); return; }
    window.open(r.data.url, "_blank", "noopener,noreferrer");
  };
  const fav = async (d: LibDoc) => { const r = await api(`/api/library/${d.id}/favorite`, "POST"); if (!r.ok) toast("error", r.error); else list.reload(); };
  const publish = async (d: LibDoc) => {
    if (!window.confirm("Hujjat administrator tekshiruvidan so'ng hamma uchun ko'rinadi. So'rov yuboraylikmi?")) return;
    const r = await api(`/api/library/${d.id}/publish`, "POST"); if (!r.ok) toast("error", r.error); else { toast("success", "So'rov yuborildi."); list.reload(); }
  };
  const remove = async (d: LibDoc) => {
    if (!window.confirm(`«${d.title}» o'chirilsinmi? Fayl ham o'chadi.`)) return;
    const r = await api(`/api/library/${d.id}`, "DELETE"); if (!r.ok) toast("error", r.error); else { toast("success", "O'chirildi."); list.reload(); }
  };

  return (
    <>
      <PageHeader module={modules[5]} title="Bilimxona" description="Kitoblar, darsliklar va metodik qo‘llanmalar"
        actions={<><Button asChild variant="outline"><Link href="/bilimxona/suhbat"><MessageSquare className="h-4 w-4" />Hujjat bilan suhbat</Link></Button><Button asChild><Link href="/bilimxona/yuklash">Fayl yuklash</Link></Button></>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_200px_auto]">
        <div className="relative"><Search className="absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden /><Input className="pl-10" placeholder="Nomi yoki teg bo'yicha qidirish" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Kutubxonadan qidirish" /></div>
        <Select value={subject} onChange={(e) => { setSubject(e.target.value); setPage(1); }} aria-label="Fan"><option value="">Barcha fanlar</option>{(list.data?.subjects ?? []).map((s) => <option key={s}>{s}</option>)}</Select>
        <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Ko'rinish">{SCOPES.map(([k, l]) => <button key={k} onClick={() => { setScope(k); setPage(1); }} aria-pressed={scope === k} className={cn("min-h-9 flex-1 rounded-lg px-2 text-sm font-semibold", scope === k ? "bg-card shadow-soft" : "text-muted-foreground")}>{l}</button>)}</div>
      </div>
      <QueryView q={list}>{(d) => (
        <>
          {!d.storage.configured && <p className="mb-4 rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm">{d.storage.note} Mavjud hujjatlarni ko'rish va qidirish ishlaydi.</p>}
          {d.docs.length === 0 ? (
            <EmptyState icon={FileText} title={term || subject || scope ? "Hujjat topilmadi" : "Kutubxona bo'sh"} text={term || subject || scope ? "Qidiruv yoki filtrni o'zgartirib ko'ring." : "PDF, DOCX yoki TXT fayl yuklang: u faqat sizga ko'rinadi. Administrator tasdiqlagan ommaviy hujjatlar ham shu yerda paydo bo'ladi."}
              action={d.storage.configured && !term && !subject && !scope ? <Button asChild><Link href="/bilimxona/yuklash">Birinchi faylni yuklash</Link></Button> : undefined} />
          ) : (
            <><p className="mb-3 text-sm text-muted-foreground">{d.total} ta material</p>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">{d.docs.map((x) => (
              <Card key={x.id} className="relative flex min-w-0 flex-col overflow-hidden">
                <button className="block w-full text-left" onClick={()=>setSelected(x)} aria-label={`${x.title} — batafsil`}><BookCover doc={x}/></button>
                <button aria-pressed={x.favorite} aria-label={x.favorite ? "Sevimlilardan olib tashlash" : "Sevimlilarga qo'shish"} className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-card shadow-sm" onClick={() => fav(x)}><Star className={x.favorite ? "h-4 w-4 fill-amber text-amber" : "h-4 w-4 text-muted-foreground"}/></button>
                <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
                  {x.subject && <p className="text-xs font-semibold text-primary">{x.subject}</p>}
                  <button className="text-left text-sm font-bold leading-snug sm:text-base" onClick={()=>setSelected(x)}>{x.title}</button>
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{x.description}</p>
                  <p className="mt-auto pt-1 text-xs text-muted-foreground">{x.type} · {mb(x.sizeBytes)}</p>
                  <Button size="sm" className="w-full" onClick={()=>setSelected(x)}><BookOpen className="h-4 w-4"/>Batafsil</Button>
                </div>
              </Card>))}</div></>)}
          {d.pages > 1 && <div className="mt-6 flex items-center justify-center gap-3 text-sm"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Oldingi</Button><span>{d.page} / {d.pages}</span><Button size="sm" variant="outline" disabled={page >= d.pages} onClick={() => setPage(page + 1)}>Keyingi</Button></div>}
        </>)}</QueryView>
      {selected && <Dialog open onOpenChange={v=>{if(!v)setSelected(null)}}><DialogContent title={selected.title} description="Material haqida" className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <BookCover doc={selected}/>
          <div className="space-y-3">
            {selected.subject&&<Badge variant="blue">{selected.subject}</Badge>}
            <h3 className="font-bold">Qisqacha mazmuni</h3>
            <p className="text-sm leading-relaxed">{selected.description}</p>
            <p className="text-sm text-muted-foreground">Fayl turi: {selected.type} · Hajmi: {mb(selected.sizeBytes)}</p>
            {selected.tags.length>0&&<div className="flex flex-wrap gap-1.5">{selected.tags.map(tag=><Badge key={tag}>{tag}</Badge>)}</div>}
            <div className="flex flex-wrap gap-2">
              <Button loading={busy===selected.id} onClick={()=>open(selected)}><Download className="h-4 w-4"/>Faylni ochish</Button>
              {selected.status==="READY"&&<Button asChild variant="outline"><Link href={`/bilimxona/suhbat?doc=${selected.id}`}><MessageSquare className="h-4 w-4"/>Suhbat</Link></Button>}
            </div>
          </div>
        </div>
        {selected.type==="PDF"&&<section><h3 className="mb-2 text-sm font-bold">Birinchi sahifa</h3><PdfPreview key={selected.id} id={selected.id}/></section>}
        {selected.mine&&<details className="border-t border-border pt-3"><summary className="cursor-pointer text-sm font-semibold">Materialni boshqarish</summary><div className="mt-2 flex gap-2">
          {selected.visibility==="PRIVATE"&&<Button size="sm" variant="outline" onClick={()=>{void publish(selected);setSelected(null);}}>Ommaga taqdim etish</Button>}
          <Button size="sm" variant="ghost" onClick={()=>{void remove(selected);setSelected(null);}}><Trash2 className="h-4 w-4 text-danger"/>O‘chirish</Button>
        </div></details>}
      </DialogContent></Dialog>}
    </>
  );
}
