"use client";
import Link from "next/link";
import { allModules } from "@/lib/modules";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page";
import { cn } from "@/lib/utils";
import { useShell } from "@/components/layout/shell-context";
import { CalendarDays, GraduationCap, Video, Trophy, Sparkles } from "lucide-react";

export default function Services() {
  const { isAdmin, pub } = useShell();
  const visible=allModules.filter(m=>(m.key!=="admin"||isAdmin)&&pub?.modules?.[m.key]!==false);
  const standalone=[{href:"/seminarlar",label:"Seminarlar",icon:CalendarDays},{href:"/dars",label:"Jonli dars",icon:Video},{href:"/imtihon",label:"Imtihon",icon:GraduationCap},{href:"/reyting",label:"Reyting",icon:Trophy},{href:"/ai",label:"AI yordamchi",icon:Sparkles}];
  return (
    <>
      <PageHeader title="Barcha xizmatlar" description="Kerakli xizmatni tanlang" />
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{standalone.map(({href,label,icon:Icon})=><Link key={href} href={href} className="flex min-h-14 items-center gap-2 rounded-xl border border-border bg-card p-3 font-semibold hover:bg-muted"><Icon className="h-5 w-5 text-primary"/>{label}</Link>)}</div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((m) => (
            <Card key={m.key} className="h-full p-5 hover:shadow-pop">
              <Link href={m.href} className="block">
              <span className={cn("grid h-12 w-12 place-items-center rounded-2xl text-white", m.bg)}><m.icon className="h-6 w-6" aria-hidden /></span>
              <p className="mt-3 text-lg font-extrabold">{m.name}</p>
              <p className="text-sm text-muted-foreground">{m.short}</p>
              </Link>
              <ul className="mt-3 space-y-1 text-sm">{m.subs.filter(s=>s.href!==m.href).map((s) => <li key={s.href}><Link href={s.href} className="block rounded-lg px-2 py-2.5 font-medium hover:bg-muted">{s.label}</Link></li>)}</ul>
            </Card>
        ))}
      </div>
    </>
  );
}
