(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const $$=s=>[...document.querySelectorAll(s)];
  const API='https://api.rayssamd.shop';
  const request=(path, options={})=>fetch(API+path,{cache:'no-store',credentials:'include',...options});
  function txt(sel,value){const el=$(sel);if(el&&el.textContent!==value)el.textContent=value}
  function state(sel,value){const el=$(sel);if(el){el.classList.toggle('online',value===true);el.classList.toggle('offline',value===false)}}
  function setLiveState(apiOk,botOk){
    txt('#apiStatus',apiOk?'ONLINE':'SEM RESPOSTA');
    txt('#botStatus',botOk===null?'DESCONHECIDO':botOk?'ONLINE':'OFFLINE');
    txt('#heroStatus',botOk===null?'Status indisponível':botOk?'Rayssa online':'Rayssa desconectada');
    txt('#runtimeState',botOk===null?'Sem resposta':botOk?'Online':'Offline');
    txt('#runtimeText',botOk===null?'Não foi possível confirmar a conexão':botOk?'WhatsApp conectado':'Aguardando conexão');
    txt('#heroFactState',botOk===null?'Não confirmado':botOk?'Online':'Offline');
    txt('#statusSummary',apiOk&&botOk?'Operacional':apiOk?'Parcial':'Sem resposta da API');
    state('#heroDot',botOk);state('#runtimeState',botOk);state('#apiDot',apiOk);state('#botDot',botOk);
    state('#statusPulse',apiOk&&botOk);state('#apiStatus',apiOk);state('#botStatus',botOk);
    const updated=$('#statusUpdated');if(updated){const now=new Date();updated.dateTime=now.toISOString();updated.textContent='Verificado às '+now.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});}
  }
  let pendingStatus=null,statusTimer=null;
  function stopStatus(){clearTimeout(statusTimer);statusTimer=null}
  function scheduleStatus(){stopStatus();if(!document.hidden)statusTimer=setTimeout(status,30000)}
  function status(){
    if(document.hidden)return;
    if(pendingStatus)return pendingStatus;
    stopStatus();
    const button=$('#refreshStatus');if(button)button.disabled=true;
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
    pendingStatus=(async()=>{
      try{
        const r=await request('/api/status',{credentials:'omit',signal:controller.signal});
        const d=await r.json();
        if(!r.ok||!d.ok)throw new Error('API');
        setLiveState(true,!!d.botConnected);
      }catch{setLiveState(false,null)}
      finally{clearTimeout(timeout);if(button)button.disabled=false;pendingStatus=null;scheduleStatus()}
    })();
    return pendingStatus;
  }
  document.addEventListener('visibilitychange',()=>document.hidden?stopStatus():status());
  $('#refreshStatus')?.addEventListener('click',status);
  status();

  const buttons=$$('.rsProductNav [data-tab]'),panels=$$('[data-panel]');
  const drawer=$('#siteDrawer'),shade=$('#siteDrawerShade'),openBtn=$('#siteMenuButton'),closeBtn=$('#siteMenuClose'),product=$('#produto');
  let lockedY=0;
  function setTab(name,go=false,focus=false){
    const target=buttons.find(b=>b.dataset.tab===name);if(!target)return;
    buttons.forEach(b=>{const active=b===target;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1});
    panels.forEach(p=>{const active=p.dataset.panel===name;p.hidden=!active;p.classList.toggle('active',active)});
    if(go||focus){target.focus({preventScroll:true});target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
    if(go)product?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
  }
  function openDrawer(){
    if(!drawer||drawer.classList.contains('open'))return;
    lockedY=window.scrollY;drawer.inert=false;drawer.classList.add('open');drawer.setAttribute('aria-hidden','false');shade?.classList.add('open');openBtn?.setAttribute('aria-expanded','true');
    document.body.style.top='-'+lockedY+'px';document.body.classList.add('rsMenuOpen');closeBtn?.focus();
  }
  function closeDrawer(){
    if(!drawer?.classList.contains('open'))return;
    openBtn?.focus({preventScroll:true});drawer.inert=true;drawer.classList.remove('open');drawer.setAttribute('aria-hidden','true');shade?.classList.remove('open');openBtn?.setAttribute('aria-expanded','false');document.body.classList.remove('rsMenuOpen');document.body.style.top='';window.scrollTo({top:lockedY,behavior:'instant'});
  }
  buttons.forEach((b,index)=>{
    b.addEventListener('click',()=>setTab(b.dataset.tab));
    b.addEventListener('keydown',e=>{
      const vertical=matchMedia('(min-width:701px)').matches;
      let next;
      if(e.key==='Home')next=0;else if(e.key==='End')next=buttons.length-1;
      else if(e.key===(vertical?'ArrowDown':'ArrowRight'))next=(index+1)%buttons.length;
      else if(e.key===(vertical?'ArrowUp':'ArrowLeft'))next=(index+buttons.length-1)%buttons.length;
      if(next!==undefined){e.preventDefault();setTab(buttons[next].dataset.tab,false,true)}
    });
  });
  const tablist=$('.rsProductNav');const mq=matchMedia('(min-width:701px)');const orientation=()=>tablist?.setAttribute('aria-orientation',mq.matches?'vertical':'horizontal');orientation();mq.addEventListener?.('change',orientation);
  $$('[data-open-tab]').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.openTab,true)));
  openBtn?.addEventListener('click',openDrawer);closeBtn?.addEventListener('click',closeDrawer);shade?.addEventListener('click',closeDrawer);
  document.addEventListener('keydown',e=>{
    if(!drawer?.classList.contains('open'))return;
    if(e.key==='Escape'){e.preventDefault();closeDrawer()}
    if(e.key==='Tab'){
      const items=[...drawer.querySelectorAll('a[href],button:not([disabled])')].filter(el=>!el.hidden&&el.getClientRects().length);
      const first=items[0],last=items[items.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
    }
  });

  async function accountHeader(){
    try{
      const r=await request('/api/auth/me');if(!r.ok)return;
      const d=await r.json();if(!d.ok||!d.user)return;
      const name=d.user.name||d.user.email?.split('@')[0]||'Membro';
      txt('#drawerAccountName',name);txt('#drawerAccountMeta',d.user.email||'');
      txt('#drawerRole',d.user.isOwner?'CONTA DO DONO':'CONTA RAYSSA');
      const a=$('#drawerAvatar');if(a){
        a.textContent=name.trim().charAt(0).toUpperCase()||'R';
        // Load the avatar only when the person actually opens the menu.
        openBtn?.addEventListener('click',async()=>{
          try{const pr=await request('/api/member/profile'),pd=await pr.json(),av=pd?.profile?.avatarUrl;if(pr.ok&&av){const img=document.createElement('img');img.alt='Foto de perfil';img.src=av;img.onload=()=>{a.replaceChildren(img);a.classList.add('hasImage')}}}catch{}
        },{once:true});
      }
      const ownerDrawer=$('#ownerDrawerAccess');if(ownerDrawer)ownerDrawer.hidden=!d.user.isOwner;
      const ownerEnd=$('#ownerEndAccess');if(ownerEnd)ownerEnd.hidden=!d.user.isOwner;
    }catch{}
  }
  accountHeader();
})();
