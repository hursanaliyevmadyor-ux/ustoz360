import { describe, expect, it } from "vitest";
import { reportXlsx, reportDocx, reportRows } from "./class-report";
import { extractOfficeText } from "../server/import/officetext";
import { uzToday } from "../server/planlogic";

describe("Sinf hisobotlari",()=>{
  it("Excel eksporti qayta o‘qiladi",()=>{
    const bytes=reportXlsx([["Taxallus","Ball"],["A & B",8]]);
    expect(extractOfficeText("xlsx",bytes)?.pages[0].text).toBe("Taxallus | Ball\nA & B | 8");
  });
  it("Word eksporti matnni saqlaydi",()=>{
    expect(extractOfficeText("docx",reportDocx([["Sinf","7-A"],["Ball",8]]))?.pages[0].text).toContain("Sinf | 7-A");
  });
  it("60 savolga mo‘ljallangan Excel ustunlarini saqlaydi",()=>{
    const row=Array.from({length:62},(_,i)=>`U${i+1}`);
    const parsed=extractOfficeText("xlsx",reportXlsx([row]));
    expect(parsed?.pages[0].text).toBe(row.join(" | "));
  });
  it("davrga mos natijalarni hisoblaydi",()=>{
    const rows=reportRows({name:"7-A",subject:"Matematika",students:[{id:"s",alias:"A"}],assessments:[{id:"a",title:"Test",topic:"Sonlar",kind:"CURRENT",maxScore:10,date:uzToday()}],scores:[{assessmentId:"a",studentId:"s",score:8}]},7);
    expect(rows).toContainEqual(["Sinf o‘rtachasi","80%"]);
  });
});
