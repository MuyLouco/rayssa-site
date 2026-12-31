import type {Data} from "./api";

type Tone="normal"|"soon"|"expired"|"unknown";
export type RentExpiry={label:string;days:number|null;tone:Tone};
const DAY=86400000;
const dayIndex=(d:Date)=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY;
const expired:RentExpiry={label:"Vencido",days:-1,tone:"expired"};
const unknown:RentExpiry={label:"Prazo não informado",days:null,tone:"unknown"};
const fromDays=(days:number):RentExpiry=>days<0?expired:days===0?{label:"Vence hoje",days,tone:"soon"}:{label:days===1?"Falta 1 dia":`Faltam ${days} dias`,days,tone:days<=7?"soon":"normal"};

/** Use the expiry date when present; the API's compact remaining string is a fallback. */
export function rentExpiry(g:Data,now=Date.now()):RentExpiry{
 const raw=String(g.remaining??"").trim().toLowerCase();
 const status=String(g.status??"").trim().toLowerCase();
 if(g.infinite===true||status==="infinite"||/^(?:infinito|ilimitado|sem vencimento|sem prazo)$/.test(raw))return {label:"Sem vencimento",days:null,tone:"normal"};
 if(/^(?:expired|vencid[oa]|expirad[oa])$/.test(status)||/^(?:vencid[oa]|expirad[oa]|-\d)/.test(raw))return expired;
 const today=dayIndex(new Date(now));
 const value=g.expiresAt;
 // Date-only values represent a calendar date, not midnight UTC.
 if(typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)){
  const [y,m,d]=value.split("-").map(Number),date=new Date(Date.UTC(y,m-1,d));
  if(date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d)return fromDays(date.getTime()/DAY-today);
 }else if(typeof value==="number"&&value>0||typeof value==="string"&&value.trim()&&value!=="0"){
  const stamp=typeof value==="string"&&/^\d+$/.test(value)?Number(value):value;
  const end=new Date(stamp),ms=end.getTime();
  if(Number.isFinite(ms)&&ms>0)return ms<=now?expired:fromDays(dayIndex(end)-today);
 }
 const short=raw.replace(/^faltam?\s+/,"");
 if(short==="vence hoje")return fromDays(0);
 const days=short.match(/^(\d+)\s*d(?:ias?)?\b/);
 if(days)return fromDays(Number(days[1]));
 if(/^\d+\s*(?:h(?:oras?)?|m(?:in(?:utos?)?)?|s(?:egundos?)?)\b/.test(short))return fromDays(0);
 return unknown;
}
