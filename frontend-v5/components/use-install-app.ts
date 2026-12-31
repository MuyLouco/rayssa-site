"use client";
import {useEffect,useState} from "react";

type NativePrompt=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:"accepted"|"dismissed"}>};
const DISMISS_KEY="rayssa-install-dismissed-v1";
const standalone=()=>window.matchMedia("(display-mode: standalone)").matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;

export function useInstallApp(enabled:boolean){
 const [nativePrompt,setNativePrompt]=useState<NativePrompt|null>(null);
 const [manual,setManual]=useState<"ios"|"android"|null>(null);
 const [dismissed,setDismissed]=useState(true);
 const [installed,setInstalled]=useState(false);
 const [help,setHelp]=useState(false);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  try{setDismissed(localStorage.getItem(DISMISS_KEY)==="1")}catch{setDismissed(false)}
  const mode=window.matchMedia("(display-mode: standalone)");
  const updateMode=()=>setInstalled(standalone());
  updateMode();
  const ua=navigator.userAgent;
  if(/iPad|iPhone|iPod/i.test(ua)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1))setManual("ios");
  else if(/Android/i.test(ua))setManual("android");
  const onPrompt=(e:Event)=>{e.preventDefault();setNativePrompt(e as NativePrompt)};
  const onInstalled=()=>{setInstalled(true);setNativePrompt(null);setHelp(false)};
  window.addEventListener("beforeinstallprompt",onPrompt);
  window.addEventListener("appinstalled",onInstalled);
  mode.addEventListener?.("change",updateMode);
  return()=>{window.removeEventListener("beforeinstallprompt",onPrompt);window.removeEventListener("appinstalled",onInstalled);mode.removeEventListener?.("change",updateMode)};
 },[]);
 // The same service worker already handles push. Registration never requests notification permission.
 useEffect(()=>{if(enabled&&window.isSecureContext&&"serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(()=>{})},[enabled]);
 const dismiss=()=>{setDismissed(true);setHelp(false);try{localStorage.setItem(DISMISS_KEY,"1")}catch{}};
 const install=async()=>{
  if(!nativePrompt){setHelp(true);return}
  if(busy)return;
  setBusy(true);setHelp(false);
  try{
   await nativePrompt.prompt();
   const choice=await nativePrompt.userChoice;
   if(choice.outcome==="accepted")setInstalled(true);
   else setDismissed(true);
  }catch{setHelp(true)}
  finally{setNativePrompt(null);setBusy(false)}
 };
 const helpText=manual==="ios"?"No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.": "Abra o menu do navegador e procure Instalar app ou Adicionar à tela inicial, se disponível.";
 return {visible:enabled&&!dismissed&&!installed&&(!!nativePrompt||!!manual||help),busy,help,helpText,install,dismiss};
}
