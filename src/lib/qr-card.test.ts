import { describe,it,expect } from "vitest";
import { cardAnswer } from "./qr-card";
describe("QR kartochka yo‘nalishi",()=>{
  const points=[{x:0,y:0},{x:100,y:0},{x:0,y:100},{x:100,y:100}] as const;
  it("A, B, C, D burilishlarini ajratadi",()=>{
    for(let n=0;n<4;n++){
      const angle=-n*Math.PI/2;
      const p=points.map(({x,y})=>({x:x*Math.cos(angle)-y*Math.sin(angle),y:x*Math.sin(angle)+y*Math.cos(angle)}));
      expect(cardAnswer(p[0],p[1],p[2],p[3])).toBe(n);
    }
  });
  it("qiya kartochkani rad etadi",()=>expect(cardAnswer({x:0,y:0},{x:71,y:71},{x:-71,y:71},{x:0,y:142})).toBeNull());
});
