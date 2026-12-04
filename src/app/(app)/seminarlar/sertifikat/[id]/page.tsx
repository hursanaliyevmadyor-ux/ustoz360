import { notFound } from "next/navigation";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import PrintButton from "./print-button";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const user=await currentUser();
  if (!user) notFound();
  const row=await db.seminarRegistration.findFirst({where:{certificateId:(await params).id,userId:user.id,attendedAt:{not:null}},include:{seminar:true,user:{select:{name:true}}}});
  if(!row) notFound();
  return <main className="mx-auto max-w-3xl space-y-5 py-6">
    <article className="rounded-xl border-4 border-primary p-10 text-center print:border-primary">
      <p className="text-xl font-bold text-primary">USTOZ 360</p>
      <h1 className="my-6 text-4xl font-bold">Qatnashuv sertifikati</h1>
      <p>Ushbu sertifikat</p><p className="my-4 text-2xl font-semibold">{row.user.name ?? "Ishtirokchi"}</p>
      <p>«{row.seminar.title}» seminarida qatnashganini tasdiqlaydi.</p>
      <p className="mt-6">{row.seminar.startsAt.toLocaleDateString("uz-UZ",{timeZone:"Asia/Tashkent"})}</p>
      <p className="mt-6 break-all text-xs">Sertifikat raqami {row.certificateId}</p>
    </article>
    <PrintButton />
  </main>;
}
