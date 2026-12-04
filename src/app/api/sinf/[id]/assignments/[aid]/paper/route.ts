import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { paperAssignment, paperInput, savePaper } from "@/server/class-assignment";
type Ctx={params:Promise<{id:string;aid:string}>};
export const dynamic="force-dynamic";
export const GET=(_r:Request,{params}:Ctx)=>handle(async()=>{const p=await params;return paperAssignment((await requireUser()).id,p.id,p.aid);});
export const POST=(r:Request,{params}:Ctx)=>handle(async()=>{const p=await params;return savePaper((await requireUser()).id,p.id,p.aid,paperInput.parse(await r.json()).rows);});
