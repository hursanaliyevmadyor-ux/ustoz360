import { z } from "zod";
import { handle } from "@/server/http";
import { readInvitation,submitInvitation } from "@/server/class-assignment";
type Ctx={params:Promise<{token:string}>};
const tokenSchema=z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const nameField=z.string().trim().min(1).max(40).regex(/^[\p{L}\p{M} '’‘ʻʼ.-]+$/u,"Ism va familiyani harflar bilan kiriting.");
const payload=z.object({identity:z.object({firstName:nameField,lastName:nameField}).optional(),answers:z.array(z.array(z.number().int().min(0).max(7)).min(1).max(8)).min(1).max(60)});
export const dynamic="force-dynamic";
export const GET=async(_r:Request,{params}:Ctx)=>{
  const response=await handle(async()=>readInvitation(tokenSchema.parse((await params).token)));
  response.headers.set("Cache-Control","private, no-store");
  response.headers.set("X-Robots-Tag","noindex, nofollow");
  return response;
};
export const POST=(r:Request,{params}:Ctx)=>handle(async()=>{
  const {answers,identity}=payload.parse(await r.json());
  return submitInvitation(tokenSchema.parse((await params).token),answers,identity&&`${identity.firstName} ${identity.lastName}`);
});
