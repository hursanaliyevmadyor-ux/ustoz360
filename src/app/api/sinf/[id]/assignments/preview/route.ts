import { z } from "zod";
import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { previewExit } from "@/server/class-assignment";

export const GET=(request:Request,{params}:{params:Promise<{id:string}>})=>handle(async()=>{
  const user=await requireUser();
  const topic=z.string().min(1).max(100).parse(new URL(request.url).searchParams.get("topic"));
  return previewExit(user.id,(await params).id,topic);
});
