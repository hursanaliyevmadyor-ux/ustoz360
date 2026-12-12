"use client";
import * as React from "react";
import Link from "next/link";
import { FileText, Search, Store } from "lucide-react";
import { fmtUzs } from "@/lib/plans";
import { modules } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { useQuery } from "@/lib/use-query";
import { CartLink, OrdersLink } from "@/components/market/cart";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/states";

type Cat = { id: string; slug: string; name: string; active: boolean; children: { id: string; slug: string; name: string; active: boolean }[] };
type P = { id: string; slug: string; title: string; description: string; subject: string | null; grade: string | null; format: string; pageCount: number | null; priceUzs: number; category: string; seller: string; hasCover: boolean };
type Data = { enabled: boolean; categories: Cat[]; products: P[]; total: number; page: number; pages: number };

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick}
    className={cn("rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors", on ? "border-primary bg-primary text-white" : "border-border bg-card hover:bg-muted")}>{children}</button>
);

export default function Page() {
  const [q, setQ] = React.useState(""); const [term, setTerm] = React.useState("");
  const [category, setCategory] = React.useState(""); const [sub, setSub] = React.useState("");
  const [price, setPrice] = React.useState(""); const [sort, setSort] = React.useState(""); const [page, setPage] = React.useState(1);
  React.useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams({ ...(term && { q: term }), ...(category && { category }), ...(sub && { sub }), ...(price && { price }), ...(sort && { sort }), ...(page > 1 && { page: String(page) }) });
  const data = useQuery<Data>(`/api/materials/catalog?${params}`);
  const cats = data.data?.categories ?? [];
  const current = cats.find((c) => c.slug === category);
  const filtered = Boolean(term || category || sub || price);
  const pick = (c: string, s: string) => { setCategory(c); setSub(s); setPage(1); };

  return (
    <>
      <PageHeader module={modules[3]} title="Materiallar" description="Ustozlar tayyorlagan elektron o'quv materiallari"
        actions={<><OrdersLink /><CartLink /><Button asChild variant="outline"><Link href="/market/sotuvchi"><Store className="h-4 w-4" />Sotuvchi kabineti</Link></Button></>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_160px_180px]">
        <div className="relative"><Search className="absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden /><Input className="pl-10" placeholder="Material qidirish" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Material qidirish" maxLength={100} /></div>
        <Select value={price} onChange={(e) => { setPrice(e.target.value); setPage(1); }} aria-label="Narx turi"><option value="">Hammasi</option><option value="free">Bepul</option><option value="paid">Pullik</option></Select>
        <Select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Saralash"><option value="">Yangilari</option><option value="asc">Narx: arzon</option><option value="desc">Narx: qimmat</option></Select>
      </div>

      {cats.length > 0 && (
        <nav aria-label="Kategoriyalar" className="mb-5 space-y-2.5">
          <div className="flex flex-wrap gap-2"><Chip on={!category} onClick={() => pick("", "")}>Hammasi</Chip>{cats.map((c) => <Chip key={c.id} on={category === c.slug} onClick={() => pick(c.slug, "")}>{c.name}</Chip>)}</div>
          {current && current.children.length > 0 && (
            <div className="flex flex-wrap gap-2 border-l-2 border-border pl-3" aria-label={`${current.name}: kichik kategoriyalar`}>
              <Chip on={!sub} onClick={() => pick(category, "")}>Barchasi</Chip>{current.children.map((c) => <Chip key={c.id} on={sub === c.slug} onClick={() => pick(category, c.slug)}>{c.name}</Chip>)}
            </div>)}
        </nav>)}

      <QueryView q={data}>{(d) => (
        <>
          {!d.enabled && <p className="mb-4 rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm">Materiallar bo'limi hozircha ochilmagan. Kategoriyalarni ko'rishingiz va sotuvchi bo'lish uchun ariza berishingiz mumkin; sotuv tez orada boshlanadi.</p>}
          {d.products.length === 0 ? (
            <EmptyState icon={FileText} title={filtered ? "Material topilmadi" : "Hali material qo'shilmagan"}
              text={filtered ? "Qidiruv yoki filtrni o'zgartirib ko'ring." : "Sotuvchilar materiallarini yuborgach va administrator tasdiqlagach, ular shu yerda paydo bo'ladi."}
              action={!filtered ? <Button asChild variant="outline"><Link href="/market/sotuvchi">Sotuvchi bo'lish</Link></Button> : undefined} />
          ) : (
            <>
              <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">{d.total} ta material</p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {d.products.map((p) => (
                  <Card key={p.id} className="relative flex flex-col overflow-hidden transition-shadow focus-within:ring-2 focus-within:ring-primary hover:shadow-md">
                    {p.hasCover
                      // eslint-disable-next-line @next/next/no-img-element -- yopiq API'dan keladigan rasm: next/image optimallashtiruvchisi kerak emas
                      ? <img src={`/api/materials/cover/${p.id}`} alt="" loading="lazy" className="h-36 w-full bg-muted object-cover" />
                      : <div className="grid h-24 place-items-center bg-gradient-to-br from-[#7C3AED]/15 to-primary/10"><FileText className="h-8 w-8 text-[#7C3AED]" aria-hidden /></div>}
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex flex-wrap gap-1.5"><Badge variant="blue">{p.format.toUpperCase()}</Badge>{p.pageCount ? <Badge>{p.pageCount} bet</Badge> : null}</div>
                      {/* Sarlavha havolasi butun kartani bosiladigan qiladi (after:inset-0), klaviatura va ekran o'quvchi uchun bitta havola. */}
                      <Link href={`/market/materiallar/${p.slug}`} className="mt-2 font-extrabold leading-snug after:absolute after:inset-0 focus:outline-none">{p.title}</Link>
                      <p className="mt-1 text-sm text-muted-foreground">{p.seller} · {p.category}{p.grade ? ` · ${p.grade}` : ""}</p>
                      <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{p.description}</p>
                      <div className="mt-auto pt-4"><b>{p.priceUzs ? fmtUzs(p.priceUzs) : "Bepul"}</b></div>
                    </div>
                  </Card>))}
              </div>
              {d.pages > 1 && (
                <div className="mt-6 flex items-center justify-center gap-3">
                  <Button variant="outline" size="sm" disabled={d.page <= 1} onClick={() => setPage(d.page - 1)}>Oldingi</Button>
                  <span className="text-sm text-muted-foreground">{d.page} / {d.pages}</span>
                  <Button variant="outline" size="sm" disabled={d.page >= d.pages} onClick={() => setPage(d.page + 1)}>Keyingi</Button>
                </div>)}
            </>)}
        </>)}</QueryView>
    </>
  );
}
