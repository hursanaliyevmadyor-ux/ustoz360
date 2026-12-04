import { requireUser, ApiError } from "@/server/auth";
import { handle } from "@/server/http";
import { db } from "@/server/db";
import { voiceConfig } from "@/server/voice";
import { signRoom } from "@/server/voicelogic";
import { joinUrl } from "@/lib/dars";
import { endsAt } from "@/server/seminars";
export const POST=(req:Request,{params}:{params:Promise<{id:string}>})=>handle(async()=>{
  const user=await requireUser();
  const s=await db.seminar.findFirst({where:{id:(await params).id,organizerId:user.id}});
  if(!s?.roomCode||!s.active) throw new ApiError(404,"Seminar topilmadi.");
  if(endsAt(s).getTime()<=Date.now()) throw new ApiError(409,"Seminar tugagan.");
  const c=voiceConfig();
  if(!c) throw new ApiError(503,"Jonli seminar xizmati ulanmagan.");
  return {hostUrl:joinUrl(new URL(req.url).origin,s.roomCode,s.title,true,s.startsAt.getTime(),{mode:"s",...signRoom(c.authSecret,s.roomCode,"s")})};
});
