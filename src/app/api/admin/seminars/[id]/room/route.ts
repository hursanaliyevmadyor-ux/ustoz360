import { requireAdmin, ApiError } from "@/server/auth";
import { handle } from "@/server/http";
import { db } from "@/server/db";
import { voiceConfig } from "@/server/voice";
import { signRoom, verifyRoom } from "@/server/voicelogic";
import { newRoomCode, joinUrl } from "@/lib/dars";

export const POST = (req:Request,{params}:{params:Promise<{id:string}>}) => handle(async()=>{
  await requireAdmin();
  const config=voiceConfig();
  if(!config) throw new ApiError(503,"Jonli dars xizmati hali ulanmagan.");
  const {id}=await params;
  const origin=new URL(req.url).origin;
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Seminar" WHERE id = ${id} FOR UPDATE`;
    const s=await tx.seminar.findUnique({where:{id}});
    if(!s) throw new ApiError(404,"Seminar topilmadi.");
    let code:string;
    if(s.link){
      const url=new URL(s.link);
      code=url.pathname.split("/").pop()??"";
      if(url.origin!==origin||!url.pathname.startsWith("/d/")||verifyRoom(config.authSecret,{code,mode:url.searchParams.get("r"),k:url.searchParams.get("k")})!=="guest"||url.searchParams.get("r")!=="s")
        throw new ApiError(409,"Seminarda boshqa qatnashish havolasi bor. Avval tahrirlash orqali uni olib tashlang.");
    }else{
      code=newRoomCode();
      const voice={mode:"s" as const,...signRoom(config.authSecret,code,"s")};
      await tx.seminar.update({where:{id},data:{link:joinUrl(origin,code,s.title,false,s.startsAt.getTime(),voice),place:s.place||"USTOZ 360"}});
    }
    const voice={mode:"s" as const,...signRoom(config.authSecret,code,"s")};
    return {hostUrl:joinUrl(origin,code,s.title,true,s.startsAt.getTime(),voice)};
  });
});
