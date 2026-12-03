"use client";
import * as React from "react";
import Link from "next/link";
import { Upload } from "lucide-react";
import { modules } from "@/lib/modules";
import { useQuery } from "@/lib/use-query";
import { mb, type LibList } from "@/components/bilimxona/types";
import { PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

import { LIBRARY_FILE_BYTES as MAX } from "@/lib/library-limits";
import { uploadLibraryFile } from "@/lib/library-upload-client";
const OK = /\.(pdf|docx|txt)$/i;

export default function Page() {
  const toast = useToast();
  const state = useQuery<LibList>("/api/library?page=1");
  const [file, setFile] = React.useState<File | null>(null);
  const [f, setF] = React.useState({ title: "", subject: "", tags: "" });
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState("");
  const [done, setDone] = React.useState<{ indexed: boolean; duplicate?: boolean } | null>(null);
  const [progress, setProgress] = React.useState(-1);
  const storageOk = state.data?.storage.configured ?? true;

  const pick = (x: File | null) => {
    setErr(""); setDone(null);
    if (!x) { setFile(null); return; }
    if (!OK.test(x.name)) { setErr("Faqat PDF, DOCX yoki TXT fayl yuklash mumkin."); setFile(null); return; }
    if (x.size > MAX) { setErr(`Fayl ${mb(MAX)} dan oshmasin (sizniki ${mb(x.size)}).`); setFile(null); return; }
    setFile(x); if (!f.title) setF((s) => ({ ...s, title: x.name.replace(/\.[^.]+$/, "") }));
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!file) return;
    setBusy(true); setErr("");
    setProgress(-1); setDone(null);
    try {
      const doc = await uploadLibraryFile(file, f, setProgress);
      setDone(doc); toast("success", doc.duplicate ? "Fayl kutubxonangizda mavjud." : "Fayl yuklandi.");
      setFile(null); setF({ title: "", subject: "", tags: "" });
    } catch (e) { setErr(e instanceof TypeError ? "Aloqa uzildi. Davom ettirish uchun Yuklash tugmasini bosing." : e instanceof Error ? e.message : "Yuklash amalga oshmadi."); }
    setBusy(false);
  };

  return (
    <>
      <PageHeader module={modules[5]} title="Fayl yuklash" description="PDF, DOCX yoki TXT. Bitta fayl 50 MB gacha, shaxsiy kutubxona jami 100 MB gacha." />
      {!storageOk && <p className="mb-4 max-w-2xl rounded-xl bg-amber/10 px-3.5 py-2.5 text-sm">Fayl saqlash xizmati ulanmagan, shuning uchun yuklash hozircha o'chirilgan. Administrator «Sozlamalar → Ulanishlar» bo'limida kerakli sozlamani ko'radi.</p>}
      <Card className="max-w-2xl"><CardContent>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Fayl" hint="PDF, DOCX yoki TXT. Matn indekslash hozircha faqat TXT va DOCX uchun (hujjat bilan suhbat uchun)">
            <input type="file" accept=".pdf,.docx,.txt" disabled={!storageOk || busy} onChange={(e) => pick(e.target.files?.[0] ?? null)}
              className="block min-h-11 w-full rounded-xl border border-dashed border-border bg-card p-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white" />
          </Field>
          {file && <p className="text-sm text-muted-foreground">{file.name} · {mb(file.size)}</p>}
          <Field label="Nomi"><Input value={f.title} maxLength={160} required onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fan (ixtiyoriy)"><Input value={f.subject} maxLength={60} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
            <Field label="Teglar (vergul bilan)"><Input value={f.tags} maxLength={200} placeholder="baholash, metodika" onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
          </div>
          {err && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{err}</p>}
          {busy && <p role="status">{progress < 0 ? "Fayl tekshirilmoqda…" : progress === 100 ? "Yuklandi. Kutubxonaga saqlanmoqda…" : `Yuklanmoqda: ${progress}%`}</p>}
          {done && <p role="status" className="rounded-xl bg-success/10 p-3 text-sm">{done.duplicate ? "Bu fayl kutubxonangizda mavjud." : "Fayl saqlandi."} {done.indexed && "Hujjat bilan suhbatlashish mumkin."} <Link href="/bilimxona" className="font-semibold underline">Kutubxonaga o'tish</Link></p>}
          <Button type="submit" loading={busy} disabled={!file || !storageOk}><Upload className="h-4 w-4" />Yuklash</Button>
        </form>
      </CardContent></Card>
    </>
  );
}
