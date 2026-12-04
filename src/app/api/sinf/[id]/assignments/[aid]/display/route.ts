import { z } from "zod";
import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { displayPaper } from "@/server/class-assignment";
type Ctx={params:Promise<{id:string;aid:string}>};
export const dynamic="force-dynamic";
export const GET=(_r:Request,{params}:Ctx)=>handle(async()=>{const p=await params;return displayPaper((await requireUser()).id,p.id,p.aid);});
export const POST=(r:Request,{params}:Ctx)=>handle(async()=>{const p=await params;const {index}=z.object({index:z.number().int().min(0).max(59)}).parse(await r.json());return displayPaper((await requireUser()).id,p.id,p.aid,index);});
