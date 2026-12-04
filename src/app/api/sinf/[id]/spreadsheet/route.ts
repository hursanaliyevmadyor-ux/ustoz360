import { requireUser, ApiError } from "@/server/auth";
import { handle } from "@/server/http";
import { classDetail, addStudents, saveScores } from "@/server/sinf";
import { aliasesInput } from "@/server/sinfvalid";
import { extractOfficeText, parseCsv } from "@/server/import/officetext";
type Ctx={params:Promise<{id:string}>};
export const POST=(req:Request,{params}:Ctx)=>handle(async()=>{
  const user=await requireUser(),id=(await params).id;
  const detail=await classDetail(user.id,id);
  const form=await req.formData(), file=form.get("file"), assessmentId=form.get("assessmentId");
  if(!(file instanceof File)||file.size>1_000_000||file.size===0)throw new ApiError(400,"1 MB gacha XLSX yoki CSV fayl tanlang.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  let rows:string[][];
  if(file.name.toLowerCase().endsWith(".xlsx")){
    const parsed=extractOfficeText("xlsx",bytes);
    if(!parsed||parsed.pages.length!==1)throw new ApiError(400,"Bitta varaqli XLSX fayl kiriting.");
    rows=parsed.pages[0].text.split("\n").map(r=>r.split(" | "));
  }else if(file.name.toLowerCase().endsWith(".csv")) rows=parseCsv(new TextDecoder("utf-8",{fatal:true}).decode(bytes).replace(/^\uFEFF/,""));
  else throw new ApiError(400,"XLSX yoki CSV kerak.");
  const header=rows.shift()?.map(x=>x.trim().toLowerCase());
  if(!header||!["taxallus","ism-familiya"].includes(header[0])||(assessmentId&&header[1]!=="ball"))throw new ApiError(400,"Birinchi ustun Ism-familiya, ball yuklashda ikkinchi ustun Ball bo‘lsin.");
  rows=rows.filter(r=>r.some(x=>x.trim()));
  if(!rows.length||rows.length>60)throw new ApiError(400,"1 dan 60 tagacha qator kiriting.");
  if(!assessmentId)return addStudents(user.id,id,aliasesInput.parse({aliases:rows.map(r=>r[0].trim())}).aliases);
  const a=detail.assessments.find(x=>x.id===assessmentId);
  if(!a)throw new ApiError(404,"Baholash topilmadi.");
  const scores:Record<string,number>=Object.create(null);
  for(const row of rows){
    const student=detail.students.find(x=>x.alias.toLowerCase()===row[0].trim().toLowerCase());
    const raw=row[1]?.trim(),score=Number(raw);
    if(!student||!raw||!Number.isFinite(score)||score<0||score>a.maxScore||student.id in scores)throw new ApiError(400,"Taxallus, ball yoki takroriy qatorni tekshiring.");
    scores[student.id]=score;
  }
  return saveScores(user.id,id,a.id,scores);
});
