import { requireUser, ApiError } from "@/server/auth";
import { handle } from "@/server/http";
import { db } from "@/server/db";
export const POST=(_req:Request,{params}:{params:Promise<{id:string}>})=>handle(async()=>{
  const user=await requireUser();
  const r=await db.seminar.updateMany({where:{id:(await params).id,organizerId:user.id,startsAt:{gt:new Date()},active:true},data:{active:false}});
  if(!r.count)throw new ApiError(409,"Seminar topilmadi yoki allaqachon boshlangan.");
  return {ok:true};
});
