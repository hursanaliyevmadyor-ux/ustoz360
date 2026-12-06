import { beforeEach,expect,it,vi } from "vitest";
const mocks=vi.hoisted(()=>({classroom:vi.fn(),questions:vi.fn()}));
vi.mock("./db",()=>({db:{classroom:{findFirst:mocks.classroom},question:{findMany:mocks.questions}}}));
import {assignmentInput,previewExit} from "./class-assignment";
beforeEach(()=>vi.resetAllMocks());
const question=(id:string,count=4)=>({id,text:"Savol",options:Array.from({length:count},(_,i)=>({text:String(i),isCorrect:i===0}))});
it("boshqa sinf uchun savollarni o‘qimaydi",async()=>{
  mocks.classroom.mockResolvedValue(null);
  await expect(previewExit("u","c","t")).rejects.toThrow("Sinf topilmadi");
  expect(mocks.questions).not.toHaveBeenCalled();
});
it("mos savollar keyingi sahifada bo‘lsa ham uchta savol tanlaydi",async()=>{
  mocks.classroom.mockResolvedValue({id:"c"});
  mocks.questions.mockResolvedValueOnce(Array.from({length:50},(_,i)=>question(String(i),2))).mockResolvedValueOnce(["a","b","c"].map(id=>question(id)));
  expect((await previewExit("u","c","t")).questions.map(q=>q.id)).toEqual(["a","b","c"]);
  expect(mocks.questions.mock.calls[1][0].cursor).toEqual({id:"49"});
});
it("takrorlangan yoki yetishmaydigan tanlovni oddiy mashqqa aylantirmaydi",()=>{
  expect(assignmentInput.safeParse({topicId:"t",exitTicket:true,questionIds:["a","a","c"]}).success).toBe(false);
  expect(assignmentInput.safeParse({topicId:"t",exitTicket:true}).success).toBe(false);
});
