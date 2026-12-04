export const LETTERS=["A","B","C","D"] as const;
type Point={x:number;y:number};
/** QR ning asl yuqori qirrasi qaysi tomonga burilganini aniqlaydi. */
export function cardAnswer(topLeft:Point,topRight:Point,bottomLeft:Point,bottomRight:Point):number|null{
  const dx=(topLeft.x+topRight.x-bottomLeft.x-bottomRight.x)/2;
  const dy=(topLeft.y+topRight.y-bottomLeft.y-bottomRight.y)/2;
  if(Math.hypot(dx,dy)<10)return null;
  const turns=Math.atan2(dx,-dy)/(Math.PI/2),nearest=Math.round(turns);
  if(Math.abs(turns-nearest)>1/3)return null;
  return (4-nearest+4)%4;
}
export const cardPayload=(code:string)=>`U360CARD:${code}`;
