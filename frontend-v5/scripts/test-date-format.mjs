import assert from "node:assert/strict";
import {date,normalizeTimestamp} from "../components/date-format.mjs";
const noon=new Date(2026,11,30,12).getTime();
for(const v of [noon,noon/1000,String(noon),String(noon/1000),new Date(noon).toISOString()]){
 assert.equal(normalizeTimestamp(v),noon);
 assert.equal(date(v),"30/12/2026");
}
for(const v of [null,undefined,0,"0","",false,true,NaN,Infinity,-1,1800000,180000000,"1970-01-21","1970-01-21T08:00:00Z","invalid","2026-02-30","99999999999999999999"]){
 assert.equal(date(v),"—");
}
assert.equal(date("2026-01-06"),"06/01/2026");
assert.equal(date("2024-02-29"),"29/02/2024");
console.log("OK datas: segundos, milissegundos, strings numéricas, ISO, calendário e entradas inválidas");
