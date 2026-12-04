import { beforeEach, describe, expect, it, vi } from "vitest";
const h=vi.hoisted(()=>({
  seminar: {id:"s",active:true,startsAt:new Date(Date.now()+60_000),durationMin:60,capacity:1},
  existing: null as object|null,
  count:0,
  create:vi.fn(),remove:vi.fn(),update:vi.fn(),
}));
vi.mock("./db",()=> {
  const tx={
    $queryRaw:vi.fn(),
    seminar:{findUnique:async()=>h.seminar},
    seminarRegistration:{findUnique:async()=>h.existing,count:async()=>h.count,create:h.create,delete:h.remove,updateMany:h.update}
  };
  return {db:{...tx,$transaction:async(fn:(client:typeof tx)=>unknown)=>fn(tx)}};
});
import { registerSeminar, confirmAttendance } from "./seminars";
beforeEach(()=>{h.seminar.startsAt=new Date(Date.now()+60_000);h.existing=null;h.count=0;vi.clearAllMocks();});
describe("seminar registration",()=>{
  it("reserves one seat and rejects a full seminar",async()=>{
    await expect(registerSeminar("s","u",false)).resolves.toEqual({registered:true});
    expect(h.create).toHaveBeenCalledOnce();
    h.count=1;
    await expect(registerSeminar("s","v",false)).rejects.toMatchObject({status:409});
  });
  it("repeated registration is idempotent and cancellation releases a seat",async()=>{
    h.existing={userId:"u"};
    await registerSeminar("s","u",false);
    expect(h.create).not.toHaveBeenCalled();
    await expect(registerSeminar("s","u",true)).resolves.toEqual({registered:false});
    expect(h.remove).toHaveBeenCalledOnce();
  });
  it("prevents late registration and attendance confirmation before the end",async()=>{
    h.seminar.startsAt=new Date(Date.now()-1000);
    await expect(registerSeminar("s","u",false)).rejects.toMatchObject({status:409});
    await expect(confirmAttendance("s","u")).rejects.toMatchObject({status:409});
    expect(h.update).not.toHaveBeenCalled();
  });
});
