import assert from "node:assert/strict";
import {rentExpiry} from "../components/rent-expiry.ts";

const now=new Date(2030,0,10,12,0).getTime();
const date=(days,hour=12)=>new Date(2030,0,10+days,hour,0).getTime();
const cases=[
 [{remaining:"6d"},"Faltam 6 dias","soon",6],
 [{remaining:"1 dia"},"Falta 1 dia","soon",1],
 [{remaining:"7d 2h"},"Faltam 7 dias","soon",7],
 [{remaining:"8 dias"},"Faltam 8 dias","normal",8],
 [{remaining:"0d"},"Vence hoje","soon",0],
 [{remaining:"3h"},"Vence hoje","soon",0],
 [{remaining:"0 min"},"Vence hoje","soon",0],
 [{remaining:"vencido"},"Vencido","expired",-1],
 [{remaining:"-2d"},"Vencido","expired",-1],
 [{expiresAt:date(-1),remaining:"7d"},"Vencido","expired",-1],
 [{expiresAt:date(0,11)},"Vencido","expired",-1],
 [{expiresAt:date(0,23)},"Vence hoje","soon",0],
 [{expiresAt:date(1,1)},"Falta 1 dia","soon",1],
 [{expiresAt:"2030-01-16",remaining:"99d"},"Faltam 6 dias","soon",6],
 [{expiresAt:"2030-01-10"},"Vence hoje","soon",0],
 [{expiresAt:"2030-01-09"},"Vencido","expired",-1],
 [{expiresAt:String(date(6))},"Faltam 6 dias","soon",6],
 [{expiresAt:date(6)/1000},"Faltam 6 dias","soon",6],
 [{expiresAt:String(date(-1)/1000)},"Vencido","expired",-1],
 [{infinite:true,expiresAt:date(-1)},"Sem vencimento","normal",null],
 [{expiresAt:"2030-02-31",remaining:"2 dias"},"Faltam 2 dias","soon",2],
 [{expiresAt:"inválido"},"Prazo não informado","unknown",null],
 [{},"Prazo não informado","unknown",null]
];
for(const [group,label,tone,days] of cases)assert.deepEqual(rentExpiry(group,now),{label,tone,days},JSON.stringify(group));
console.log("OK",cases.length,"cenários de vencimento");
