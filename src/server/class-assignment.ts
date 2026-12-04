import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { ApiError } from "./auth";
import { db } from "./db";
import { tasksetData, taskProblems } from "./docsvalid";
import { uzToday } from "./planlogic";

const choice = z.object({text:z.string().trim().min(1).max(1500),options:z.array(z.string().trim().min(1).max(300)).min(2).max(8),correct:z.array(z.number().int().min(0).max(7)).min(1).max(8)})
  .refine(q=>q.correct.every(i=>i<q.options.length)&&new Set(q.correct).size===q.correct.length&&new Set(q.options).size===q.options.length);
export const assignmentInput=z.union([z.object({docId:z.string().min(1).max(100)}),z.object({topicId:z.string().min(1).max(100)})]);
const questionsSchema=z.array(choice).min(1).max(60);
const cardCode=(id:string)=>createHash("sha256").update(id).digest("hex").slice(0,24);
export async function paperAssignment(userId:string,classId:string,id:string){
  const a=await db.classAssignment.findFirst({where:{id,assessment:{classId,classroom:{userId}}},include:{assessment:{select:{title:true}},invites:{include:{student:{select:{alias:true}}},orderBy:{studentId:"asc"}}}});
  if(!a)throw new ApiError(404,"Topshiriq topilmadi.");
  const questions=questionsSchema.parse(a.questions);
  return {title:a.assessment.title,expiresAt:a.expiresAt,paperQuestion:a.paperQuestion,compatible:questions.every(q=>q.options.length===4&&q.correct.length===1),questions,students:a.invites.map(i=>({code:cardCode(i.id),alias:i.respondentName??i.student.alias,submitted:!!i.submittedAt,answers:i.answers}))};
}
export async function displayPaper(userId:string,classId:string,id:string,index?:number){
  const a=await db.classAssignment.findFirst({where:{id,assessment:{classId,classroom:{userId}}},select:{id:true,questions:true,paperQuestion:true}});
  if(!a)throw new ApiError(404,"Topshiriq topilmadi.");
  const qs=questionsSchema.parse(a.questions),n=index??a.paperQuestion;
  if(n<0||n>=qs.length)throw new ApiError(400,"Savol topilmadi.");
  if(index!==undefined)await db.classAssignment.update({where:{id:a.id},data:{paperQuestion:n}});
  return {index:n,total:qs.length,text:qs[n].text,options:qs[n].options};
}
export const paperInput=z.object({rows:z.array(z.object({code:z.string().regex(/^[a-f0-9]{24}$/),answers:z.array(z.number().int().min(-1).max(3)).min(1).max(60)})).min(1).max(60)});
export async function savePaper(userId:string,classId:string,id:string,rows:z.infer<typeof paperInput>["rows"]){
  return db.$transaction(async tx=>{
    const a=await tx.classAssignment.findFirst({where:{id,assessment:{classId,classroom:{userId}}},include:{invites:true}});
    if(!a||a.expiresAt<=new Date())throw new ApiError(404,"Topshiriq topilmadi yoki muddati tugagan.");
    const qs=questionsSchema.parse(a.questions);
    if(!qs.every(q=>q.options.length===4&&q.correct.length===1))throw new ApiError(400,"QR kartochka uchun A, B, C, D va bitta to‘g‘ri javob kerak.");
    if(new Set(rows.map(r=>r.code)).size!==rows.length)throw new ApiError(400,"Takroriy kartochka.");
    for(const r of rows){
      const i=a.invites.find(i=>cardCode(i.id)===r.code);
      if(!i||r.answers.length!==qs.length||r.answers.every(n=>n<0))throw new ApiError(400,"Kartochka yoki javoblar noto‘g‘ri.");
      const answers=r.answers.map(n=>n<0?[]:[n]);
      const claim=await tx.classAssignmentInvite.updateMany({where:{id:i.id,submittedAt:null},data:{submittedAt:new Date(),answers}});
      if(!claim.count)throw new ApiError(409,"O‘quvchi avval javob yuborgan. Sahifani yangilang.");
      const score=gradeChoices(qs,answers);
      await tx.assessmentScore.upsert({where:{assessmentId_studentId:{assessmentId:a.assessmentId,studentId:i.studentId}},create:{assessmentId:a.assessmentId,studentId:i.studentId,score},update:{score}});
    }
    return {saved:rows.length};
  });
}
export function gradeChoices(questions:z.infer<typeof questionsSchema>,answers:number[][]) {
  return questions.reduce((sum,q,i)=>sum+Number(answers[i]?.length===q.correct.length&&new Set(answers[i]).size===q.correct.length&&answers[i].every(x=>q.correct.includes(x))),0);
}
export async function listAssignments(userId:string,classId:string) {
  if(!await db.classroom.findFirst({where:{id:classId,userId},select:{id:true}}))throw new ApiError(404,"Sinf topilmadi.");
  const rows=await db.classAssignment.findMany({where:{assessment:{classId}},include:{assessment:{select:{title:true,maxScore:true}},invites:{include:{student:{select:{alias:true}}}}},orderBy:{createdAt:"desc"}});
  return {assignments:rows.map(({questions:_questions,...r})=>({...r,invites:r.invites.map(i=>({id:i.id,alias:i.student.alias,submitted:!!i.submittedAt}))}))};
}
export async function createAssignment(userId:string,classId:string,source:z.infer<typeof assignmentInput>) {
  let title:string,topic:string,raw:unknown;
  if("docId" in source){
    const doc=await db.teacherDoc.findFirst({where:{id:source.docId,userId,kind:"taskset",status:"SAVED"}});
    if(!doc)throw new ApiError(404,"Saqlangan test topilmadi.");
    const data=tasksetData.parse(doc.data);
    const approved=data.items.filter(q=>q.approved);
    if(approved.some(q=>!["single","multi"].includes(q.type)||taskProblems(q).length))throw new ApiError(400,"Avtomatik baholash uchun faqat tasdiqlangan variantli savollarni tanlang.");
    title=doc.title;topic=data.params.topic||doc.title;raw=approved.map(q=>({text:q.text,options:q.options,correct:q.correct}));
  }else{
    const t=await db.topic.findUnique({where:{id:source.topicId},select:{name:true}});
    if(!t)throw new ApiError(404,"Mavzu topilmadi.");
    const rows=await db.question.findMany({where:{topicId:source.topicId,status:"APPROVED",ownerId:null,isDemo:false},take:20,include:{options:{orderBy:{position:"asc"}}}});
    title=t.name+" — mashq";topic=t.name;raw=rows.map(q=>({text:q.text,options:q.options.map(o=>o.text),correct:q.options.flatMap((o,i)=>o.isCorrect?[i]:[])})).filter(q=>choice.safeParse(q).success).slice(0,10);
  }
  const parsed=questionsSchema.safeParse(raw);
  if(!parsed.success)throw new ApiError(400,"Tasdiqlangan to‘liq variantli savollar kerak.");
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Classroom" WHERE id=${classId} AND "userId"=${userId} FOR UPDATE`;
    const c=await tx.classroom.findFirst({where:{id:classId,userId},include:{students:{select:{id:true}}}});
    if(!c)throw new ApiError(404,"Sinf topilmadi.");
    if(!c.students.length)throw new ApiError(409,"Avval o‘quvchilarni qo‘shing.");
    if(await tx.assessment.count({where:{classId}})>=60)throw new ApiError(409,"Baholashlar chegarasi to‘ldi.");
    const a=await tx.assessment.create({data:{classId,title:title.slice(0,80),topic:topic.slice(0,80),maxScore:parsed.data.length,date:new Date(uzToday()+"T00:00:00Z")}});
    const item=await tx.classAssignment.create({data:{assessmentId:a.id,questions:parsed.data,expiresAt:new Date(Date.now()+7*86400_000),invites:{create:c.students.map(s=>({id:randomBytes(24).toString("base64url"),studentId:s.id}))}}});
    return {id:item.id};
  });
}
export async function readInvitation(token:string) {
  const i=await db.classAssignmentInvite.findUnique({where:{id:token},include:{assignment:{include:{assessment:{select:{title:true,classroom:{select:{name:true}}}}}}}});
  if(!i||i.assignment.expiresAt<=new Date())throw new ApiError(404,"Topshiriq muddati tugagan yoki havola xato.");
  return {className:i.assignment.assessment.classroom.name,title:i.assignment.assessment.title,submitted:!!i.submittedAt,questions:i.submittedAt?[]:questionsSchema.parse(i.assignment.questions).map(({text,options,correct})=>({text,options,multi:correct.length>1}))};
}
export async function submitInvitation(token:string,answers:number[][],respondentName?:string) {
  return db.$transaction(async tx=>{
    const i=await tx.classAssignmentInvite.findUnique({where:{id:token},include:{assignment:{include:{assessment:true}}}});
    if(!i||i.assignment.expiresAt<=new Date())throw new ApiError(404,"Topshiriq muddati tugagan yoki havola xato.");
    const qs=questionsSchema.parse(i.assignment.questions);
    if(answers.length!==qs.length||answers.some((a,n)=>!a.length||a.some(x=>x>=qs[n].options.length)))throw new ApiError(400,"Har bir savolga javob bering.");
    const claim=await tx.classAssignmentInvite.updateMany({where:{id:token,submittedAt:null},data:{submittedAt:new Date(),answers,respondentName}});
    if(!claim.count)throw new ApiError(409,"Topshiriq avval yakunlangan.");
    const score=gradeChoices(qs,answers);
    await tx.assessmentScore.upsert({where:{assessmentId_studentId:{assessmentId:i.assignment.assessmentId,studentId:i.studentId}},create:{assessmentId:i.assignment.assessmentId,studentId:i.studentId,score},update:{score}});
    return {score,total:qs.length};
  });
}
