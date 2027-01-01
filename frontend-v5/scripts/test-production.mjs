import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import serverChromium from "@sparticuz/chromium";
import {spawn} from "node:child_process";
const server=spawn("python3",["-m","http.server","8772","--bind","127.0.0.1","--directory","publish"],{stdio:"ignore"});
const origin="http://127.0.0.1:8772";
const browser=await chromium.launch({executablePath:await serverChromium.executablePath(),args:serverChromium.args,headless:true});
let all=[];
const dayOffset=days=>{const d=new Date();d.setDate(d.getDate()+days);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
try{
for(const width of [390,1440,320]){
 const page=await browser.newPage({viewport:{width,height:900}});let signed=false;let balance=48.5;let rows=[{token:"test-token",groupName:"Comunidade Ray",memberCount:128,remaining:"7d",expiresAt:dayOffset(7),groupVip:{active:false}},{token:"test-token2",groupName:"Equipe Next",memberCount:42,remaining:"27 dias",expiresAt:dayOffset(27),groupVip:{active:true,label:"VIP 30 dias"}}];const posts=[];
 page.on("pageerror",e=>all.push(e.message));
 await page.route("**/*",async r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();if(u.hostname!=="api.rayssamd.shop")return r.abort();const method=r.request().method();const headers={"access-control-allow-origin":origin,"access-control-allow-credentials":"true","access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type"};if(method==="OPTIONS")return r.fulfill({status:204,headers});let d={ok:true};let status=200;const path=u.pathname;
 if(method==="POST")posts.push({path,body:r.request().postDataJSON()});
 if(path==="/api/auth/me"){if(signed)d.user={id:1,name:"Luis Teste",email:"teste@example.test",hasPassword:true};else{status=401;d={ok:false}}}
 else if(path==="/api/auth/login"){signed=true}
 else if(path==="/api/auth/google/status"){d={ok:true}}
 else if(path==="/api/status"){d.api="online";d.botConnected=true;}
 else if(path==="/api/member/subscriptions")d.rents=rows;
 else if(path==="/api/member/wallet")d.wallet={balance,ledger:[{id:1,type:"credito",amount:50,reason:"Recarga teste",createdAt:Date.UTC(2026,11,28,15)/1000}]};
 else if(path==="/api/store/plans")d.plans=[{id:3,label:"30 dias",days:30,price:29.90},{id:4,label:"90 dias",days:90,price:99.90}];
 else if(path==="/api/store/vip-plans"){d.userPlans=[];d.groupPlans=[{id:5,label:"VIP 7 dias",days:7,price:5}]}
 else if(path==="/api/member/profile")d.profile={displayName:"Luis Teste",whatsappVerified:true,whatsapp:"5511999999999"};
 else if(path==="/api/store/wallet-purchase"){const p=r.request().postDataJSON(),price=p.planId===4?99.9:29.9;if(balance<price){status=409;d={ok:false,error:"insufficient_balance"}}else{balance=Math.round((balance-price)*100)/100;d={ok:true,groupName:"Grupo comprado"}}}
 else if(path==="/api/member/rent/renew"){rows=[{...rows[0],remaining:"48 dias",expiresAt:dayOffset(48)},rows[1]];balance=18.6}
 else if(path==="/api/store/vip/buy"){balance=13.6;rows=rows.map(g=>g.token===r.request().postDataJSON().rentToken?{...g,groupVip:{active:true,label:"VIP 7 dias"}}:g)}
 else if(path==="/api/member/rent/change-group"){rows=rows.map(g=>g.token===r.request().postDataJSON().rentToken?{...g,groupName:"Grupo transferido"}:g)}
 else if(path==="/api/member/rent/cancel"){rows=rows.filter(g=>g.token!==r.request().postDataJSON().rentToken)}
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
 await page.getByText("Comunidade Ray",{exact:true}).waitFor();await page.getByText("R$ 48,50",{exact:true}).waitFor();await page.getByText("28/12/2026",{exact:true}).waitFor();assert.equal(await page.locator(".transaction").getByText("21/01/1970",{exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 if(width!==320)await page.screenshot({path:"/tmp/nova-"+width+"-overview.png",fullPage:true});
 await page.getByText("Comunidade Ray",{exact:true}).click();await page.getByRole("dialog").waitFor();
 await page.getByRole("button",{name:/Renovar assinatura/}).click();
 const confirmRenew=page.getByRole("button",{name:"Confirmar renovação"});assert(await confirmRenew.isDisabled());await page.getByRole("radio",{name:/90 dias/}).check();assert(await confirmRenew.isDisabled());await page.getByText("Saldo insuficiente para este plano.").waitFor();await page.getByRole("radio",{name:/30 dias/}).check();await page.getByText("Saldo após pagamento").waitFor();await confirmRenew.click();await page.getByText("Assinatura renovada.").waitFor();await page.getByRole("button",{name:"Concluir"}).click();
 await page.getByText("Faltam 48 dias",{exact:true}).waitFor();assert(posts.some(p=>p.path==="/api/member/rent/renew"));
 await page.getByRole("button",{name:"Gerenciar grupos"}).click();await page.getByRole("heading",{name:"Meus aluguéis"}).waitFor();
 const cards=page.locator(".rentCard");await page.waitForFunction(()=>document.querySelectorAll(".rentCard").length===2);
 await page.getByRole("button",{name:/VIP confirmado/}).click();assert.equal(await cards.count(),1);await cards.getByText("Equipe Next").waitFor();
 await page.getByRole("button",{name:/Aluguéis ativos/}).click();await page.getByRole("button",{name:/Vencem em até 7 dias/}).click();await page.getByText("Nenhum grupo encontrado").waitFor();
 await page.getByRole("button",{name:"Limpar filtros"}).click();await page.getByRole("textbox",{name:"Buscar grupo"}).fill("equipe");assert.equal(await cards.count(),1);
 await cards.getByRole("button",{name:"Gerenciar grupo"}).click();const dialog=page.getByRole("dialog");await dialog.getByText("VIP 30 dias").waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 await dialog.getByRole("button",{name:/Gerenciar VIP/}).click();await dialog.getByRole("radio",{name:/VIP 7 dias/}).check();await dialog.getByRole("button",{name:"Confirmar VIP"}).click();await dialog.getByText("VIP ativado.").waitFor();await dialog.getByRole("button",{name:"Concluir"}).click();
 assert(posts.some(p=>p.path==="/api/store/vip/buy"&&p.body.rentToken==="test-token2"&&p.body.kind==="group"&&p.body.planId===5));
 await cards.getByText("VIP 7 dias").waitFor();await cards.getByRole("button",{name:"Gerenciar grupo"}).click();await dialog.getByRole("button",{name:/Trocar grupo/}).click();
 const confirmMove=dialog.getByRole("button",{name:"Confirmar troca"});assert(await confirmMove.isDisabled());await dialog.getByLabel("Convite do novo grupo").fill("https://example.com/nao");assert(await confirmMove.isDisabled());await dialog.getByLabel("Convite do novo grupo").fill("https://chat.whatsapp.com/testeConvite123");await confirmMove.click();await dialog.getByText("Grupo alterado.").waitFor();await dialog.getByRole("button",{name:"Concluir"}).click();
 assert(posts.some(p=>p.path==="/api/member/rent/change-group"&&p.body.rentToken==="test-token2"));
 await page.getByRole("textbox",{name:"Buscar grupo"}).fill("transferido");await cards.getByText("Grupo transferido").waitFor();await cards.getByRole("button",{name:"Gerenciar grupo"}).click();await dialog.getByRole("button",{name:/Cancelar assinatura/}).click();const confirmCancel=dialog.getByRole("button",{name:"Confirmar cancelamento"});assert(await confirmCancel.isDisabled());await dialog.getByRole("button",{name:"Voltar aos detalhes"}).click();await dialog.getByRole("button",{name:/Cancelar assinatura/}).click();assert(await confirmCancel.isDisabled());await dialog.getByRole("checkbox").check();await confirmCancel.click();await dialog.getByText("Assinatura cancelada.").waitFor();await dialog.getByRole("button",{name:"Concluir"}).click();assert(posts.some(p=>p.path==="/api/member/rent/cancel"&&p.body.rentToken==="test-token2"));
 await page.getByText("Nenhum grupo encontrado").waitFor();
 await page.getByRole("button",{name:"Limpar filtros"}).click();await cards.getByText("Comunidade Ray").waitFor();
 await page.getByRole("button",{name:"Alternar tema"}).click();assert.equal(await page.locator("main").getAttribute("data-theme"),"light");await cards.getByRole("button",{name:"Gerenciar grupo"}).click();await dialog.getByText("Tempo restante").waitFor();await dialog.getByRole("button",{name:"Fechar"}).click();await page.getByRole("button",{name:"Alternar tema"}).click();
 await page.getByRole("button",{name:"Carteira",exact:true}).first().click();await page.getByRole("heading",{name:"Carteira"}).waitFor();
 await page.getByRole("button",{name:"Adicionar saldo"}).click();await page.getByRole("button",{name:"Gerar Pix"}).click();await page.getByText("Recarga confirmada.").waitFor();await page.getByRole("button",{name:"Concluir"}).click();
 await page.getByRole("button",{name:"Alternar tema"}).click();assert.equal(await page.locator("main").getAttribute("data-theme"),"light");
 balance=48.5;await page.getByRole("button",{name:"Loja",exact:true}).first().click();await page.getByRole("heading",{name:"Loja",exact:true}).waitFor();const plan90=page.locator(".plan").filter({hasText:"90 dias"});await plan90.getByRole("button",{name:/Escolher plano/}).click();const purchase=page.getByRole("dialog");
 await purchase.getByText("Saldo insuficiente para este plano.").waitFor();assert(await purchase.getByRole("button",{name:"Comprar com saldo"}).isDisabled());assert(await purchase.getByLabel("Link do grupo (compra com saldo)").isDisabled());assert(!(await purchase.getByRole("button",{name:"Pagar via Pix"}).isDisabled()));assert(!posts.some(p=>p.path==="/api/store/wallet-purchase"));await purchase.getByRole("button",{name:"Fechar"}).click();
 const plan30=page.locator(".plan").filter({hasText:"30 dias"});await plan30.getByRole("button",{name:/Escolher plano/}).click();await purchase.getByText("Saldo após pagamento").waitFor();const buyButton=purchase.getByRole("button",{name:"Comprar com saldo"}),link=purchase.getByLabel("Link do grupo (compra com saldo)");
 assert(await buyButton.isDisabled());await link.fill("https://example.com/grupo");assert(await buyButton.isDisabled());await link.fill("https://chat.whatsapp.com/testeConvite123");assert(!(await buyButton.isDisabled()));
 balance=0;await buyButton.click();await purchase.getByText("Saldo insuficiente.",{exact:true}).waitFor();await purchase.getByText("Saldo insuficiente para este plano.").waitFor();assert(await buyButton.isDisabled());await purchase.getByRole("button",{name:"Fechar"}).click();
 balance=48.5;await page.getByRole("button",{name:"Atualizar",exact:true}).click();await page.waitForFunction(()=>!document.querySelector('button[aria-label="Atualizar"]')?.disabled);await plan30.getByRole("button",{name:/Escolher plano/}).click();await purchase.getByText("Saldo após pagamento").waitFor();await link.fill("https://chat.whatsapp.com/testeConvite123");await buyButton.click();await purchase.getByText("Rayssa ativada no grupo.").waitFor();await purchase.getByRole("button",{name:"Concluir"}).click();
 const purchases=posts.filter(p=>p.path==="/api/store/wallet-purchase");assert.equal(purchases.length,2);assert(purchases.every(p=>/^[a-f0-9-]{36}$/.test(p.body.requestId)));console.log("OK compra segura: saldo, convite, proteção contra saldo desatualizado e sucesso",width);
 await page.goto(origin+"/membro.html#assinaturas");await page.getByRole("heading",{name:"Meus grupos",exact:true}).waitFor();await page.goto(origin+"/membro.html");await page.getByRole("heading",{name:"Olá, Luis."}).waitFor();await page.locator(".connectionSeal.operational").waitFor();assert.equal(await page.locator(".referenceMetric").count(),2);await page.goto(origin+"/index.html");await page.getByRole("heading",{name:"Olá, Luis."}).waitFor();
 console.log("OK",width,"login, grupos, filtros, renovação, saldo insuficiente, VIP, troca, cancelamento, recarga e temas (API simulada)");await page.close();
}
assert.deepEqual(all,[]);
}finally{await browser.close();server.kill()}
