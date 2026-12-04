"use client";
import { Button } from "@/components/ui/button";
export default function PrintButton(){return <div className="print:hidden"><Button onClick={()=>window.print()}>Chop etish / PDF saqlash</Button></div>;}
