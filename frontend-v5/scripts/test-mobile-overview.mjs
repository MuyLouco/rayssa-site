import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import serverChromium from "@sparticuz/chromium";
import {spawn} from "node:child_process";

const origin="http://127.0.0.1:8773";
const server=spawn("python3",["-m","http.server","8773","--bind","127.0.0.1","--directory","publish"],{stdio:"ignore"});
const browser=await chromium.launch({executablePath:await serverChromium.executablePath(),args:serverChromium.args,headless:true});
const failures=[];
const day=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
const group=(name,remaining,expiresAt)=>({token:name,groupName:name,remaining,expiresAt,memberCount:20});
const first=[group("Grupo seis","6d",day(6)),group("Grupo um","1d",day(1)),group("Grupo hoje","2h",day(0))];
const second=[group("Grupo vencido","7d",day(-1)),group("Grupo oito","8d",day(8)),group("Grupo abreviado","7d",null)];
async function create(width,userAgent){
 const page=await browser.newPage({viewport:{width,height:900},...(userAgent?{userAgent}:{})});
 let rows=first,health="online",groupError=false,posts=0;
 page.on("pageerror",e=>{failures.push(e.message);console.error("PAGE ERROR",e.stack)});
 await page.route("**/*",async r=>{
  const u=new URL(r.request().url());
  if(u.origin===origin)return r.continue();
  if(u.hostname!=="api.rayssamd.shop")return r.abort();
  const headers={"access-control-allow-origin":origin,"access-control-allow-credentials":"true","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type"};
  const method=r.request().method();
  if(method==="OPTIONS")return r.fulfill({status:204,headers});
  if(method==="POST")posts++;
  let d={ok:true},status=200;
  if(u.pathname==="/api/auth/me")d.user={id:1,name:"Luis Teste",email:"teste@example.test"};
  else if(u.pathname==="/api/status"){
   if(health==="unavailable"){status=503;d={ok:false,error:"offline"}}
   else{d.api="online";d.botConnected=health==="online"}
  }else if(u.pathname==="/api/member/subscriptions"){
   if(groupError){status=503;d={ok:false,error:"subscriptions_unavailable",detail:"Grupos indisponíveis"}}
   else d.rents=rows;
  }else if(u.pathname==="/api/member/wallet")d.wallet={balance:10,ledger:[]};
  else if(u.pathname==="/api/member/profile")d.profile={whatsappVerified:true};
  else if(u.pathname==="/api/store/plans")d.plans=[{id:1,label:"30 dias",days:30,price:15}];
  else if(u.pathname==="/api/store/vip-plans"){d.userPlans=[];d.groupPlans=[]}
  else if(u.pathname==="/api/notifications")d.items=[];
  return r.fulfill({status,headers,json:d});
 });
 return {page,setRows:v=>rows=v,setHealth:v=>health=v,setGroupError:v=>groupError=v,posts:()=>posts};
}
const load=async page=>{await page.goto(origin+"/membro.html#overview");await page.getByRole("heading",{name:"Olá, Luis."}).waitFor()};
const overflow=async page=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,"overflow horizontal");
const expiry=async(page,name,label,tone)=>{
 const row=page.locator(".groupRow").filter({hasText:name});
 await row.locator(".groupExpiry").waitFor();
 assert.equal(await row.locator(".groupExpiry").innerText(),label);
 assert(await row.locator(".groupExpiry").evaluate((el,t)=>el.classList.contains(t),tone),name+" state");
 return row.locator(".groupExpiry");
};
const dispatchPrompt=async(page,outcome="accepted")=>{
 await page.evaluate(outcome=>{
  window.__installCalls=0;
  const event=new Event("beforeinstallprompt",{cancelable:true});
  Object.defineProperties(event,{prompt:{value:async()=>{window.__installCalls++}},userChoice:{value:Promise.resolve({outcome})}});
  window.dispatchEvent(event);
 },outcome);
};
try{
 for(const width of [320,390,1440]){
  const {page,setRows,setHealth,setGroupError,posts}=await create(width);
  await load(page);
  await page.locator(".connectionSeal.operational").waitFor();
  assert.equal(await page.locator(".referenceConnection").count(),0);
  const six=await expiry(page,"Grupo seis","Faltam 6 dias","soon");
  await expiry(page,"Grupo um","Falta 1 dia","soon");
  await expiry(page,"Grupo hoje","Vence hoje","soon");
  assert.equal(await six.evaluate(el=>getComputedStyle(el).color),"rgb(245, 194, 125)");
  await overflow(page);
  if(width<761){
   const inside=await page.locator(".mobileDock").evaluate(dock=>{
    const active=dock.querySelector("button.active"),bar=dock.getBoundingClientRect(),button=active.getBoundingClientRect(),style=getComputedStyle(active,":before");
    const y=button.top+parseFloat(style.top);
    return Number.isFinite(y)&&y>=bar.top&&y+parseFloat(style.height)<=bar.bottom&&active.getAttribute("aria-current")==="page";
   });assert(inside,"Indicador ativo fora da barra");
  }
  await page.getByRole("button",{name:"Alternar tema"}).click();
  assert.equal(await six.evaluate(el=>getComputedStyle(el).color),"rgb(128, 80, 14)");
  await overflow(page);
  await page.getByRole("button",{name:"Alternar tema"}).click();
  setRows(second);setHealth("offline");await page.reload();await page.locator(".referenceConnection").getByText("Desconectado",{exact:true}).waitFor();
  assert.equal(await page.locator(".connectionSeal.operational").count(),0);
  const overdue=await expiry(page,"Grupo vencido","Vencido","expired");
  assert.equal(await overdue.evaluate(el=>getComputedStyle(el).color),"rgb(255, 158, 175)");
  await expiry(page,"Grupo oito","Faltam 8 dias","normal");
  await expiry(page,"Grupo abreviado","Faltam 7 dias","soon");
  await page.getByRole("button",{name:"Alternar tema"}).click();
  assert.equal(await overdue.evaluate(el=>getComputedStyle(el).color),"rgb(173, 36, 71)");
  await overflow(page);
  setRows([]);setHealth("unavailable");await page.reload();await page.locator(".referenceConnection").getByText("Não confirmado",{exact:true}).waitFor();
  const empty=page.locator(".groupEmpty");await empty.getByText("Nenhum grupo ativo").waitFor();await empty.getByText(/Escolha um plano/).waitFor();await empty.getByRole("button",{name:"Novo grupo"}).click();await page.getByRole("heading",{name:"Loja",exact:true}).waitFor();
  setGroupError(true);await load(page);await page.getByText("Grupos indisponíveis",{exact:true}).waitFor();assert.equal(await page.locator(".groupEmpty").count(),0);
  assert.equal(posts(),0,"Nenhuma operação de escrita deve ocorrer");
  console.log("OK",width,"vencimentos, cores, conexão, menu, vazio/erro, temas");
  await page.close();
 }
 const {page}=await create(390);
 await load(page);await page.locator(".connectionSeal.operational").waitFor();
 const manifest=await page.request.get(origin+"/manifest.webmanifest");assert(manifest.ok());assert.equal((await manifest.json()).display,"standalone");
 assert((await page.request.get(origin+"/sw.js")).ok());
 assert((await page.request.get(origin+"/rayssa-app-192.png")).ok());
 assert((await page.request.get(origin+"/rayssa-app-512.png")).ok());
 await dispatchPrompt(page,"dismissed");
 await page.getByRole("button",{name:"Instalar app",exact:true}).click();assert.equal(await page.evaluate(()=>window.__installCalls),1);
 await page.locator(".pwaOffer").waitFor({state:"hidden"});
 await page.reload();await page.locator(".connectionSeal.operational").waitFor();await dispatchPrompt(page);
 await page.getByRole("button",{name:"Dispensar instalação"}).click();await page.locator(".pwaOffer").waitFor({state:"hidden"});
 await page.reload();await page.locator(".connectionSeal.operational").waitFor();await dispatchPrompt(page);await page.waitForFunction(()=>localStorage.getItem("rayssa-install-dismissed-v1")==="1");
 assert.equal(await page.locator(".pwaOffer").count(),0);
 await page.evaluate(()=>localStorage.removeItem("rayssa-install-dismissed-v1"));await page.reload();await page.locator(".connectionSeal.operational").waitFor();await dispatchPrompt(page);
 await page.getByRole("button",{name:"Instalar app",exact:true}).click();assert.equal(await page.evaluate(()=>window.__installCalls),1);await page.locator(".pwaOffer").waitFor({state:"hidden"});
 await page.close();
 const ios=await create(390,"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1");
 await load(ios.page);await ios.page.getByRole("button",{name:"Instalar app",exact:true}).click();await ios.page.getByText(/No Safari, toque em Compartilhar/).waitFor();await overflow(ios.page);
 await ios.page.getByRole("button",{name:"Dispensar instalação"}).click();await ios.page.locator(".pwaOffer").waitFor({state:"hidden"});await ios.page.close();
 console.log("OK PWA: manifesto, SW, ícones, evento simulado, dispensa persistente e instrução iOS");
 assert.deepEqual(failures,[]);
}finally{await browser.close();server.kill()}
