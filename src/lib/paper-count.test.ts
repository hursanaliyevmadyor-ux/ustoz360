import {expect,it} from "vitest";
import {questionTally} from "./paper-count";

it("24 o‘quvchi, 22 javob, 2 ta qayd etilmagan",()=>{
  const students=Array.from({length:24},(_,i)=>({code:String(i),alias:String(i),submitted:i<23,answers:i===22?[[]]:[[i%4]]}));
  const tally=questionTally(students,{"22":[0]},0);
  expect(tally.answered).toBe(22);
  expect(tally.counts).toEqual([6,6,5,5]);
  expect(tally.missing).toEqual(["22","23"]);
});
it("eski yakunlangan test va yangi qoralamani ajratadi",()=>{
  const tally=questionTally([{code:"a",alias:"A",submitted:true,answers:null},{code:"b",alias:"B",submitted:false,answers:null}],{a:[0],b:[0]},0);
  expect(tally.unknown).toEqual(["A"]);
  expect(tally.answered).toBe(1);
});
