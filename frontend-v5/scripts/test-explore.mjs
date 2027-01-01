import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import serverChromium from "@sparticuz/chromium";
import {spawn} from "node:child_process";
const origin="http://127.0.0.1:8784";
const server=spawn("python3",["-m","http.server","8784","--bind","127.0.0.1","--directory","publish"],{stdio:"ignore"});
const browser=await chromium.launch({executablePath:await serverChromium.executablePath(),args:serverChromium.args,headless:true});
const errors=[];
try{
 for(const width of [320,390,1440]){
  const page=await browser.newPage({viewport:{width,height:900}}),paths=[],posts=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async r=>{
   const u=new URL(r.request().url());if(u.origin===origin)return r.continue();if(u.hostname!=="api.rayssamd.shop")return r.abort();
   const method=r.request().method(),headers={"access-control-allow-origin":origin,"access-control-allow-credentials":"true","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type"};
   if(method==="OPTIONS")return r.fulfill({status:204,headers});paths.push(u.pathname);if(method==="POST")posts.push(u.pathname);
   if(u.pathname==="/api/auth/me")return r.fulfill({status:401,headers,json:{ok:false}});
   return r.fulfill({status:200,headers,json:u.pathname==="/api/status"?{ok:true,api:"online",botConnected:true}:{ok:true}});
  });
  const check=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,"overflow "+width);
  await page.goto(origin+"/inicio.html");await page.getByRole("button",{name:/Espaço Explorar/}).click();await page.getByRole("heading",{name:"Explore a Rayssa."}).waitFor();await check();
  const nav=page.locator(".exploreNav");const section=async name=>{await nav.getByRole("button",{name:new RegExp("^"+name)}).click();await check()};
  await page.getByRole("button",{name:"#ping",exact:true}).click();await page.getByText(/Pong! Simulador local ativo/).waitFor();
  await page.getByLabel("Comando de teste").fill("#inexistente");await page.getByRole("button",{name:"Executar comando"}).click();await page.getByText(/Comando não disponível/).waitFor();
  await section("Comandos");await page.getByLabel("Buscar comando no catálogo").fill("hora");assert.equal(await page.locator(".exploreCommandRows article").count(),1);await page.locator(".exploreCommandRows").getByRole("button",{name:"Testar"}).click();assert.equal(await page.getByLabel("Comando de teste").inputValue(),"#hora");await page.getByRole("button",{name:"Executar comando"}).click();await page.getByText(/Horário do seu dispositivo/).waitFor();
  await section("Ferramentas");const input=page.getByLabel("Seu texto");await input.fill("Olá   mundo");await page.getByRole("button",{name:"Limpar espaços"}).click();assert.equal(await input.inputValue(),"Olá mundo");await page.getByRole("button",{name:"MAIÚSCULAS",exact:true}).click();assert.equal(await input.inputValue(),"OLÁ MUNDO");
  await page.getByRole("button",{name:"Sorteador"}).click();await page.getByLabel("Participantes ou opções").fill("Ana\nBia\nAna");await page.getByRole("button",{name:"Sortear",exact:true}).click();assert(["Ana","Bia"].includes(await page.locator(".drawResult strong").innerText()));await check();
  await section("Arcade");await page.getByRole("button",{name:"Casa 1, vazia"}).click();assert.equal(await page.locator(".ticBoard .markX").count(),1);assert.equal(await page.locator(".ticBoard .markO").count(),1);await page.getByRole("button",{name:"Nova partida"}).click();assert.equal(await page.locator(".ticBoard .markX").count(),0);
  await page.getByRole("button",{name:/memória/i}).click();await page.getByRole("button",{name:"Carta 1, fechada"}).click();await page.getByRole("button",{name:"Carta 2, fechada"}).click();assert.equal(await page.locator(".memoryBoard .revealed").count(),2);await page.getByRole("button",{name:"Embaralhar"}).click();assert.equal(await page.locator(".memoryBoard .revealed").count(),0);await check();
  await page.getByRole("button",{name:"Alternar tema"}).click();await check();
  await page.goto(origin+"/inicio.html?tool=arcade#explore");await page.getByRole("heading",{name:"Rayssa Arcade"}).waitFor();await check();
  assert.deepEqual(posts,[],"nenhum POST em demonstrações");assert(!paths.some(x=>x.startsWith("/api/owner/")||x.startsWith("/api/member/")));
  console.log("OK Explorar",width,"simulador, comandos, texto, sorteio, jogos, tema e visitante");await page.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();server.kill()}
