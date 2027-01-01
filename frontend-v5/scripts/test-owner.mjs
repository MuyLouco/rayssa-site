import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import serverChromium from "@sparticuz/chromium";
import {spawn} from "node:child_process";
const origin="http://127.0.0.1:8776";
const server=spawn("python3",["-m","http.server","8776","--bind","127.0.0.1","--directory","publish"],{stdio:"ignore"});
const browser=await chromium.launch({executablePath:await serverChromium.executablePath(),args:serverChromium.args,headless:true});
const errors=[];
const groups=[{name:"Grupo de teste",participants:12,token:"group-a"},{name:"Outro grupo",participants:3,token:"group-b"}];
const rent={token:"rent-a",groupName:"Grupo de teste",type:"client",client:"5511000000000",remaining:"18 dias",status:"active",expiresAt:Date.now()+86400000};
const dashboard={ok:true,accounts:{total:14,activeSessions:3},rent:{total:2,clients:1,owner:1},notifications:{subscriptions:3},commerce:{orders:9,paid:7,pendingTopups:1,wallets:4,walletTotal:48.5},host:{memory:{percent:42,used:1024,total:2048,processRss:1234},load1:0.5,cpuCount:2,disk:{percent:35,used:1234,total:5678},uptime:{system:123456},node:"v22",platform:"linux",arch:"x64"}};
const diagReport={schemaVersion:1,diagnosticsVersion:2,generatedAt:new Date().toISOString(),commit:"fixture-commit",runId:"123",totals:{commands:4,passed:2,failed:1,notTested:1,loadFailures:1,collisions:1,collisionNames:1,scenariosPlanned:4,scenariosPassed:2,scenariosFailed:1,scenariosNotRun:1},commands:[
 {name:"tiktok",file:"src/comandos/geral/midia/tiktok.js",category:"geral",subcategory:"midia",aliases:["tt"],loadStatus:"loaded",executionStatus:"passed",behaviorStatus:"passed",validationStatus:"not_tested",executionMs:10,scenarios:[{kind:"behavior",scenario:"entrega_midia_simulada",status:"passed",ms:10}],issues:[]},
 {name:"ngl",file:"src/comandos/admin/ngl.js",category:"admin",subcategory:"principal",aliases:[],loadStatus:"loaded",executionStatus:"passed",behaviorStatus:"not_tested",validationStatus:"passed",executionMs:4,scenarios:[{kind:"validation",scenario:"usuario_sem_permissao",status:"passed",ms:4}],issues:[]},
 {name:"ppp",file:"src/comandos/admin/ppp.js",category:"admin",subcategory:"principal",aliases:[],loadStatus:"loaded",executionStatus:"failed",behaviorStatus:"failed",validationStatus:"not_tested",executionMs:8,scenarios:[{kind:"behavior",scenario:"ciclo_local_criar_consultar_encerrar",status:"failed",error:"UNEXPECTED_RESPONSE",ms:8}],issues:["execution"]},
 {name:"pendente",file:"src/comandos/vip/pendente.js",category:"vip",subcategory:"principal",aliases:["tt"],loadStatus:"invalid_command",executionStatus:"not_tested",behaviorStatus:"not_tested",validationStatus:"not_tested",scenarios:[],issues:["load","collision"]}
 ],failures:[{file:"src/comandos/vip/pendente.js",status:"invalid_command"}],collisions:[{name:"tt",previous:"src/comandos/geral/midia/tiktok.js",current:"src/comandos/vip/pendente.js"}],collisionGroups:[{name:"tt",candidates:[{name:"tiktok",file:"src/comandos/geral/midia/tiktok.js"},{name:"pendente",file:"src/comandos/vip/pendente.js"}]}],suites:[{id:"zone-media",label:"Contrato de mídia Zone",status:"passed",tests:6,passed:6}],notRun:[{name:"pendente",scenario:"sem_argumento",error:"IMPORT_NOT_AVAILABLE"}]};
