import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";
import { db } from "@/server/db";
export const GET=()=>handle(async()=>{await requireUser();return {topics:await db.topic.findMany({where:{questions:{some:{status:"APPROVED",ownerId:null,isDemo:false}}},select:{id:true,name:true},orderBy:{name:"asc"}})};});
