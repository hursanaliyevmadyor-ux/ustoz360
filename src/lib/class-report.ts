import { zipSync, strToU8 } from "fflate";
import type { A, Sc, St } from "../server/sinflogic";
import { analyze } from "../server/sinflogic";
import { addDays, uzToday } from "../server/planlogic";

export type ReportSource={name:string;subject:string;students:St[];assessments:A[];scores:Sc[]};
export function reportRows(d:ReportSource,days:number){
  const end=uzToday(), start=addDays(end,1-days);
  const assessments=d.assessments.filter(a=>a.date>=start&&a.date<=end),ids=new Set(assessments.map(a=>a.id));
  const scores=d.scores.filter(s=>ids.has(s.assessmentId));
  const analysis=analyze(d.students,assessments,scores);
  const rows:(string|number)[][]=[["Sinf",d.name],["Fan",d.subject],["Davr",start+" — "+end],["Sinf o‘rtachasi",analysis.classAvg===null?"—":analysis.classAvg+"%"],[],["Sana","Baholash","Mavzu","O‘rtacha (%)","Natijalar"]];
  for(const t of analysis.trend)rows.push([t.date,t.title,t.topic,t.avg??"—",t.n]);
  rows.push([],["Mavzu","O‘rtacha (%)","Natijalar"]);
  for(const t of analysis.topics)rows.push([t.topic,t.avg??"—",t.n]);
  rows.push([],["Taxallus","O‘rtacha (%)","Natijalar"]);
  for(const s of analysis.students)rows.push([s.alias,s.avg??"—",s.n]);
  return rows;
}
const xml=(s:string|number)=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns="http://schemas.openxmlformats.org/";
function pack(files:Record<string,string>){return zipSync(Object.fromEntries(Object.entries(files).map(([name,data])=>[name,strToU8(header+data)])));}
const rel=(target:string)=>`<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="${target}"/></Relationships>`;
const content=(parts:string)=>`<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${parts}</Types>`;
export function reportXlsx(rows:(string|number)[][]){
  const column=(i:number)=>{let s="";for(let n=i+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
  const sheet=rows.map((r,i)=>`<row r="${i+1}">${r.map((v,j)=>{const coordinate=column(j)+(i+1);return typeof v==="number"?`<c r="${coordinate}"><v>${v}</v></c>`:`<c r="${coordinate}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;}).join("")}</row>`).join("");
  return pack({"[Content_Types].xml":content('<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'),"_rels/.rels":rel("xl/workbook.xml"),"xl/workbook.xml":`<workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"><sheets><sheet name="Hisobot" sheetId="1" r:id="rId1"/></sheets></workbook>`,"xl/_rels/workbook.xml.rels":`<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,"xl/worksheets/sheet1.xml":`<worksheet xmlns="${ns}spreadsheetml/2006/main"><cols><col min="1" max="5" width="25" customWidth="1"/></cols><sheetData>${sheet}</sheetData></worksheet>`});
}
export function reportDocx(rows:(string|number)[][]){
  const paragraphs=rows.map(r=>`<w:p><w:r><w:t xml:space="preserve">${xml(r.join(" | "))}</w:t></w:r></w:p>`).join("");
  return pack({"[Content_Types].xml":content('<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'),"_rels/.rels":rel("word/document.xml"),"word/document.xml":`<w:document xmlns:w="${ns}wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`});
}
