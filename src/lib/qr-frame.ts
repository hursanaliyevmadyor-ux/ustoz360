import jsQR from "jsqr";
import { cardAnswer } from "./qr-card";

/** Bir kadrdagi kodlarni ketma-ket ajratadi; rasm serverga uzatilmaydi. */
export function readQrFrame(pixels:Uint8ClampedArray,width:number,height:number):Record<string,number>{
  const found:Record<string,number>=Object.create(null);
  function decode(){
    const full=jsQR(pixels,width,height,{inversionAttempts:"dontInvert"});if(full)return {r:full,x:0,y:0};
    for(const [cols,rows] of [[2,1],[1,2],[2,2],[3,3]]){
      const tw=Math.ceil(width/cols*1.25),th=Math.ceil(height/rows*1.25);
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const x=Math.min(width-tw,Math.max(0,Math.floor(i*width/cols-width/cols*.125))),y=Math.min(height-th,Math.max(0,Math.floor(j*height/rows-height/rows*.125)));
        const cw=Math.min(tw,width),ch=Math.min(th,height),ox=Math.max(0,x),oy=Math.max(0,y),crop=new Uint8ClampedArray(cw*ch*4);
        for(let k=0;k<ch;k++)crop.set(pixels.subarray(((oy+k)*width+ox)*4,((oy+k)*width+ox+cw)*4),k*cw*4);
        const r=jsQR(crop,cw,ch,{inversionAttempts:"dontInvert"});if(r)return {r,x:ox,y:oy};
      }
    }
    return null;
  }
  // Katta sinf kadrida avval kichik hududlarni bir martadan tekshiramiz.
  for(const [cols,rows] of [[8,5],[5,4],[10,6]]){
    const cw=Math.min(width,Math.ceil(width/cols*1.25)),ch=Math.min(height,Math.ceil(height/rows*1.25));
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const x=Math.max(0,Math.min(width-cw,Math.floor(i*width/cols-width/cols*.125))),y=Math.max(0,Math.min(height-ch,Math.floor(j*height/rows-height/rows*.125)));
      const crop=new Uint8ClampedArray(cw*ch*4);for(let k=0;k<ch;k++)crop.set(pixels.subarray(((y+k)*width+x)*4,((y+k)*width+x+cw)*4),k*cw*4);
      const r=jsQR(crop,cw,ch,{inversionAttempts:"dontInvert"});if(!r)continue;
      const l=r.location,points=[l.topLeftCorner,l.topRightCorner,l.bottomLeftCorner,l.bottomRightCorner];
      const answer=cardAnswer(points[0],points[1],points[2],points[3]);
      if(/^U360CARD:[a-f0-9]{24}$/.test(r.data)&&answer!==null)found[r.data.slice(9)]=answer;
      const left=Math.max(0,x+Math.floor(Math.min(...points.map(p=>p.x)))-5),top=Math.max(0,y+Math.floor(Math.min(...points.map(p=>p.y)))-5),right=Math.min(width,x+Math.ceil(Math.max(...points.map(p=>p.x)))+5),bottom=Math.min(height,y+Math.ceil(Math.max(...points.map(p=>p.y)))+5);
      if(right>left&&bottom>top)for(let row=top;row<bottom;row++)pixels.fill(255,(row*width+left)*4,(row*width+right)*4);
    }
  }
  for(let i=0;i<60;i++){
    const hit=decode();if(!hit)break;const {r}=hit;
    const l=r.location,p=[l.topLeftCorner,l.topRightCorner,l.bottomLeftCorner,l.bottomRightCorner].map(p=>({x:p.x+hit.x,y:p.y+hit.y}));
    const answer=cardAnswer(p[0],p[1],p[2],p[3]);
    if(/^U360CARD:[a-f0-9]{24}$/.test(r.data)&&answer!==null)found[r.data.slice(9)]=answer;
    const x=Math.max(0,Math.floor(Math.min(...p.map(p=>p.x)))-5),y=Math.max(0,Math.floor(Math.min(...p.map(p=>p.y)))-5);
    const right=Math.min(width,Math.ceil(Math.max(...p.map(p=>p.x)))+5),bottom=Math.min(height,Math.ceil(Math.max(...p.map(p=>p.y)))+5);
    if(right<=x||bottom<=y)break;
    for(let row=y;row<bottom;row++)pixels.fill(255,(row*width+x)*4,(row*width+right)*4);
  }
  return found;
}
