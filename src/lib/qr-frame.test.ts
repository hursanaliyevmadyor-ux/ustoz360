import { describe,it,expect } from "vitest";
import qrcode from "qrcode-generator";
import { cardPayload } from "./qr-card";
import { readQrFrame } from "./qr-frame";
describe("Bir kadrda bir nechta QR",()=>{
  it("40 ta kartochkani to‘rt yo‘nalishda o‘qiydi",()=>{
    const w=1920,h=1080,pixels=new Uint8ClampedArray(w*h*4).fill(255),expected:Record<string,number>={};
    for(let i=0;i<40;i++){
      const code=i.toString(16).padStart(24,"0"),turn=i%4,qr=qrcode(0,"M");qr.addData(cardPayload(code));qr.make();
      const n=qr.getModuleCount(),size=5,ox=(i%8)*240+30,oy=Math.floor(i/8)*216+25;expected[code]=turn;
      for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x)){
        const [a,b]=turn===0?[x,y]:turn===1?[y,n-1-x]:turn===2?[n-1-x,n-1-y]:[n-1-y,x];
        for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++){const p=((oy+b*size+dy)*w+ox+a*size+dx)*4;pixels[p]=pixels[p+1]=pixels[p+2]=0;}
      }
    }
    expect({...readQrFrame(pixels,w,h)}).toEqual(expected);
  },30000);
  it("ikkita boshqa yo‘nalishdagi kartochkani o‘qiydi",()=>{
    const w=640,h=360,pixels=new Uint8ClampedArray(w*h*4).fill(255);
    function draw(code:string,ox:number,oy:number,turn:number){const qr=qrcode(0,"M");qr.addData(cardPayload(code));qr.make();const n=qr.getModuleCount(),size=6;
      for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x)){let a=x,b=y;if(turn===1){a=y;b=n-1-x;}for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++){const i=((oy+b*size+dy)*w+ox+a*size+dx)*4;pixels[i]=pixels[i+1]=pixels[i+2]=0;}}}
    const a="a".repeat(24),b="b".repeat(24);draw(a,40,40,0);draw(b,340,50,1);
    expect({...readQrFrame(pixels,w,h)}).toEqual({[a]:0,[b]:1});
  });
});
