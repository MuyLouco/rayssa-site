"use client";
import React,{useEffect,useRef,useState} from "react";
import {Headphones,Pause,Play,RotateCcw,RotateCw,Square,RefreshCw} from "lucide-react";

type Call={token:string;groupName:string;title:string;status:string;durationMs:number;positionMs:number;canPause:boolean;canResume:boolean;canSeek:boolean;canStop:boolean;updatedAt:number};
type OwnerControl=(action:string,args?:Record<string,unknown>)=>Promise<any>;
const statuses:Record<string,string>={waiting_peer:"Aguardando participante",playing:"Tocando",paused:"Pausada",stopping:"Encerrando",error:"Erro no transporte"};
const time=(ms:number)=>{const s=Math.max(0,Math.floor((Number.isFinite(ms)?ms:0)/1000));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")};
const invoke=(action:string,args?:Record<string,unknown>)=>{
 const owner=(window as Window&{RayssaOwnerControl?:OwnerControl}).RayssaOwnerControl;
 if(!owner)throw new Error("Painel ainda não está conectado.");
 return owner(action,args);
};
const valid=(v:any):v is Call=>v&&typeof v.token==="string"&&typeof v.title==="string"&&typeof v.groupName==="string"&&Number.isFinite(v.positionMs)&&Number.isFinite(v.durationMs);
export default function CallPlayer(){
 const [calls,setCalls]=useState<Call[]>([]),[error,setError]=useState(""),[ready,setReady]=useState(false),[busy,setBusy]=useState(false);
 const active=useRef(false),inFlight=useRef(false);
 async function refresh(){
  if(!active.current||inFlight.current)return;
  inFlight.current=true;setBusy(true);
  try{
   const d=await invoke("call.player.list");
   if(!Array.isArray(d.calls)||!d.calls.every(valid))throw new Error("O bot ainda não disponibilizou um relatório válido do player.");
   setCalls(d.calls);setReady(true);setError("");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível atualizar o player.")}finally{inFlight.current=false;setBusy(false)}
 }
 useEffect(()=>{
  const view=document.querySelector('[data-view="call-player"]'),panel=document.getElementById("panelView");
  if(!view||!panel)return;
  const sync=()=>{const next=view.classList.contains("active")&&!panel.classList.contains("hidden")&&!document.hidden;const opening=next&&!active.current;active.current=next;if(opening)refresh()};
  const observer=new MutationObserver(sync);observer.observe(view,{attributes:true,attributeFilter:["class"]});observer.observe(panel,{attributes:true,attributeFilter:["class"]});
  document.addEventListener("visibilitychange",sync);sync();
  const timer=setInterval(()=>{if(active.current)refresh()},5000);
  return()=>{active.current=false;observer.disconnect();clearInterval(timer);document.removeEventListener("visibilitychange",sync)};
 },[]);
 async function control(call:Call,action:string,seconds?:number){
  if(!active.current||inFlight.current||error)return;
  if(action==="stop"&&!window.confirm("Encerrar a call de "+call.groupName+"?"))return;
  inFlight.current=true;setBusy(true);
  try{
   const d=await invoke("call.player.control",{token:call.token,action,...(seconds!==undefined?{seconds}:{} )});
   if(action==="stop"&&d.stopped===true)setCalls(prev=>prev.filter(c=>c.token!==call.token));
   else if(valid(d.call))setCalls(prev=>prev.map(c=>c.token===call.token?d.call:c));
   else throw new Error("O bot não confirmou o controle.");
   setError("");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível controlar a call.")}finally{inFlight.current=false;setBusy(false)}
 }
 return <section className="ownerSurface callPlayerSurface">
  <header className="ownerSurfaceHead"><div><h2>Reprodução em tempo real</h2><p>Áudio na chamada do WhatsApp · atualizado a cada 5 segundos</p></div><button className="btn ghost" type="button" aria-label="Atualizar player" onClick={refresh} disabled={busy}><RefreshCw size={17}/></button></header>
  {error&&<div className="callPlayerWarning" role="alert">{error} {ready?"A última posição exibida pode estar desatualizada.":""}</div>}
  {!ready&&!error&&<div className="emptyState" role="status">Consultando o player…</div>}
  {ready&&!calls.length&&!error&&<div className="callPlayerEmpty"><Headphones size={30}/><h3>Nenhuma call de áudio ativa</h3><p>Responda a um áudio autorizado no grupo com <code>#playcall</code>. O player aparecerá aqui automaticamente.</p></div>}
  {calls.map(call=>{
   const pos=Math.max(0,Math.min(call.durationMs,call.positionMs)),disabled=busy||Boolean(error);
   return <article className="callPlayerCard" key={call.token}>
    <div className="callPlayerTop"><span className="callPlayerArtwork"><Headphones size={28}/></span><div><small>{call.groupName}</small><h3>{call.title}</h3><span className={"callPlayerStatus "+call.status}><i/>{statuses[call.status]||"Indisponível"}</span></div></div>
    <div className="callPlayerTimeline"><progress value={pos} max={Math.max(1,call.durationMs)} aria-label="Posição da faixa"/><div><span>{time(pos)}</span><span>{time(call.durationMs)}</span></div></div>
    <div className="callPlayerControls">
     <button type="button" className="callPlayerControl" aria-label="Voltar 10 segundos" disabled={disabled||!call.canSeek} onClick={()=>control(call,"skip",-10)}><RotateCcw size={20}/><small>10 s</small></button>
     {call.status==="paused"?<button type="button" className="callPlayerMain" aria-label="Retomar áudio" disabled={disabled||!call.canResume} onClick={()=>control(call,"resume")}><Play size={24} fill="currentColor"/></button>:<button type="button" className="callPlayerMain" aria-label="Pausar áudio" disabled={disabled||!call.canPause} onClick={()=>control(call,"pause")}><Pause size={24} fill="currentColor"/></button>}
     <button type="button" className="callPlayerControl" aria-label="Avançar 10 segundos" disabled={disabled||!call.canSeek} onClick={()=>control(call,"skip",10)}><RotateCw size={20}/><small>10 s</small></button>
     <button type="button" className="callPlayerControl callPlayerStop" aria-label="Encerrar call" disabled={disabled||!call.canStop} onClick={()=>control(call,"stop")}><Square size={18} fill="currentColor"/><small>Encerrar</small></button>
    </div>
   </article>
  })}
  <p className="callPlayerNote">O comando <code>#playercall</code> no WhatsApp controla a mesma call. O áudio não é reproduzido no navegador.</p>
 </section>
}
