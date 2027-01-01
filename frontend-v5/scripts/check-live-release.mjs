// Run after Wrangler deploy; checks the canonical domain, not just the upload log.
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {readFile} from "node:fs/promises";
const {version}=JSON.parse(await readFile(new URL("../publish/rayssa-version.json",import.meta.url),"utf8"));
if(process.env.GITHUB_SHA)assert.equal(version,process.env.GITHUB_SHA.slice(0,12));
const origin="https://rayssamd.shop";
const base="/rayssa-release/"+version+"/";
async function get(path){
 const response=await fetch(origin+path,{signal:AbortSignal.timeout(12000)});
 assert(response.ok,path+" HTTP "+response.status);
 return response;
}
function fresh(response,path){
 assert.match(response.headers.get("cache-control")||"",/\bno-store\b/i,path+" cache-control");
}
async function check(){
 const routes=["/","/index.html","/inicio","/inicio.html","/membro","/membro.html","/nova","/painel","/painel.html"];
 const results=await Promise.all(routes.map(async path=>{
  const response=await get(path);const html=await response.text();
  assert(html.includes('name="rayssa-version" content="'+version+'"'),path+" recebeu "+(html.match(/name="rayssa-version" content="([^"]+)"/)?.[1]||html.match(/rayssa-v5\.js\?v=([^"]+)/)?.[1]||"versão sem identificação")+", esperado "+version);
  fresh(response,path);
  assert(html.includes(base+(path.startsWith("/painel")?"rayssa-owner-v5.js":"rayssa-v5.js")),path+" bundle incorreto");
  return path;
 }));
 const manifest=await get("/rayssa-version.json");fresh(manifest,"rayssa-version.json");assert.equal((await manifest.json()).version,version);
 for(const name of ["rayssa-v5.js","rayssa-v5.css","rayssa-owner-v5.js","rayssa-owner-v5.css","painel.js"]){
  const response=await get(base+name);assert.match(response.headers.get("content-type")||"",name.endsWith(".css")?/text\/css/i:/javascript/i,name);assert.match(response.headers.get("cache-control")||"",/\bimmutable\b/i,name);await response.arrayBuffer();
 }
 for(const name of ["/sw.js","/rayssa-release-check.js"]){const response=await get(name);fresh(response,name);assert.match(response.headers.get("content-type")||"",/javascript/i,name);await response.text()}
 console.log("OK domínio real",origin,"release",version,"rotas:",results.join(", "));
}
for(let attempt=1;attempt<=6;attempt++){
 try{await check();break}catch(error){console.warn("Tentativa "+attempt+"/6:",error.message);if(attempt===6)throw error;await delay(10000)}
}
