import Link from "next/link";

const tasks = [
  { title: "Sinf jurnalini ochish", detail: "O‘quvchilarni kiriting, QR test o‘tkazing va ballarni ko‘ring.", href: "/sinf/tahlil" },
  { title: "Dars tayyorlash", detail: "Fan va mavzuni tanlab dars ishlanmasini tuzing.", href: "/darsyor/dars-ishlanmasi" },
  { title: "Imtihonga tayyorlanish", detail: "Diagnostik test orqali qaysi mavzularni takrorlashni aniqlang.", href: "/ustoz-ai/diagnostika" },
];

export function TeacherStart() {
  return <section className="mb-6 rounded-2xl border bg-card p-5 sm:p-7">
    <h1 className="text-2xl font-bold sm:text-3xl">USTOZ 360 — o‘qituvchining ish joyi</h1>
    <p className="mt-2 text-muted-foreground">Bugun qaysi ishni boshlaysiz?</p>
    <nav aria-label="Asosiy ishlar" className="mt-5 grid gap-3 md:grid-cols-3">
      {tasks.map(task=><Link key={task.href} href={task.href} className="rounded-xl border p-4 hover:bg-muted focus-visible:outline-primary">
        <span className="block font-bold text-primary">{task.title} →</span>
        <span className="mt-1 block text-sm">{task.detail}</span>
      </Link>)}
    </nav>
  </section>;
}