async function setup(width,role="owner"){
 const page=await browser.newPage({viewport:{width,height:900}}),posts=[],requests=[];
 let calls=[{token:"a".repeat(32),title:"Áudio de teste",groupName:"Grupo de teste",status:"playing",durationMs:60000,positionMs:12000,canPause:true,canResume:false,canSeek:true,canStop:true,updatedAt:Date.now()}];
 page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE ERROR",e.stack)});
 await page.addInitScript(()=>{window.WebSocket=class {static OPEN=1;static CONNECTING=0;readyState=1;constructor(){setTimeout(()=>this.onopen?.(),0)}close(){this.readyState=3;this.onclose?.()}}});
 await page.route("**/*",async r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();if(u.hostname!=="api.rayssamd.shop")return r.abort();const method=r.request().method(),path=u.pathname,headers={"access-control-allow-origin":origin,"access-control-allow-credentials":"true","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type"};if(method==="OPTIONS")return r.fulfill({status:204,headers});requests.push(path);let d={ok:true},body;if(method==="POST"){body=r.request().postDataJSON();posts.push({path,body})}
 if(path==="/api/auth/session")d={authenticated:role!=="guest",user:{role,name:"Luis Teste",email:"owner@example.test"}};
 else if(path==="/api/status"){d.api="online";d.botConnected=true;}
 else if(path==="/api/owner/dashboard")d=dashboard;
 else if(path==="/api/owner/diagnostics")d.report=diagReport;
 else if(path==="/api/owner/diagnostics/history")d.items=[{runId:"123",generatedAt:diagReport.generatedAt,commit:"fixture-commit",totals:diagReport.totals}];
 else if(path==="/api/owner/control"){let data={};if(body.action==="whatsapp.groups.list")data.groups=groups;else if(body.action==="rent.list")data.rents=[rent];else if(body.action==="rent.plans.list")data.plans=[{id:1,label:"30 dias",days:30,hours:720,price:25}];else if(body.action==="rent.history")data.history=[];else if(body.action==="call.player.list")data.calls=calls;else if(body.action==="call.player.control"){const {token,action,seconds}=body.args;assert.equal(token,"a".repeat(32));const cur=calls[0];if(action==="stop"){calls=[];data={stopped:true,token}}else{if(action==="pause")calls=[{...cur,status:"paused",canPause:false,canResume:true}];if(action==="resume")calls=[{...cur,status:"playing",canPause:true,canResume:false}];if(action==="skip")calls=[{...cur,positionMs:cur.positionMs+seconds*1000}];data.call=calls[0]}}d.data=data}
 else if(path==="/api/owner/wallets")d.accounts=[{email:"cliente@example.test",name:"Cliente Teste",balance:48.5}];
 else if(path==="/api/owner/wallets/cliente%40example.test"||path==="/api/owner/wallets/cliente@example.test")d={ok:true,profile:{displayName:"Cliente Teste"},wallet:{balance:48.5,ledger:[{id:1,type:"debito",reason:"Compra antiga",amount:6.5,createdAt:Date.UTC(2026,11,28,15)/1000},{id:2,type:"credito",reason:"Data inválida",amount:2,createdAt:1800000}]}};
 else if(path==="/api/owner/wallets/adjust")d.wallet={balance:53.5,ledger:[]};
 else if(path==="/api/owner/notifications/recipients")d.recipients=[{deviceId:"test",label:"Dispositivo"}];
 else if(path==="/api/owner/notifications/send")d.targets=1;
 else if(path==="/api/owner/alerts")d.items=[{type:"rent",title:"Novo aluguel",body:"Evento de teste",createdAt:Date.now()}];
 else if(path==="/api/owner/maintenance")d.removed=2;
 return r.fulfill({status:200,headers,json:d})});
 return {page,posts,requests}
}
try {
for(const width of [320,390,1440]){
 const {page,posts,requests}=await setup(width);page.on("dialog",d=>d.accept());
 await page.goto(origin+"/painel.html");try{await page.locator("#panelView").waitFor({state:"visible",timeout:10000})}catch(e){console.error("Panel startup",page.url(),await page.locator("#accessGuard").innerText().catch(()=>"no gate"),requests,errors);throw e}await page.waitForFunction(()=>document.getElementById("dashAccounts").textContent==="14");
 const check=async()=>{const overflow=await page.evaluate(()=>({width:document.documentElement.scrollWidth-innerWidth,off:[...document.querySelectorAll("body *")].map(e=>({tag:e.tagName,id:e.id,cls:String(e.className),right:e.getBoundingClientRect().right,left:e.getBoundingClientRect().left})).filter(e=>e.right>innerWidth+1||e.left< -1).slice(0,15)}));if(overflow.width)console.log(overflow);assert.equal(overflow.width,0,"horizontal overflow")};
 const tab=async name=>{const direct=page.locator(`[data-tab="${name}"]:visible`);if(!await direct.count())await page.locator("#adminMoreTrigger").click();await page.locator(`[data-tab="${name}"]:visible`).first().click();await page.locator(`[data-view="${name}"]`).waitFor({state:"visible"});await check()};
 assert.equal(await page.locator('[data-view="lab"],[data-tab="lab"],[data-go="lab"]').count(),0);
 assert(!requests.includes("/api/owner/diagnostics"),"diagnostics should load only when opened");
 await tab("diagnostics");await page.getByText("Cenários planejados",{exact:true}).waitFor();assert(requests.includes("/api/owner/diagnostics"));
 const sections=page.locator(".diagSections");await sections.getByRole("button",{name:"Integrações",exact:true}).click();await page.getByText("Contrato de mídia Zone",{exact:true}).waitFor();await check();await sections.getByRole("button",{name:"Comandos",exact:true}).click();await check();
 await page.getByLabel("Buscar comando ou alias").fill("tiktok");await page.locator(".diagCommand").filter({hasText:"tiktok"}).first().locator("summary").click();await page.getByText("Entrega de mídia simulada",{exact:true}).waitFor();await page.locator(".diagCommandDetail").getByText("Validação",{exact:true}).waitFor();const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"CSV",exact:true}).click()]);assert.equal(download.suggestedFilename(),"rayssa-comandos.csv");
 await page.getByRole("button",{name:"Limpar filtros"}).click();await page.getByLabel("Resultado",{exact:true}).selectOption("failed");await page.locator("#diag-command-list .diagCommand").filter({hasText:"ppp"}).locator("summary").click();await page.getByText("UNEXPECTED_RESPONSE",{exact:false}).first().waitFor();
 await page.getByLabel("Resultado",{exact:true}).selectOption("behavior_pending");await page.getByText("2 de 4 comandos").waitFor();await check();
 await page.reload();await page.getByRole("heading",{name:"Central de qualidade"}).waitFor();await page.getByText("Cenários planejados",{exact:true}).waitFor();assert(page.url().endsWith("#diagnostics"));await check();
 assert(!posts.some(p=>p.body?.action==="call.player.list"),"player must stay idle while hidden");
 await tab("call-player");const player=page.locator(".callPlayerSurface");await player.getByText("Áudio de teste",{exact:true}).waitFor();await player.getByText("0:12",{exact:true}).waitFor();await check();
 await player.getByRole("button",{name:"Pausar áudio"}).click();await player.getByText("Pausada",{exact:true}).waitFor();await player.getByRole("button",{name:"Avançar 10 segundos"}).click();await player.getByText("0:22",{exact:true}).waitFor();await player.getByRole("button",{name:"Voltar 10 segundos"}).click();await player.getByText("0:12",{exact:true}).waitFor();
 await player.getByRole("button",{name:"Retomar áudio"}).click();await player.getByText("Tocando",{exact:true}).waitFor();
 await page.reload();await player.getByText("Áudio de teste",{exact:true}).waitFor();assert(page.url().endsWith("#call-player"));await check();
 await player.getByRole("button",{name:"Encerrar call"}).click();await player.getByText("Nenhuma call de áudio ativa",{exact:true}).waitFor();
 for(const action of ["pause","skip","resume","stop"])assert(posts.some(p=>p.body?.action==="call.player.control"&&p.body?.args?.action===action),action);
 await tab("overview");await check();await page.screenshot({path:"/tmp/rayssa-owner-"+width+".png",fullPage:true});
 await tab("groups");await page.locator("#refreshGroups").click();await page.locator("#groups button").first().click();await page.locator("#message").fill("Teste simulado");await page.locator("#send").click();await page.waitForFunction(()=>document.getElementById("message").value==="");
 await tab("rent");await page.locator("#rents button").first().click();await page.locator("#rentDialog").waitFor({state:"visible"});await page.locator('[data-days="15"]').click();await page.locator("#renewRent").click();await page.waitForFunction(()=>!document.getElementById("renewRent").disabled);
 await page.locator("#rentClientNumber").fill("5511000000001");await page.locator("#saveRentClient").click();await page.waitForFunction(()=>!document.getElementById("saveRentClient").disabled);
 await page.locator("#setRentOwner").click();await page.waitForFunction(()=>!document.getElementById("setRentOwner").disabled);
 await page.locator("#rentGroupTarget").selectOption("group-b");await page.locator("#moveRentGroup").click();await page.locator("#rentDialog").waitFor({state:"hidden"});
 await page.locator("#rents button").first().click();await page.locator("#cancelRent").click();await page.locator("#rentDialog").waitFor({state:"hidden"});
 await page.locator("#rentPlans input").fill("27");await page.locator("#rentPlans button").click();await page.waitForFunction(()=>!document.querySelector("#rentPlans button").disabled);
 await tab("customers");await page.locator("#customerList button").first().click();await page.waitForFunction(()=>document.getElementById("walletCustomerName").textContent==="Cliente Teste");await page.locator("#walletAdminHistory").getByText(/28\/12\/2026/).waitFor();assert(!(await page.locator("#walletAdminHistory").innerText()).includes("1970"));assert((await page.locator("#walletAdminHistory").innerText()).includes("—"));await page.locator("#walletAdjustAmount").fill("5");await page.locator("#walletAdjustReason").fill("Teste");await page.locator("#walletAdjustSubmit").click();await page.waitForFunction(()=>document.getElementById("walletAdjustStatus").textContent.includes("Saldo atualizado"));
 await tab("notifications");await page.locator("#notifyBody").fill("Teste simulado");await page.locator("#sendSiteNotification").click();await page.waitForFunction(()=>document.getElementById("notifyAdminStatus").textContent.includes("Notificação enviada"));await page.locator("#markOwnerAlertsRead").click();
 await tab("logs");await page.locator("#clearLogs").click();await page.getByText(/Logs limpos/).waitFor();
 await tab("settings");await page.locator("#pruneSessions").click();await page.waitForFunction(()=>document.getElementById("maintenanceStatus").textContent.includes("removido"));await page.locator("#pruneNotifications").click();await page.waitForFunction(()=>document.getElementById("maintenanceStatus").textContent.includes("removido"));
 await page.locator("#ownerTheme").click();assert.equal(await page.locator(".ownerApp").evaluate(el=>el.classList.contains("dark")),false);await check();
 for(const action of ["whatsapp.groups.list","rent.list","rent.renew","rent.client.set","rent.owner.set","rent.move_group","rent.cancel","rent.plan.price_set"])assert(posts.some(p=>p.body?.action===action),action);
 for(const path of ["/api/owner/event","/api/owner/wallets/adjust","/api/owner/notifications/send","/api/owner/alerts/read","/api/owner/maintenance"])assert(posts.some(p=>p.path===path),path);
 console.log("OK",width,"9 módulos, diagnósticos, player call, controles, hash e responsividade");await page.close();
}
for(const role of ["guest","member"]){const {page,requests}=await setup(390,role);await page.goto(origin+"/painel.html#call-player");await page.waitForURL("**/inicio.html");assert(!requests.some(p=>p.startsWith("/api/owner/")));console.log("OK acesso negado:",role);await page.close()}
assert.deepEqual(errors,[]);
}finally{await browser.close();server.kill()}
