import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { assignmentInput,createAssignment,listAssignments } from "@/server/class-assignment";
type Ctx={params:Promise<{id:string}>};
export const GET=(_r:Request,{params}:Ctx)=>handle(async()=>listAssignments((await requireUser()).id,(await params).id));
export const POST=(r:Request,{params}:Ctx)=>handle(async()=>createAssignment((await requireUser()).id,(await params).id,assignmentInput.parse(await r.json())));
