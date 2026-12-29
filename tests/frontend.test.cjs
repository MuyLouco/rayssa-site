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
