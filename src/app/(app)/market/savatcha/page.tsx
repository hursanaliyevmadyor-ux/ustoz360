"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ShoppingCart, Trash2, X } from "lucide-react";
import { api } from "@/lib/admin-client";
import { newOrderKey } from "@/lib/market-orders";
import { modules } from "@/lib/modules";
import { fmtUzs } from "@/lib/plans";
import { OrdersLink, useCart } from "@/components/market/cart";
import { PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

type Line = { id: string; state: "ok" | "own" | "owned" | "unavailable"; slug?: string; title?: string; seller?: string; category?: string; format?: string; pageCount?: number | null; priceUzs?: number };
type Quote = { enabled: boolean; lines: Line[]; payableCount: number; totalUzs: number };

export default function Page() {
  const cart = useCart();
  const ids = React.useMemo(() => cart.items.map((i) => i.id), [cart.items]);
  const idKey = ids.join(",");
  const [quote, setQuote] = React.useState<Quote | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [tick, setTick] = React.useState(0);

  // Narx va mavjudlik har safar serverdan: brauzerdagi ro'yxat faqat id'lar.
  React.useEffect(() => {
    if (!cart.loggedIn || idKey === "") { setQuote(null); setErr(""); return; }
    let live = true;
    setLoading(true); setErr("");
    api<Quote>("/api/materials/cart", "POST", { ids: idKey.split(",") }).then((r) => {
      if (!live) return;
      setLoading(false);
      if (r.ok) setQuote(r.data); else setErr(r.error);
    });
    return () => { live = false; };
  }, [idKey, cart.loggedIn, tick]);

  // Serverdan kelgan qatorlar; savatchadan olib tashlangani darhol hisobdan chiqadi (yangi javobni kutmasdan).
  const live = quote ? quote.lines.filter((l) => ids.includes(l.id)) : null;
  const lineOf = (id: string) => live?.find((l) => l.id === id);
  const closed = quote !== null && !quote.enabled; // bo'lim vaqtincha yopiq: materiallar yo'qolgan emas, savatchadan olib tashlashni taklif qilmaymiz
  const gone = live && !closed ? live.filter((l) => l.state === "unavailable") : [];
  const payable = live ? live.filter((l) => l.state === "ok") : null;
  const total = payable ? payable.reduce((s, l) => s + (l.priceUzs ?? 0), 0) : null;
  const clearAll = () => { if (window.confirm("Savatchadagi hamma material olib tashlanadi. Davom etamizmi?")) cart.clear(); };

  // Buyurtma berish. Server narx va mavjudlikni qayta tekshiradi; yuborilgan summa faqat "ko'rgan narxingiz o'zgarmadimi" tekshiruvi uchun.
  // Kalit (idempotentlik): tarmoq uzilsa yoki ikki marta bosilsa ikkinchi buyurtma yaratilmaydi; aniq javob kelgach yangilanadi.
  const router = useRouter();
  const toast = useToast();
  const keyRef = React.useRef<string | null>(null);
  const [placing, setPlacing] = React.useState(false);
  const [openOrder, setOpenOrder] = React.useState<string | null>(null);
  const canOrder = Boolean(payable && payable.length > 0 && !closed && !loading && !placing);
  const checkout = async () => {
    if (!payable || payable.length === 0 || total === null || placing) return;
    keyRef.current ??= newOrderKey();
    setPlacing(true); setOpenOrder(null);
    const r = await api<{ order: { id: string } }>("/api/materials/orders", "POST", { ids: payable.map((l) => l.id), key: keyRef.current, expectedTotalUzs: total });
    setPlacing(false);
    if (r.ok) {
      keyRef.current = null;
      cart.removeMany(payable.map((l) => l.id)); // materiallar endi buyurtmada
      router.push(`/market/buyurtmalar/${r.data.order.id}`);
      return;
    }
    if (r.status >= 400 && r.status < 500) keyRef.current = null; // aniq rad etildi: keyingi urinish yangi kalit bilan (tarmoq/server xatosida kalit saqlanadi)
    if (r.code === "open_order" && typeof r.body?.orderId === "string") setOpenOrder(r.body.orderId);
    else toast("error", r.error);
    if (r.code === "price_changed" || r.code === "cart_changed" || r.code === "section_closed") setTick((t) => t + 1); // yangi narx va holatni qayta olamiz
  };

  return (
    <>
      <PageHeader module={modules[3]} title="Savatcha" description="Tanlangan materiallar"
        actions={<><Button asChild variant="outline"><Link href="/market/materiallar"><ArrowLeft className="h-4 w-4" />Materiallar</Link></Button><OrdersLink /></>} />

      {!cart.ready ? <div className="space-y-3" aria-busy="true"><Skeleton className="h-10 w-1/3" /><Skeleton className="h-32 w-full" /></div>
        : !cart.loggedIn ? (
          <Card className="max-w-xl"><CardContent className="space-y-3">
            <p className="font-bold">Avval tizimga kiring</p>
            <p className="text-sm text-muted-foreground">Savatcha akkauntingizga bog'langan: kirgandan keyin tanlagan materiallaringiz shu yerda turadi.</p>
            <Button asChild><Link href="/kirish">Kirish</Link></Button>
          </CardContent></Card>
        ) : cart.count === 0 ? (
          <EmptyState icon={ShoppingCart} title="Savatcha bo'sh" text="Materiallar bo'limidan kerakli materialni tanlab, savatchaga qo'shing."
            action={<Button asChild variant="outline"><Link href="/market/materiallar">Materiallarga o'tish</Link></Button>} />
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
            <div className="space-y-3">
              {err && <ErrorState text={err} onRetry={() => setTick((t) => t + 1)} />}
              {closed && <p className="rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm" role="status">Materiallar bo'limi hozircha yopiq: savatchadagi materiallar vaqtincha sotuvda emas. Savatchangiz saqlanadi.</p>}
              {openOrder && (
                <p className="flex flex-wrap items-center gap-3 rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm" role="status">
                  <span>Sizda to'lanmagan buyurtma bor: avval uni to'lang yoki bekor qiling.</span>
                  <Button asChild size="sm" variant="outline"><Link href={`/market/buyurtmalar/${openOrder}`}>Buyurtmaga o'tish</Link></Button>
                </p>)}
              {gone.length > 0 && (
                <p className="flex flex-wrap items-center gap-3 rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm" role="status">
                  <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />{gone.length} ta material endi sotuvda yo'q.</span>
                  <Button size="sm" variant="outline" onClick={() => gone.forEach((l) => cart.remove(l.id))}>Ularni olib tashlash</Button>
                </p>)}

              <ul className="space-y-3" aria-label="Savatchadagi materiallar">
                {cart.items.map((e) => {
                  const l = lineOf(e.id);
                  const dead = l?.state === "unavailable" || l?.state === "own" || l?.state === "owned";
                  return (
                    <li key={e.id}>
                      <Card className={dead ? "opacity-70" : undefined}><CardContent className="flex items-start gap-3 p-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {l?.format && <Badge variant="blue">{l.format.toUpperCase()}</Badge>}
                            {l?.pageCount ? <Badge>{l.pageCount} bet</Badge> : null}
                            {l?.state === "unavailable" && <Badge variant="danger">Sotuvda yo'q</Badge>}
                            {l?.state === "own" && <Badge variant="amber">Sizning materialingiz</Badge>}
                            {l?.state === "owned" && <Badge variant="success">Sotib olingan</Badge>}
                          </div>
                          {l?.slug
                            ? <Link href={`/market/materiallar/${l.slug}`} className="mt-1.5 block font-extrabold leading-snug hover:underline">{l.title}</Link>
                            : <p className="mt-1.5 font-extrabold leading-snug">{e.title || "Material"}</p>}
                          {l?.seller && <p className="mt-0.5 text-sm text-muted-foreground">{l.seller}{l.category ? ` · ${l.category}` : ""}</p>}
                          {l?.state === "own" && <p className="mt-1 text-sm text-muted-foreground">O'zingizdan sotib olib bo'lmaydi: savatchadan olib tashlang.</p>}
                          {l?.state === "owned" && <p className="mt-1 text-sm text-muted-foreground">Bu materialni allaqachon sotib olgansiz: <Link href="/market/buyurtmalar" className="font-semibold text-primary hover:underline">Buyurtmalarim</Link> bo'limidan yuklab oling. Savatchadan olib tashlang.</p>}
                          {l?.state === "unavailable" && <p className="mt-1 text-sm text-muted-foreground">{closed ? "Hozircha sotib bo'lmaydi." : "Material sotuvdan olingan yoki mavjud emas."}</p>}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-2">
                          {l?.state === "ok" ? <b>{l.priceUzs ? fmtUzs(l.priceUzs) : "Bepul"}</b> : !l && loading ? <Skeleton className="h-5 w-20" /> : null}
                          <Button variant="ghost" size="icon" aria-label={`«${l?.title ?? e.title ?? "Material"}» ni savatchadan olib tashlash`} onClick={() => cart.remove(e.id)}><X className="h-4 w-4" /></Button>
                        </div>
                      </CardContent></Card>
                    </li>);
                })}
              </ul>
            </div>

            <Card className="lg:sticky lg:top-24"><CardContent className="space-y-4">
              <h2 className="text-lg font-extrabold">Buyurtma</h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Sotib olinadigan materiallar</dt><dd className="font-semibold">{payable ? payable.length : "…"} ta</dd></div>
                <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2"><dt className="font-bold">Jami</dt>
                  <dd className="text-2xl font-extrabold">{total === null ? "…" : payable && payable.length === 0 ? "—" : total ? fmtUzs(total) : "Bepul"}</dd></div>
              </dl>
              <Button className="w-full" size="lg" disabled={!canOrder} loading={placing} onClick={checkout}>Buyurtma berish</Button>
              <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">Buyurtmadan keyin to'lov usuli ko'rsatiladi. Narxlar har safar serverda qayta tekshiriladi: ko'rgan narxingiz o'zgargan bo'lsa, buyurtma yaratilmaydi.</p>
              <Button variant="ghost" size="sm" className="w-full" onClick={clearAll}><Trash2 className="h-4 w-4" />Savatchani tozalash</Button>
            </CardContent></Card>
          </div>)}
    </>
  );
}
