"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Grid2x2, Search, SlidersHorizontal } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useShell } from "./shell-context";
import styles from "./teacher-start.module.css";

const tasks = [
  { icon: "classes", label: "Sinflarim", href: "/sinf", module: "sinf" },
  { icon: "plan", label: "Dars tayyorlash", href: "/darsyor/dars-ishlanmasi", module: "darsyor" },
  { icon: "qr", label: "QR test", href: "/sinf/tahlil?view=topshiriqlar", module: "sinf" },
  { icon: "create", label: "Test yaratish", href: "/darsyor/test-generator", module: "darsyor" },
  { icon: "practice", label: "Test yechish", href: "/ustoz-ai/testlar", module: "ai" },
  { icon: "seminars", label: "Seminarlar", href: "/seminarlar", module: "" },
];
const defaults = tasks.map(task => task.icon);

function readOrder(key: string) {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(saved)) return [...new Set([...saved.filter(id => defaults.includes(id)), ...defaults])];
  } catch { /* Private browsing may disable storage. */ }
  return defaults;
}

export function TeacherStart({ onSearch }: { onSearch: () => void }) {
  const { me, pub } = useShell();
  const key = "ustoz-desk:" + (me?.id ?? "guest");
  const [order, setOrder] = useState(defaults);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    setOrder(readOrder(key));
    setDraft(null);
    setTemporary(false);
  }, [key]);
  const ids = draft ?? order;
  const visible = tasks.filter(task => pub?.modules?.[task.module] !== false)
    .sort((a,b) => ids.indexOf(a.icon) - ids.indexOf(b.icon));

  function move(index: number, delta: number) {
    const next = [...ids];
    const a = ids.indexOf(visible[index].icon);
    const b = ids.indexOf(visible[index + delta].icon);
    [next[a], next[b]] = [next[b], next[a]];
    setDraft(next);
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(ids));
      setTemporary(false);
    } catch { setTemporary(true); }
    setOrder(ids);
    setDraft(null);
  }

  return <section className="mb-6">
    <div className={styles.hero}>
      <h1><span>Bugun</span> nima qilamiz?</h1>
      <button type="button" onClick={onSearch} className={styles.search} aria-haspopup="dialog">
        <Search aria-hidden size={22}/> Xizmatni qidiring
      </button>
    </div>
    <div className="flex items-center justify-between py-2 sm:py-5">
      <h2 className="text-[22px] font-extrabold tracking-tight sm:text-[32px]">Ish stolim</h2>
      <button className="flex min-h-11 items-center gap-2 text-sm font-medium hover:text-primary sm:text-lg" onClick={() => setDraft(order)}>
        <SlidersHorizontal size={19}/> Moslash
      </button>
    </div>
    {temporary && <p role="status">Brauzerda saqlash cheklangan. Tartib shu sahifa ochiq turguncha amal qiladi.</p>}
    <nav aria-label="Ish stolim" className={styles.grid}>
      {visible.map(task => <Link key={task.icon} href={task.href} className={styles.tile}>
        <img src={"/desk/" + task.icon + ".webp"} alt=""/>
        <span>{task.label}</span>
        <ArrowUpRight aria-hidden size={21} className="absolute right-4 top-4 hidden lg:block"/>
      </Link>)}
    </nav>
    <div className="mt-4 grid gap-2 sm:grid-cols-2 sm:gap-4">
      {pub?.modules?.toifa !== false && <Link href="/toifa" className={styles.exam}>
        <img src="/desk/attestation.webp" alt=""/>Attestatsiya<ArrowRight aria-hidden/>
      </Link>}
      <Link href="/imtihon?track=milliy" className={styles.exam} style={{backgroundColor:"#fbead3"}}>
        <img src="/desk/certificate.webp" alt=""/>Milliy sertifikat<ArrowRight aria-hidden/>
      </Link>
    </div>
    <Link href="/xizmatlar" className="mt-5 hidden items-center gap-3 border-t py-3 text-xl font-bold hover:text-primary lg:flex">
      <Grid2x2/> Barcha xizmatlar <ArrowRight className="ml-auto"/>
    </Link>
    <Dialog open={draft !== null} onOpenChange={open => { if (!open) setDraft(null); }}>
      <DialogContent title="Ish stolini moslash" description="Tugmalar tartibini o‘zgartiring. Tanlov shu brauzerda saqlanadi." className="max-h-[90dvh] overflow-y-auto">
        {visible.map((task,i) => <div key={task.icon} className="flex items-center border-t py-1">
          <span className="mr-auto font-semibold">{task.label}</span>
          <Button variant="ghost" size="icon" aria-label={task.label + " yuqoriga"} disabled={i===0} onClick={() => move(i,-1)}><ArrowUp/></Button>
          <Button variant="ghost" size="icon" aria-label={task.label + " pastga"} disabled={i===visible.length-1} onClick={() => move(i,1)}><ArrowDown/></Button>
        </div>)}
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={() => setDraft(defaults)}>Asl tartib</Button>
          <Button onClick={save}>Saqlash</Button>
        </div>
      </DialogContent>
    </Dialog>
  </section>;
}
