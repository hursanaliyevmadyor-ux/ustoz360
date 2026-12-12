"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, Download, Eye, FileText, Pencil, ShieldCheck, ShoppingCart, Store, Trash2 } from "lucide-react";
import { fmtSize, isPriceApproved, statusLabel } from "@/lib/market-products";
import { modules } from "@/lib/modules";
import { fmtUzs } from "@/lib/plans";
import { useQuery } from "@/lib/use-query";
import { CartLink, OrdersLink, useCart } from "@/components/market/cart";
import { QueryView } from "@/components/layout/query-view";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

type Related = { id: string; slug: string; title: string; subject: string | null; grade: string | null; format: string; priceUzs: number; seller: string; hasCover: boolean };
type Detail = {
  access: "public" | "owner" | "admin"; own: boolean; owned: boolean; purchasable: boolean; status: string | null; sectionEnabled: boolean;
  product: {
    id: string; slug: string; title: string; description: string; subject: string | null; grade: string | null; topic: string | null; tags: string[];
    format: string; pageCount: number | null; sizeBytes: number | null; priceUzs: number; priceIsProposal: boolean; publishedAt: string | null;
    category: { name: string; slug: string; parent: { name: string; slug: string } | null }; seller: string; preview: { pageCount: number | null; sizeBytes: number } | null; hasCover: boolean;
  };
  related: Related[];
};

/** Ochiq bo'lmagan ko'rinishda (faqat egasi va admin) nega ommaga ko'rinmasligi. */
function closedReason(d: Detail) {
  if (d.status && d.status !== "ON_SALE") return `holat: ${statusLabel(d.status)}`;
  return d.sectionEnabled ? "sotuvchi huquqi to'xtatilgan" : "Materiallar bo'limi hozircha yopiq";
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold">{children}</dd></div>;
}

export default function Page() {
  const { slug } = useParams<{ slug: string }>();
  const q = useQuery<Detail>(`/api/materials/product/${encodeURIComponent(slug)}`);
  return (
    <>
      <PageHeader module={modules[3]} title={q.data?.product.title ?? "Material"} description={q.data ? `${q.data.product.category.parent ? `${q.data.product.category.parent.name} › ` : ""}${q.data.product.category.name}` : "Material ma'lumoti"}
        actions={<><Button asChild variant="outline"><Link href="/market/materiallar"><ArrowLeft className="h-4 w-4" />Materiallar</Link></Button><OrdersLink /><CartLink /></>} />
      {q.status === 404 && !q.data
        ? <EmptyState icon={FileText} title="Material topilmadi" text="U sotuvdan olingan, hali ochilmagan yoki manzil noto'g'ri bo'lishi mumkin."
          action={<Button asChild variant="outline"><Link href="/market/materiallar">Materiallarga qaytish</Link></Button>} />
        : <QueryView q={q}>{(d) => <Body d={d} />}</QueryView>}
    </>
  );
}

