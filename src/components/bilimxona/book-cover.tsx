import { BookOpen, GraduationCap, Layers3, MessageCircle, Lightbulb } from "lucide-react";
import type { LibDoc } from "./types";

const palettes = [
  "from-[#173B54] to-[#245D78]",
  "from-[#3E315C] to-[#65508C]",
  "from-[#174D47] to-[#34786A]",
  "from-[#7C3D2D] to-[#BD7050]",
  "from-[#253956] to-[#475B8D]",
];

export function BookCover({ doc }: { doc: LibDoc }) {
  const title = doc.title.toLowerCase();
  const index = Array.from(title).reduce((n, ch) => n + ch.charCodeAt(0), 0) % palettes.length;
  const Icon = /nutq|muloqot/.test(title) ? MessageCircle : /texnologiya|innovatsiya/.test(title) ? Lightbulb : /kompetent|kasb/.test(title) ? Layers3 : /pedagog/.test(title) ? GraduationCap : BookOpen;
  return <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-t-xl bg-[#ECECEA] p-4 dark:bg-muted" aria-hidden="true">
    <div className={`relative flex aspect-[3/4] h-full max-h-44 max-w-[78%] flex-col justify-between overflow-hidden rounded-r-md rounded-l-sm border-l-[7px] border-black/20 bg-gradient-to-br ${palettes[index]} p-3 text-white shadow-[5px_6px_10px_rgba(0,0,0,0.2)]`}>
      <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full border border-white/20" />
      <div className="absolute -right-2 top-12 h-12 w-12 rounded-full border border-white/15" />
      <span className="relative text-[8px] font-semibold uppercase tracking-wide text-white/80">{doc.subject || "O‘quv materiali"}</span>
      <div className="relative space-y-2"><Icon className="h-6 w-6 text-white/90" strokeWidth={1.4}/><span className="line-clamp-4 block break-words text-[11px] font-bold leading-snug sm:text-xs">{doc.title}</span></div>
      <span className="relative h-px w-9 bg-white/60" />
    </div>
  </div>;
}
