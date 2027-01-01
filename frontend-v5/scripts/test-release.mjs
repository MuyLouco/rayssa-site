import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import vm from "node:vm";
const root=resolve(import.meta.dirname,".."),out=resolve(root,"publish");
const read=name=>readFile(resolve(out,name),"utf8");
const {version}=JSON.parse(await read("rayssa-version.json"));
assert.match(version,/^[a-f0-9]{12}$/);
if(process.env.GITHUB_SHA)assert.equal(version,process.env.GITHUB_SHA.slice(0,12));
const base="/rayssa-release/"+version+"/";
for(const file of ["index.html","inicio.html","membro.html","nova.html","painel.html"]){
 const html=await read(file);
 assert(html.includes('name="rayssa-version" content="'+version+'"'),file);
 assert(html.includes('src="/rayssa-release-check.js"'),file);
 const refs=[...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(m=>m[1]).filter(p=>p!=="/rayssa-release-check.js");
 assert.equal(refs.length,file==="painel.html"?3:2,file);
 for(const ref of refs){assert(ref.startsWith(base),ref);assert((await read(ref.slice(1))).length>100,ref)}
}
for(const name of ["rayssa-v5.js","rayssa-v5.css","rayssa-owner-v5.js","rayssa-owner-v5.css","painel.js"])assert.equal(await read(name),await read(base.slice(1)+name));
assert((await read(base.slice(1)+"rayssa-owner-v5.js")).includes(base+"painel.js"));
assert.match(await read("_redirects"),/\/ngl\/:token/);
assert.match(await read("_redirects"),/\/ppp\/:token/);
const headers=await read("_headers");
for(const path of ["/","/membro*","/painel*","/rayssa-version.json","/sw.js","/rayssa-release-check.js"]){
 const block=headers.split("\n\n").find(b=>b.split("\n").includes(path));
 assert(block?.includes("Cache-Control: no-store"),path);
}
assert.match(headers,/\/rayssa-release\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
const guard=await read("rayssa-release-check.js");
const newer="0123456789ab";
async function fixture({mounted=true,remote=newer,href="https://example.test/membro?keep=1#overview",reject=false}={}){
 const nodes=new Map(),events={},calls=[],children=[];
 function element(){return {style:{},append(...items){this.children=items},setAttribute(){},remove(){nodes.delete(this.id)}}}
 const document={hidden:false,querySelector:()=>({content:version}),getElementById:id=>id==="root"?{hasChildNodes:()=>mounted}:nodes.get(id),
 createElement:element,body:{append(node){nodes.set(node.id,node);children.push(node)}},addEventListener:(name,fn)=>events[name]=fn};
 const location={href,replace:next=>calls.push(["replace",next])};
 const context={document,location,URL,AbortSignal,Date,history:{state:{},replaceState:(_s,_t,u)=>calls.push(["history",String(u)])},navigator:{serviceWorker:{register:async(...args)=>{calls.push(["register",...args])}}},
 window:{addEventListener:(name,fn)=>events[name]=fn},setInterval:()=>{},fetch:async(path,opts)=>{calls.push(["fetch",path,opts.cache]);if(reject)throw Error("offline");return {ok:true,json:async()=>({version:remote})}}};
 vm.runInNewContext(guard,context);
 await new Promise(setImmediate);
 return {nodes,events,calls,children,document};
}
let f=await fixture();
assert(!f.calls.some(c=>c[0]==="replace"),"mounted app must never reload itself");
let notice=f.nodes.get("rayssa-update-notice");
assert(notice);assert.equal(notice.children[1].textContent,"Atualizar");
notice.children[1].onclick();
assert.equal(f.calls.find(c=>c[0]==="replace")[1],"https://example.test/membro?keep=1&_rayssa_build="+newer+"#overview");
f=await fixture({mounted:false});
assert(f.calls.some(c=>c[0]==="replace"),"recover an empty root once");
f=await fixture({mounted:false,href:"https://example.test/painel?_rayssa_build="+newer+"#diagnostics"});
assert(!f.calls.some(c=>c[0]==="replace"),"no reload loop");
assert(f.nodes.has("rayssa-update-notice"));
f=await fixture({remote:version});
assert(!f.nodes.has("rayssa-update-notice"));
assert(f.calls.some(c=>c[0]==="fetch"&&c[2]==="no-store"));
assert.equal(f.calls.find(c=>c[0]==="register")[2].updateViaCache,"none");
f=await fixture({reject:true});
assert(!f.nodes.has("rayssa-update-notice"));
f=await fixture({remote:"invalid"});
assert(!f.nodes.has("rayssa-update-notice"));
f=await fixture({remote:newer});
f.nodes.get("rayssa-update-notice").children[2].onclick();
f.events.visibilitychange();await new Promise(setImmediate);
assert(!f.nodes.has("rayssa-update-notice"),"respect dismissal on this page");
const handlers={},fetches=[];
vm.runInNewContext(await read("sw.js"),{self:{location:{origin:"https://example.test"},addEventListener:(type,fn)=>handlers[type]=fn},URL,fetch:(request,opts)=>{fetches.push(opts.cache);return Promise.resolve({})}});
for(const [url,method,mode,expected] of [
 ["https://example.test/membro","GET","navigate",true],
 ["https://example.test/rayssa-version.json","GET","cors",true],
 ["https://example.test/rayssa-v5.js?v=5.1","GET","cors",true],
 ["https://example.test"+base+"rayssa-v5.js","GET","cors",false],
 ["https://api.rayssamd.shop/api/status","GET","cors",false],
 ["https://example.test/api/payment","POST","cors",false]
]){
 let handled=false;handlers.fetch({request:{url,method,mode},respondWith:()=>{handled=true}});assert.equal(handled,expected,url);
}
assert.deepEqual(fetches,["no-store","no-store","no-store"]);
assert.equal(typeof handlers.push,"function");assert.equal(typeof handlers.notificationclick,"function");
console.log("OK: release único, aliases, headers, guard (atualização, offline, sem loop), worker e notificações");
