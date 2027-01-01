"use client";
import React,{useState} from "react";
import {Activity,ArrowUpRight,CheckCircle2,ChevronRight,FlaskConical,Gamepad2,Headphones,RefreshCw,Server,Terminal} from "lucide-react";
type Check={label:string;value:string;state:"ok"|"pending"|"bad";detail?:string};
const initial=():Check[]=>[
 {label:"Frontend",value:"Não verificado",state:"pending"},
 {label:"API",value:"Não verificada",state:"pending"},
 {label:"WhatsApp",value:"Não verificado",state:"pending"},
 {label:"Navegador",value:"Não verificado",state:"pending"}];
export default function OwnerLab(){
 const [checks,setChecks]=useState(initial),[busy,setBusy]=useState(false),[updated,setUpdated]=useState("");
 const version=typeof document!=="undefined"?document.querySelector('meta[name="rayssa-version"]')?.getAttribute("content")||"—":"—";
 async function inspect(){
  if(busy)return;setBusy(true);
  const start=performance.now();
  const [release,health]=await Promise.allSettled([
   fetch("/rayssa-version.json",{cache:"no-store",signal:AbortSignal.timeout(7000)}).then(async r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json()}),
   fetch("https://api.rayssamd.shop/api/status",{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(7000)}).then(async r=>{if(!r.ok)throw Error("HTTP "+r.status);return {data:await r.json(),elapsed:Math.round(performance.now()-start)}})
  ]);
  const current=release.status==="fulfilled"&&typeof release.value.version==="string"?release.value.version:null;
  const status=health.status==="fulfilled"?health.value.data:null,apiOnline=status?.api==="online";
  setChecks([
    {label:"Frontend",value:current?(current===version?"Atualizado":"Versão diferente"):"Não confirmado",state:current?(current===version?"ok":"pending"):"bad",detail:current?"Publicação "+current:"Não foi possível consultar a publicação"},
    {label:"API",value:apiOnline?"Online":"Não confirmada",state:apiOnline?"ok":"bad",detail:health.status==="fulfilled"?health.value.elapsed+" ms · resposta HTTP":"Sem resposta válida"},
    {label:"WhatsApp",value:status?.botConnected===true?"Conectado":status?.botConnected===false?"Desconectado":"Não confirmado",state:status?.botConnected===true?"ok":status?.botConnected===false?"bad":"pending",detail:"Estado informado pela API"},
    {label:"Navegador",value:navigator.onLine?"Online":"Offline",state:navigator.onLine?"ok":"bad",detail:navigator.serviceWorker?.controller?"Service worker ativo":"Sem controlador de service worker"}
  ]);
  setUpdated(new Date().toLocaleTimeString("pt-BR"));setBusy(false);
 }
 return <div className="ownerLab">
 <section className="ownerSurface labHero"><span className="labSymbol"><FlaskConical size={26}/></span><div><h2>Ambiente de testes</h2><p>Experimente recursos e acompanhe a qualidade da operação.</p></div><a href="/inicio.html#explore" className="btn primary">Abrir Explorar <ArrowUpRight size={16}/></a></section>
 <section className="ownerSurface"><header className="ownerSurfaceHead"><div><h2>Verificação rápida</h2><p>Consultas somente de leitura.</p></div><button type="button" className="btn ghost" disabled={busy} onClick={inspect}><RefreshCw size={16}/>{busy?"Verificando…":"Verificar agora"}</button></header>
 <div className="labCheckGrid">{checks.map(x=><div key={x.label}><span><Activity size={16}/>{x.label}</span><strong className={x.state}>{x.state==="ok"&&<CheckCircle2 size={16}/>} {x.value}</strong>{x.detail&&<small>{x.detail}</small>}</div>)}</div><div className="labRelease"><span>Versão carregada: <code>{version}</code></span>{updated&&<span role="status">Verificado às {updated}</span>}</div></section>
 <section className="ownerSurface"><header className="ownerSurfaceHead"><div><h2>Qualidade e operação</h2></div></header><div className="ownerQuick labLinks">
 <button className="labLink" type="button" data-go="diagnostics"><Activity size={21}/><span><b>Diagnóstico de comandos</b><small>Cobertura, testes e pendências</small></span><ChevronRight size={17}/></button>
 <button className="labLink" type="button" data-go="overview"><Server size={21}/><span><b>Saúde do servidor</b><small>Memória, CPU e disco</small></span><ChevronRight size={17}/></button>
 <button className="labLink" type="button" data-go="logs"><Terminal size={21}/><span><b>Eventos do bot</b><small>Atividade administrativa</small></span><ChevronRight size={17}/></button>
 <button className="labLink" type="button" data-go="call-player"><Headphones size={21}/><span><b>Player Call</b><small>Controle sincronizado</small></span><ChevronRight size={17}/></button>
 </div></section>
 <section className="ownerSurface"><header className="ownerSurfaceHead"><div><h2>Experimentos públicos</h2><p>Sem enviar mensagens ou alterar dados do bot.</p></div></header><div className="ownerQuick labLinks"><a className="labLink" href="/inicio.html?tool=simulator#explore"><Terminal size={21}/><span><b>Simulador</b><small>Comandos de demonstração</small></span><ArrowUpRight size={17}/></a><a className="labLink" href="/inicio.html?tool=arcade#explore"><Gamepad2 size={21}/><span><b>Arcade</b><small>Jogos e interação</small></span><ArrowUpRight size={17}/></a></div></section>
 </div>
}
