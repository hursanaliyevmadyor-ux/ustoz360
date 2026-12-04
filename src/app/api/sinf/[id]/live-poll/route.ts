import { z } from "zod";
import { requireUser, ApiError } from "@/server/auth";
import { handle } from "@/server/http";
import { db } from "@/server/db";
import { uzToday } from "@/server/planlogic";
const schema=z.object({title:z.string().trim().min(1).max(80),topic:z.string().trim().min(1).max(80),scores:z.array(z.object({studentId:z.string().min(1).max(100),score:z.number().int().min(0).max(1)})).min(1).max(60)});
export const POST=(req:Request,{params}:{params:Promise<{id:string}>})=>handle(async()=>{
  const user=await requireUser(),classId=(await params).id,body=schema.parse(await req.json());
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Classroom" WHERE id=${classId} AND "userId"=${user.id} FOR UPDATE`;
    const c=await tx.classroom.findFirst({where:{id:classId,userId:user.id},include:{students:{select:{id:true}}}});
    if(!c)throw new ApiError(404,"Sinf topilmadi.");
    const ids=new Set(c.students.map(s=>s.id));
    if(body.scores.some(s=>!ids.has(s.studentId))||new Set(body.scores.map(s=>s.studentId)).size!==body.scores.length)throw new ApiError(400,"O‘quvchilarni tekshiring.");
    if(await tx.assessment.count({where:{classId}})>=60)throw new ApiError(409,"Baholashlar chegarasi to‘ldi.");
    const a=await tx.assessment.create({data:{classId,title:body.title,topic:body.topic,maxScore:1,date:new Date(uzToday()+"T00:00:00Z"),scores:{create:body.scores}}});
    return {id:a.id};
  });
});