function Body({ d }: { d: Detail }) {
  const p = d.product;
  const toast = useToast(); const cart = useCart();
  const inCart = cart.has(p.id);
  const add = () => {
    const r = cart.add({ id: p.id, title: p.title });
    if (r === "added") toast("success", "Savatchaga qo'shildi.");
    else if (r === "exists") toast("info", "Bu material savatchada bor.");
    else if (r === "full") toast("error", "Savatcha to'lgan: avval keraksizini olib tashlang.");
    else if (r === "login") toast("error", "Savatchaga qo'shish uchun avval tizimga kiring.");
    else toast("error", "Savatchani saqlab bo'lmadi: brauzer ruxsat bermadi.");
  };

  return (
    <div className="space-y-5">
      {d.status !== null && (
        <p className="rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm" role="status">
          <b>Bu ko'rinish faqat {d.access === "owner" ? "sizga" : "administratorga"} ko'rinadi.</b> Material ommaga ochiq emas ({closedReason(d)}).
          {p.priceIsProposal && " Ko'rsatilgan narx sotuvchi taklifi: administrator hali tasdiqlamagan."}
        </p>)}

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
        <Card><CardContent className="space-y-5">
          {p.hasCover && (
            // eslint-disable-next-line @next/next/no-img-element -- yopiq API'dan keladigan rasm: next/image optimallashtiruvchisi kerak emas
            <img src={`/api/materials/cover/${p.id}`} alt={`${p.title}: muqova rasmi`} className="max-h-80 w-full rounded-xl bg-muted object-contain" />)}
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="blue">{p.format.toUpperCase()}</Badge>
            {p.pageCount ? <Badge>{p.pageCount} bet</Badge> : null}
            {p.sizeBytes ? <Badge>{fmtSize(p.sizeBytes)}</Badge> : null}
          </div>
          <section aria-labelledby="tavsif">
            <h2 id="tavsif" className="text-lg font-extrabold">Tavsif</h2>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed">{p.description || "Tavsif kiritilmagan."}</p>
          </section>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Row k="Kategoriya">{p.category.parent ? `${p.category.parent.name} › ` : ""}{p.category.name}</Row>
            <Row k="Sotuvchi">{p.seller}</Row>
            {p.subject && <Row k="Fan">{p.subject}</Row>}
            {p.grade && <Row k="Sinf">{p.grade}</Row>}
            {p.topic && <Row k="Mavzu">{p.topic}</Row>}
            {p.publishedAt && <Row k="Joylangan">{p.publishedAt.slice(0, 10)}</Row>}
          </dl>
          {p.tags.length > 0 && <div className="flex flex-wrap gap-1.5" aria-label="Teglar">{p.tags.map((t) => <Badge key={t}>{t}</Badge>)}</div>}

          <section aria-labelledby="namuna" className="rounded-xl bg-muted p-4">
            <h2 id="namuna" className="flex items-center gap-2 font-bold"><Eye className="h-4 w-4" aria-hidden />Ochiq namuna</h2>
            {p.preview ? (
              <>
                <p className="mt-1 text-sm text-muted-foreground">Sotib olishdan oldin materialning bir qismini ko'ring (PDF{p.preview.pageCount ? `, ${p.preview.pageCount} bet` : ""}, {fmtSize(p.preview.sizeBytes)}).</p>
                <div className="mt-3">
                  {cart.loggedIn || !cart.ready
                    ? <Button asChild variant="outline"><a href={`/api/materials/preview/${p.id}`} target="_blank" rel="noopener noreferrer"><Eye className="h-4 w-4" />Namunani ko'rish</a></Button>
                    : <Button asChild variant="outline"><Link href="/kirish">Namunani ko'rish uchun kiring</Link></Button>}
                </div>
              </>
            ) : <p className="mt-1 text-sm text-muted-foreground">Bu material uchun namuna yuklanmagan.</p>}
          </section>
        </CardContent></Card>

        {/* Telefonda narx va savatcha tugmasi tavsifdan oldin ko'rinadi; kompyuterda o'ng ustunda qoladi. */}
        <Card className="order-first lg:sticky lg:top-24 lg:order-none"><CardContent className="space-y-4">
          <div>
            <p className="text-sm text-muted-foreground">{p.priceIsProposal ? "Taklif qilingan narx" : "Narxi"}</p>
            <p className="text-3xl font-extrabold">{p.priceUzs ? fmtUzs(p.priceUzs) : "Bepul"}</p>
          </div>

          {d.own ? (
            <div className="space-y-2">
              <p className="rounded-xl bg-muted px-3.5 py-2.5 text-sm">Bu sizning materialingiz: o'zingizdan sotib olib bo'lmaydi.</p>
              <Button asChild variant="outline" className="w-full"><Link href={`/market/sotuvchi/materiallar/${p.id}`}><Pencil className="h-4 w-4" />Tahrirlash sahifasi</Link></Button>
            </div>
          ) : d.owned ? (
            <div className="space-y-2">
              <p className="flex items-center gap-2 rounded-xl bg-success/10 px-3.5 py-2.5 text-sm text-success"><Check className="h-4 w-4 shrink-0" aria-hidden />Siz bu materialni sotib olgansiz.</p>
              <Button asChild className="w-full"><Link href="/market/buyurtmalar"><Download className="h-4 w-4" />Yuklab olish: Buyurtmalarim</Link></Button>
            </div>
          ) : !d.purchasable ? (
            <Button className="w-full" disabled><ShoppingCart className="h-4 w-4" />Sotuvda emas</Button>
          ) : !cart.ready ? (
            <Button className="w-full" size="lg" disabled aria-busy="true"><ShoppingCart className="h-4 w-4" />Savatchaga qo'shish</Button>
          ) : !cart.loggedIn ? (
            <Button asChild className="w-full"><Link href="/kirish"><ShoppingCart className="h-4 w-4" />Savatchaga qo'shish uchun kiring</Link></Button>
          ) : inCart ? (
            <div className="space-y-2">
              <Button asChild className="w-full"><Link href="/market/savatcha"><Check className="h-4 w-4" />Savatchada: ko'rish</Link></Button>
              <Button variant="ghost" className="w-full" onClick={() => cart.remove(p.id)}><Trash2 className="h-4 w-4" />Savatchadan olib tashlash</Button>
            </div>
          ) : (
            <Button className="w-full" size="lg" onClick={add}><ShoppingCart className="h-4 w-4" />Savatchaga qo'shish</Button>
          )}

          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li className="flex gap-2"><FileText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Fayl: {p.format.toUpperCase()}{p.sizeBytes ? `, ${fmtSize(p.sizeBytes)}` : ""}. Sotib olgandan keyin yuklab olinadi.</li>
            {(d.status === null || isPriceApproved(d.status)) && <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Material administrator tekshiruvidan o'tgan.</li>}
            <li className="flex gap-2"><Store className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Sotuvchi: {p.seller}</li>
          </ul>
          {d.purchasable && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">Buyurtmani savatchadan berasiz; to'lov usuli buyurtmadan keyin ko'rsatiladi.</p>}
        </CardContent></Card>
      </div>

      {d.related.length > 0 && (
        <section aria-labelledby="oxshash">
          <h2 id="oxshash" className="mb-3 text-lg font-extrabold">O'xshash materiallar</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {d.related.map((r) => (
              <Card key={r.id} className="relative flex flex-col p-4 transition-shadow hover:shadow-md">
                {r.hasCover && (
                  // eslint-disable-next-line @next/next/no-img-element -- yopiq API'dan keladigan rasm
                  <img src={`/api/materials/cover/${r.id}`} alt="" loading="lazy" className="-mx-4 -mt-4 mb-3 h-28 w-[calc(100%+2rem)] max-w-none rounded-t-2xl bg-muted object-cover" />)}
                <Badge variant="blue" className="w-fit">{r.format.toUpperCase()}</Badge>
                <Link href={`/market/materiallar/${r.slug}`} className="mt-2 font-extrabold leading-snug after:absolute after:inset-0">{r.title}</Link>
                <p className="mt-1 text-sm text-muted-foreground">{r.seller}{r.grade ? ` · ${r.grade}` : ""}</p>
                <b className="mt-auto pt-3">{r.priceUzs ? fmtUzs(r.priceUzs) : "Bepul"}</b>
              </Card>))}
          </div>
        </section>)}
    </div>
  );
}
