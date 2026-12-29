const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync,existsSync}=require('node:fs');
const {join}=require('node:path');
const {spawnSync}=require('node:child_process');
const vm=require('node:vm');
const root=join(__dirname,'..','public');
const source=name=>readFileSync(join(root,name),'utf8');
test('all browser scripts parse',()=>{
  for(const file of readdirSync(root).filter(f=>f.endsWith('.js'))){
    const check=spawnSync(process.execPath,['--check',join(root,file)],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
  }
});
test('local styles, scripts, manifests and icons are present',()=>{
  for(const file of readdirSync(root).filter(f=>f.endsWith('.html'))){
    const html=source(file);
    for(const m of html.matchAll(/(?:href|src)="(\/[^"?#]+\.(?:css|js|png|svg|webmanifest))(?:[?#][^"]*)?"/g)){
      assert.ok(existsSync(join(root,m[1])),file+': '+m[1]);
    }
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length,file+': duplicate id');
    for(const m of html.matchAll(/aria-controls="([^"]+)"/g))assert.ok(ids.includes(m[1]),file+': '+m[1]);
  }
  for(const icon of JSON.parse(source('manifest.webmanifest')).icons)assert.ok(existsSync(join(root,icon.src)),icon.src);
  for(const file of ['index.html','inicio.html'])assert.doesNotMatch(source(file),/href="\/styles\.css/);
});
function element(){
  const events={},classes=new Set();
  return {events,hidden:false,textContent:'',classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle:(x,state)=>state?classes.add(x):classes.delete(x)},setAttribute(){},addEventListener:(n,f)=>events[n]=f};
}
test('public status checks pause in background and refresh on return',async()=>{
  const elements=new Map(),events={},calls=[],timers=new Map();let timer=0;
  const statusResponse={ok:true,botConnected:true};
  const document={hidden:false,querySelector:s=>{if(!elements.has(s))elements.set(s,element());return elements.get(s)},querySelectorAll:()=>[],addEventListener:(n,f)=>events[n]=f};
  const context={document,matchMedia:()=>({matches:false,addEventListener(){}}),AbortController,Date,window:{},fetch:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>url.endsWith('/api/status')?statusResponse:{ok:false}}},setTimeout:(f,ms)=>{timers.set(++timer,{f,ms});return timer},clearTimeout:id=>timers.delete(id)};
  vm.runInNewContext(source('site.js'),context);
  await new Promise(setImmediate);
  const requests=()=>calls.filter(c=>c.url.endsWith('/api/status'));
  assert.equal(requests().length,1);assert.equal(requests()[0].options.credentials,'omit');
  assert.equal(elements.get('#heroFactState').textContent,'Online');
  assert.ok([...timers.values()].some(t=>t.ms===30000));
  document.hidden=true;events.visibilitychange();
  assert.ok(![...timers.values()].some(t=>t.ms===30000));
  document.hidden=false;events.visibilitychange();await new Promise(setImmediate);
  assert.equal(requests().length,2);
});
test('notification center uses the API origin and includes cookies',async()=>{
  const nodes=new Map(),calls=[];
  const document={hidden:false,querySelector:s=>{if(!nodes.has(s))nodes.set(s,element());return nodes.get(s)},querySelectorAll:()=>[],addEventListener(){},createElement:()=>({set textContent(v){this.innerHTML=String(v)},innerHTML:''})};
  // Member-specific elements are absent in the public homepage.
  document.querySelector=s=>{if(s.startsWith('#member'))return null;if(!nodes.has(s))nodes.set(s,element());return nodes.get(s)};
  const context={document,window:{},navigator:{},crypto:{randomUUID:()=> 'test-id'},localStorage:{getItem:()=> 'test-id',setItem(){}},fetch:async(url,options)=>{calls.push({url,options});return{ok:true,json:async()=>({items:[]})}},setTimeout(){},Date};
  vm.runInNewContext(source('notifications.js'),context);
  await new Promise(setImmediate);
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/^https:\/\/api\.rayssamd\.shop\/api\/notifications\?/);
  assert.equal(calls[0].options.credentials,'include');
  assert.equal(nodes.get('#notificationPanelMeta').textContent,'Tudo lido');
  assert.equal(nodes.get('#notificationPanel').hidden,true);
});

