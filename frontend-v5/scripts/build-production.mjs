import {build} from "esbuild";
import {readFile,writeFile,mkdir,copyFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
const version=(process.env.GITHUB_SHA||createHash("sha256").update(String(Date.now())).digest("hex")).slice(0,12);
const root=resolve(import.meta.dirname,".."),out=resolve(root,"publish");
await mkdir(resolve(out,"fonts"),{recursive:true});
// Include the existing PWA assets in the local/CI production preview.
for(const name of ["manifest.webmanifest","sw.js","rayssa-app-192.png","rayssa-app-512.png","rayssa-badge-96.png"])await copyFile(resolve(root,"../public",name),resolve(out,name));
await copyFile(resolve(root,"node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2"),resolve(out,"fonts/geist.woff2"));
await copyFile(resolve(root,"node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2"),resolve(out,"fonts/manrope.woff2"));
await build({stdin:{contents:'import React from "react";import {createRoot} from "react-dom/client";import Rayssa from "./components/Rayssa";createRoot(document.getElementById("root")).render(<Rayssa/>);',resolveDir:root,loader:"tsx"},bundle:true,minify:true,jsx:"automatic",platform:"browser",format:"iife",define:{"process.env.NODE_ENV":'"production"'},outfile:resolve(out,"rayssa-v5.js")});
await writeFile(resolve(out,"rayssa-v5.css"),await readFile(resolve(root,"app/production.css")));
const html='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#111112"><title>Rayssa — Seu grupo. Em sintonia.</title><meta name="description" content="Gestão de grupos no WhatsApp."><link rel="icon" href="/rayssa-app-192.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="/rayssa-v5.css?v='+version+'"></head><body><div id="root"></div><noscript>Ative o JavaScript para acessar a Rayssa.</noscript><script defer src="/rayssa-v5.js?v='+version+'"></script></body></html>';
for(const name of ["nova.html","inicio.html","index.html","membro.html"])await writeFile(resolve(out,name),html);
await build({stdin:{contents:'import React from "react";import {createRoot} from "react-dom/client";import Owner from "./components/Owner";createRoot(document.getElementById("root")).render(<Owner/>);',resolveDir:root,loader:"tsx"},bundle:true,minify:true,jsx:"automatic",platform:"browser",format:"iife",define:{"process.env.NODE_ENV":'"production"',__RAYSSA_CONTROLLER__:JSON.stringify("/painel-"+version+".js")},outfile:resolve(out,"rayssa-owner-v5.js")});
await writeFile(resolve(out,"rayssa-owner-v5.css"),await readFile(resolve(root,"app/owner.css")));
await writeFile(resolve(out,"painel.html"),'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#111112"><meta name="robots" content="noindex"><title>Administração · Rayssa</title><link rel="icon" href="/rayssa-app-192.png"><link rel="stylesheet" href="/rayssa-v5.css?v='+version+'"><link rel="stylesheet" href="/rayssa-owner-v5.css?v='+version+'"></head><body><div id="root"></div><noscript>Ative o JavaScript para acessar o painel.</noscript><script defer src="/rayssa-owner-v5.js?v='+version+'"></script></body></html>');
await copyFile(resolve(root,"components/owner-controller.js"),resolve(out,"painel.js"));

await copyFile(resolve(root,"components/owner-controller.js"),resolve(out,"painel-"+version+".js"));
