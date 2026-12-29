export type Data = Record<string, any>;
const origin="https://api.rayssamd.shop";
export class ApiError extends Error { status:number; code:string; constructor(message:string,status:number,code=""){super(message);this.status=status;this.code=code;} }
export async function api(path:string,body?:Data,signal?:AbortSignal):Promise<Data>{
  let r:Response;try{r=await fetch(origin+path,{credentials:path==="/api/status"?"omit":"include",cache:"no-store",signal:signal||AbortSignal.timeout(body===undefined?12000:45000),...(body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});}catch(e){throw new ApiError(body===undefined?"Não foi possível conectar à API.":"A solicitação não foi confirmada. Consulte o saldo ou histórico antes de repetir.",0)}
  let d:Data;try{d=await r.json()}catch{throw new ApiError("A API não retornou uma resposta válida.",r.status)}
  const messages:Record<string,string>={invalid_credentials:"E-mail ou senha incorretos.",email_exists:"Este e-mail já está cadastrado.",weak_password:"A senha não atende aos requisitos.",google_reauth_required:"Confirme sua conta Google novamente.",invalid_current_password:"Senha atual incorreta.",insufficient_balance:"Saldo insuficiente.",account_link_required:"Entre com sua senha para vincular o Google."};
  if(!r.ok||d.ok===false)throw new ApiError(messages[d.error]||d.detail||d.message||(r.status===401?"Sua sessão expirou.":"Não foi possível concluir a solicitação."),r.status,d.error);
  return d;
}
export function deviceId(){try{let v=localStorage.getItem("rayssa_device_id");if(!v){v=crypto.randomUUID().replace(/-/g,"");localStorage.setItem("rayssa_device_id",v)}return v}catch{return ""}}
export const money=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"—";
export const date=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split("-").reverse().join("/"):v&&Number.isFinite(new Date(v as string).getTime())?new Date(v as string).toLocaleDateString("pt-BR"):"—";
export function invite(value:string){try{const url=new URL(value.trim().startsWith("http")?value.trim():"https://"+value.trim());if(url.protocol!=="https:"||url.hostname!=="chat.whatsapp.com"||!/^\/[A-Za-z0-9_-]{10,}$/.test(url.pathname))return "";return "https://chat.whatsapp.com"+url.pathname}catch{return ""}}
