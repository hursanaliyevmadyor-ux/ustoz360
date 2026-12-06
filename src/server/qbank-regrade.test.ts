import {beforeEach,expect,it,vi} from "vitest";
const h=vi.hoisted(()=>{
  const tx={question:{update:vi.fn()},answerOption:{update:vi.fn()},examQuestion:{updateMany:vi.fn(),findUnique:vi.fn(),findMany:vi.fn()},examAttempt:{findMany:vi.fn(),update:vi.fn()}};
  const db={question:{findUnique:vi.fn()},$transaction:(work:(client:typeof tx)=>unknown)=>work(tx)};
  return {tx,db};
});
vi.mock("./db",()=>({db:h.db}));
vi.mock("./audit",()=>({audit:vi.fn()}));
vi.mock("./ranking/data",()=>({invalidateRanking:vi.fn()}));
import {applyReview} from "./qbankreview";
const action={type:"fix" as const,correct:1,explanation:"Kitobdagi misol asosida tekshirildi."};
beforeEach(()=>{
  vi.resetAllMocks();
  h.db.question.findUnique.mockResolvedValue({id:"x",status:"APPROVED",options:[{id:"a"},{id:"b"}]});
});
it("admin tanlamasa avvalgi urinishlarni o‘qimaydi",async()=>{
  await applyReview("admin","x",action);
  expect(h.tx.examAttempt.findMany).not.toHaveBeenCalled();
});
it("variantlar o‘rni almashgan urinishni saqlangan tartib bilan hisoblaydi",async()=>{
  h.tx.examQuestion.findUnique.mockResolvedValue({examId:"exam"});
  h.tx.examQuestion.findMany.mockResolvedValue([{id:"eqx",type:"CHOICE",options:["a","b"],correct:1}]);
  h.tx.examAttempt.findMany.mockResolvedValue([
    {id:"attempt",order:[{q:"eqx",perm:[1,0]}],answers:{eqx:{c:0}},score:0},
    {id:"other",order:[{q:"other"}],answers:{},score:1},
  ]);
  await applyReview("admin","x",{...action,regrade:true});
  expect(h.tx.examAttempt.update.mock.calls).toEqual([[{where:{id:"attempt"},data:{score:1}}]]);
});