test('old PPP and NGL link paths serve their static pages',()=>{
  const redirects=source('_redirects');
  assert.match(redirects,/\/ngl\/:token \/ngl 200/);
  assert.match(redirects,/\/ppp\/:token \/ppp 200/);
});
function linkFixture(kind, response){
  const nodes=new Map(), calls=[], timers=[];
  const elementFor=id=>{if(!nodes.has(id))nodes.set(id,{...element(),value:'',innerHTML:'',focus(){},setSelectionRange(){}});return nodes.get(id)};
  const document={hidden:false,querySelector:s=>elementFor(s.slice(1)),getElementById:elementFor,addEventListener(){}};
  const token='test_token_fixture_123456';
  const context={document,location:{pathname:'/'+kind+'/'+token},fetch:async(url,options)=>{calls.push({url,options});return {ok:response.ok,status:response.status||200,json:async()=>response.data}},Date,alert(){},addEventListener(){},setInterval(fn,ms){timers.push({fn,ms})}};
  vm.runInNewContext(source(kind+'-link-v12.js'),context);
  return {nodes,calls,timers,token};
}
test('PPP and NGL preserve the invitation token and use the real API origin',async()=>{
  for(const kind of ['ppp','ngl']){
    const f=linkFixture(kind,{ok:true,data:{ok:true,groupName:'Grupo teste',members:[],serverNow:Date.now()}});
    await new Promise(setImmediate);
    assert.equal(f.calls[0].url,'https://api.rayssamd.shop/api/'+kind+'/'+f.token);
    assert.equal(f.calls[0].options.credentials,'omit');
    assert.equal(f.nodes.get('groupName').textContent,'Grupo teste');
    if(kind==='ppp'){assert.equal(f.nodes.get('picker').disabled,false);assert.equal(f.nodes.get('sendBtn').disabled,true);}
    else assert.equal(f.nodes.get('app').classList.contains('hidden'),false);
  }
});
test('NGL distinguishes temporary failure from an expired invitation',async()=>{
  const f=linkFixture('ngl',{ok:false,status:502,data:{}});
  await new Promise(setImmediate);
  assert.equal(f.nodes.get('closedTitle').textContent,'NGL temporariamente indisponível');
  assert.equal(f.nodes.get('retry').hidden,false);
  const closed=linkFixture('ngl',{ok:false,status:404,data:{detail:'Este NGL não está mais ativo.'}});
  await new Promise(setImmediate);
  assert.equal(closed.nodes.get('retry').hidden,true);
});

test('homepage is concise and keeps account, group, shop, wallet and status access',()=>{
 const h=source('inicio.html');
 for(const route of ['membro.html','membro.html#assinaturas','membro.html#loja','membro.html#carteira','suporte.html','canal.html','painel.html'])assert.ok(h.includes('/'+route),route);
 for(const id of ['heroFactState','apiStatus','botStatus','refreshStatus','ownerDrawerAccess','ownerEndAccess','notificationBell'])assert.ok(h.includes('id="'+id+'"'),id);
 assert.doesNotMatch(h,/rsProductPanel|id="pushPrompt"/);
});
test('member pages retain every route, purchase/security controls and manual notifications',()=>{
 const before=source('membro.html');
 for(const route of ['perfil','carteira','loja','assinaturas','pagamentos','notificacoes','conta']){
   assert.ok(before.includes('data-member-route="'+route+'"'));
   assert.ok(before.includes('data-member-page="'+route+'"'));
 }
 for(const id of ['walletAdd','memberPlans','vipPlans','subscriptionList','paymentSummary','memberEnablePush','passwordForm','accountForm','waVerifyBtn','checkoutDialog','rentManageDialog'])assert.ok(before.includes('id="'+id+'"'),id);
 assert.doesNotMatch(before,/id="pushPrompt"|memberSectionHead"><span>\d/);
 assert.ok(before.includes('/member-v13.js'));
});
