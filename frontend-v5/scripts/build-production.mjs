import {build} from "esbuild";
import {readFile,writeFile,mkdir,copyFile,cp,rm} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
const raw=process.env.GITHUB_SHA||createHash("sha256").update(String(Date.now())).digest("hex");
if(!/^[0-9a-f]{12,64}$/.test(raw))throw Error("Identificador de release inválido");
const version=raw.slice(0,12);
const root=resolve(import.meta.dirname,".."),out=resolve(root,"publish");
const release="/rayssa-release/"+version;
const releaseDir=resolve(out,"rayssa-release",version);
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
// One complete, clean artifact: preserve PPP/NGL, support and PWA files,
// then overwrite every React entrypoint with the same build.
await cp(resolve(root,"../public"),out,{recursive:true});
await mkdir(releaseDir,{recursive:true});
await mkdir(resolve(out,"fonts"),{recursive:true});
await copyFile(resolve(root,"node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2"),resolve(out,"fonts/geist.woff2"));
await copyFile(resolve(root,"node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2"),resolve(out,"fonts/manrope.woff2"));
await build({stdin:{contents:'import React from "react";import {createRoot} from "react-dom/client";import Rayssa from "./components/Rayssa";createRoot(document.getElementById("root")).render(<Rayssa/>);',resolveDir:root,loader:"tsx"},bundle:true,minify:true,jsx:"automatic",platform:"browser",format:"iife",define:{"process.env.NODE_ENV":'"production"'},outfile:resolve(releaseDir,"rayssa-v5.js")});
await copyFile(resolve(root,"app/production.css"),resolve(releaseDir,"rayssa-v5.css"));
await build({stdin:{contents:'import React from "react";import {createRoot} from "react-dom/client";import Owner from "./components/Owner";createRoot(document.getElementById("root")).render(<Owner/>);',resolveDir:root,loader:"tsx"},bundle:true,minify:true,jsx:"automatic",platform:"browser",format:"iife",define:{"process.env.NODE_ENV":'"production"',__RAYSSA_CONTROLLER__:JSON.stringify(release+"/painel.js")},outfile:resolve(releaseDir,"rayssa-owner-v5.js")});
await copyFile(resolve(root,"app/owner.css"),resolve(releaseDir,"rayssa-owner-v5.css"));
await copyFile(resolve(root,"components/owner-controller.js"),resolve(releaseDir,"painel.js"));
// Keep mutable legacy aliases current for already cached HTML. New HTML
// references only versioned JS/CSS; no dependence on query-string caching.
for(const name of ["rayssa-v5.js","rayssa-v5.css","rayssa-owner-v5.js","rayssa-owner-v5.css","painel.js"])await copyFile(resolve(releaseDir,name),resolve(out,name));
await copyFile(resolve(releaseDir,"painel.js"),resolve(out,"painel-"+version+".js"));
const html=(owner=false)=>`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#111112"><meta name="rayssa-version" content="${version}">${owner?'<meta name="robots" content="noindex">':''}<title>${owner?'Administração · Rayssa':'Rayssa — Seu grupo. Em sintonia.'}</title><meta name="description" content="Gestão de grupos no WhatsApp."><link rel="icon" href="/rayssa-app-192.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="${release}/rayssa-v5.css">${owner?`<link rel="stylesheet" href="${release}/rayssa-owner-v5.css">`:''}<script defer src="/rayssa-release-check.js"></script></head><body><div id="root"></div><noscript>Ative o JavaScript para acessar a Rayssa.</noscript><script defer src="${release}/${owner?'rayssa-owner-v5.js':'rayssa-v5.js'}"></script></body></html>`;
for(const name of ["nova.html","inicio.html","index.html","membro.html"])await writeFile(resolve(out,name),html());
await writeFile(resolve(out,"painel.html"),html(true));
await writeFile(resolve(out,"rayssa-version.json"),JSON.stringify({version})+"\n");
console.log("Release Rayssa:",version);
