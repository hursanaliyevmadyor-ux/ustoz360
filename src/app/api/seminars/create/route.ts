import { z } from "zod";
import { requireUser, requireVerified, ApiError } from "@/server/auth";
import { handle } from "@/server/http";
import { db } from "@/server/db";
import { voiceConfig } from "@/server/voice";
import { signRoom } from "@/server/voicelogic";
import { newRoomCode, joinUrl } from "@/lib/dars";

const input=z.object({title:z.string().trim().min(3).max(160), startsAt:z.string().datetime({offset:true}).optional(),durationMin:z.number().int().min(15).max(180).default(60)});
export const POST=(req:Request)=>handle(async()=>{
  const user=await requireUser();
  await requireVerified(user.id);
  const body=input.parse(await req.json());
  const config=voiceConfig();
  if(!config) throw new ApiError(503,"Jonli seminar xizmati ulanmagan.");
  const now=Date.now(), startsAt=body.startsAt?new Date(body.startsAt):new Date(now);
  if(body.startsAt&&(startsAt.getTime()<now-60_000||startsAt.getTime()>now+30*86400_000)) throw new ApiError(400,"Boshlanish vaqtini keyingi 30 kun ichida tanlang.");
  const origin=new URL(req.url).origin;
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id} FOR UPDATE`;
    const recent=await tx.seminar.count({where:{organizerId:user.id,createdAt:{gte:new Date(now-86400_000)}}});
    if(recent>=3) throw new ApiError(429,"Bir kunda 3 tagacha seminar yaratish mumkin.");
    const code=newRoomCode(), voice={mode:"s" as const,...signRoom(config.authSecret,code,"s")};
    const seminar=await tx.seminar.create({data:{title:body.title,speaker:user.name,organizerId:user.id,roomCode:code,startsAt,durationMin:body.durationMin,place:"USTOZ 360",link:joinUrl(origin,code,body.title,false,startsAt.getTime(),voice),active:true}});
    return {id:seminar.id,hostUrl:joinUrl(origin,code,body.title,true,startsAt.getTime(),voice)};
  });
});
