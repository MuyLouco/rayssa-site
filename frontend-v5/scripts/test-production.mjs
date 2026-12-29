import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import serverChromium from "@sparticuz/chromium";
import {spawn} from "node:child_process";
const server=spawn("python3",["-m","http.server","8772","--bind","127.0.0.1","--directory","publish"],{stdio:"ignore"});
const origin="http://127.0.0.1:8772";
const browser=await chromium.launch({executablePath:await serverChromium.executablePath(),args:serverChromium.args,headless:true});
let all=[];
try{
for(const width of [390,1440,320]){
 const page=await browser.newPage({viewport:{width,height:900}});let signed=false;let rows=[{token:"test-token",groupName:"Comunidade Ray",memberCount:128,remaining:"18 dias",expiresAt:"2030-01-01"},{token:"test-token2",groupName:"Equipe Next",memberCount:42,remaining:"27 dias",expiresAt:"2030-02-01"}];const posts=[];
 page.on("pageerror",e=>all.push(e.message));
 await page.route("**/*",async r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();if(u.hostname!=="api.rayssamd.shop")return r.abort();const method=r.request().method();const headers={"access-control-allow-origin":origin,"access-control-allow-credentials":"true","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type"};if(method==="OPTIONS")return r.fulfill({status:204,headers});let d={ok:true};let status=200;const path=u.pathname;
 if(method==="POST")posts.push({path,body:r.request().postDataJSON()});
 if(path==="/api/auth/me"){if(signed)d.user={id:1,name:"Luis Teste",email:"teste@example.test",hasPassword:true};else{status=401;d={ok:false}}}
 else if(path==="/api/auth/login"){signed=true}
 else if(path==="/api/auth/google/status"){d={ok:true}}
 else if(path==="/api/status")d.botConnected=true;
 else if(path==="/api/member/subscriptions")d.rents=rows;
 else if(path==="/api/member/wallet")d.wallet={balance:48.5,ledger:[{id:1,type:"credito",amount:50,reason:"Recarga teste",createdAt:"2026-12-28"}]};
 else if(path==="/api/store/plans")d.plans=[{id:3,label:"30 dias",days:30,price:29.90}];
 else if(path==="/api/store/vip-plans"){d.userPlans=[];d.groupPlans=[]}
 else if(path==="/api/member/profile")d.profile={displayName:"Luis Teste",whatsappVerified:true,whatsapp:"5511999999999"};
 else if(path==="/api/member/rent/renew"){rows=[{...rows[0],remaining:"48 dias"},rows[1]]}
 else if(path==="/api/member/wallet/topup")d={ok:true,paymentId:"test-pix",copiaECola:"TESTE"};
 else if(path==="/api/member/wallet/topup/test-pix")d={ok:true,credited:true};
 else if(path==="/api/notifications")d.items=[{id:1,title:"Aviso",body:"Mensagem de teste",read:false}];
 else if(path==="/api/member/commerce")d.orders=[];
 return r.fulfill({status,headers,json:d})});
 await page.goto(origin+"/inicio.html");
 await page.getByRole("heading",{name:/Seu grupo.*Em sintonia/}).waitFor();await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 if(width!==320)await page.screenshot({path:"/tmp/nova-"+width+"-home.png",fullPage:true});
 await page.getByRole("button",{name:"Acessar plataforma"}).click();
 await page.getByRole("heading",{name:"Acesse a Rayssa"}).waitFor();
 await page.getByLabel("E-mail",{exact:true}).fill("teste@example.test");await page.getByLabel("Senha",{exact:true}).fill("Teste123456789");
 await page.getByRole("button",{name:"Entrar",exact:true}).last().click();await page.getByRole("heading",{name:"Olá, Luis."}).waitFor();
 await page.getByText("Comunidade Ray",{exact:true}).waitFor();await page.getByText("R$ 48,50",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 if(width!==320)await page.screenshot({path:"/tmp/nova-"+width+"-overview.png",fullPage:true});
 await page.getByText("Comunidade Ray",{exact:true}).click();await page.getByRole("dialog").waitFor();
 await page.getByRole("button",{name:"Renovar assinatura"}).click();await page.getByRole("button",{name:"Confirmar renovação"}).click();await page.getByText("Assinatura renovada.").waitFor();await page.getByRole("button",{name:"Concluir"}).click();
 await page.getByText("48 dias",{exact:true}).waitFor();assert(posts.some(p=>p.path==="/api/member/rent/renew"));
 await page.getByRole("button",{name:"Abrir carteira"}).click();await page.getByRole("heading",{name:"Carteira"}).waitFor();
 await page.getByRole("button",{name:"Adicionar saldo"}).click();await page.getByRole("button",{name:"Gerar Pix"}).click();await page.getByText("Recarga confirmada.").waitFor();await page.getByRole("button",{name:"Concluir"}).click();
 await page.getByRole("button",{name:"Alternar tema"}).click();assert.equal(await page.locator("main").getAttribute("data-theme"),"light");
 await page.goto(origin+"/membro.html#assinaturas");await page.getByRole("heading",{name:"Meus grupos",exact:true}).waitFor();await page.goto(origin+"/membro.html");await page.getByRole("heading",{name:"Olá, Luis."}).waitFor();assert.equal(await page.locator(".referenceMetric").count(),3);await page.goto(origin+"/index.html");await page.getByRole("heading",{name:"Olá, Luis."}).waitFor();
 console.log("OK",width,"landing, login, painel, renovação, recarga, tema (API simulada)");await page.close();
}
assert.deepEqual(all,[]);
}finally{await browser.close();server.kill()}
