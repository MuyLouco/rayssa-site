const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const API_BASE='https://api.rayssamd.shop';

function txt(sel,value){const el=$(sel);if(el)el.textContent=value}
function cls(sel,base,state){const el=$(sel);if(el)el.className=`${base}${state?` ${state}`:''}`}

function setLiveState(apiOk,botOk){
  txt('#apiStatus',apiOk?'ONLINE':'OFFLINE');
  txt('#botStatus',botOk?'ONLINE':'OFFLINE');
  txt('#heroStatus',botOk?'RAYSSA ONLINE':'RAYSSA OFFLINE');
  txt('#runtimeState',botOk?'LIVE':'WAIT');
  txt('#runtimeText',botOk?'WhatsApp conectado':'Aguardando conexão');
  txt('#heroFactState',botOk?'ONLINE':'OFFLINE');
  txt('#phoneState',botOk?'online':'offline');
  txt('#statusSummary',apiOk&&botOk?'OPERACIONAL':apiOk?'PARCIAL':'INDISPONÍVEL');
  cls('#heroDot','rsStatusDot',botOk?'online':'offline');
  cls('#apiDot','rsServiceDot',apiOk?'online':'offline');
  cls('#botDot','rsServiceDot',botOk?'online':'offline');
  cls('#statusPulse','',apiOk&&botOk?'online':'offline');
  const api=$('#apiStatus'),bot=$('#botStatus');
  if(api)api.className=apiOk?'online':'offline';
  if(bot)bot.className=botOk?'online':'offline';
}

async function status(){
  try{
    const r=await fetch(API_BASE+'/api/status',{cache:'no-store',credentials:'include'});
    const d=await r.json();
    setLiveState(!!d.ok,!!d.botConnected);
  }catch{setLiveState(false,false)}
}

function motion(){
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce){$$('.rsReveal').forEach(el=>el.classList.add('is-visible'));return}
  const io=new IntersectionObserver(entries=>entries.forEach(e=>{
    if(!e.isIntersecting)return;
    const delay=Number(e.target.dataset.delay||0);
    setTimeout(()=>e.target.classList.add('is-visible'),delay);
    io.unobserve(e.target);
  }),{threshold:.12,rootMargin:'0px 0px -4%'});
  $$('.rsReveal').forEach(el=>io.observe(el));

  const pointer=$('.rsPointer');
  if(pointer&&matchMedia('(pointer:fine)').matches){
    let raf=0,x=0,y=0;
    addEventListener('pointermove',e=>{x=e.clientX;y=e.clientY;if(raf)return;raf=requestAnimationFrame(()=>{pointer.style.left=x+'px';pointer.style.top=y+'px';pointer.style.opacity='1';raf=0})},{passive:true});
    addEventListener('pointerleave',()=>pointer.style.opacity='0',{passive:true});
  }
}

motion();
status();
setInterval(status,15000);


function productNavigation(){
  const buttons=[...document.querySelectorAll('.rsProductNav [data-tab]')];
  const panels=[...document.querySelectorAll('[data-panel]')];
  const drawer=document.querySelector('#siteDrawer');
  const shade=document.querySelector('#siteDrawerShade');
  const openBtn=document.querySelector('#siteMenuButton');
  const closeBtn=document.querySelector('#siteMenuClose');
  const product=document.querySelector('#produto');

  function setTab(name,scroll=false){
    buttons.forEach(b=>b.classList.toggle('active',b.dataset.tab===name));
    panels.forEach(p=>p.classList.toggle('active',p.dataset.panel===name));
    closeDrawer();
    if(scroll&&product) product.scrollIntoView({behavior:'smooth',block:'start'});
  }
  let lockedY=0;
  function openDrawer(){if(!drawer)return;lockedY=window.scrollY;drawer.classList.add('open');shade?.classList.add('open');drawer.setAttribute('aria-hidden','false');openBtn?.setAttribute('aria-expanded','true');document.body.style.top=`-${lockedY}px`;document.body.classList.add('rsMenuOpen')}
  function closeDrawer(){if(!drawer)return;const wasOpen=drawer.classList.contains('open');drawer.classList.remove('open');shade?.classList.remove('open');drawer.setAttribute('aria-hidden','true');openBtn?.setAttribute('aria-expanded','false');document.body.classList.remove('rsMenuOpen');document.body.style.top='';if(wasOpen)window.scrollTo(0,lockedY)}
  buttons.forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab,true)));
  document.querySelectorAll('[data-open-tab]').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.openTab,true)));
  openBtn?.addEventListener('click',openDrawer);closeBtn?.addEventListener('click',closeDrawer);shade?.addEventListener('click',closeDrawer);
  addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer()});
}
productNavigation();


async function accountHeader(){
  try{
    const r=await fetch(API_BASE+'/api/auth/me',{cache:'no-store',credentials:'include'}); if(!r.ok)return;
    const d=await r.json(); if(!d.ok||!d.user)return;
    const name=d.user.name||d.user.email.split('@')[0]||'Membro';
    txt('#drawerAccountName',name);txt('#drawerAccountMeta',d.user.email);
    txt('#drawerRole',d.user.isOwner?'CONTA DO DONO':'CONTA RAYSSA');
    const a=$('#drawerAvatar');if(a){a.textContent=name.trim().charAt(0).toUpperCase()||'R';try{const pr=await fetch(API_BASE+'/api/member/profile',{cache:'no-store',credentials:'include'}),pd=await pr.json();const av=pd?.profile?.avatarUrl;if(av){const img=document.createElement('img');img.alt='Foto de perfil';img.src=av+(av.includes('?')?'&':'?')+'v='+Date.now();img.onload=()=>{a.textContent='';a.appendChild(img);a.classList.add('hasImage')}}}catch{}}
    const mini=$('.rsMemberMini');if(mini)mini.textContent='MINHA CONTA';
    const ownerDrawer=$('#ownerDrawerAccess');if(ownerDrawer)ownerDrawer.hidden=!d.user.isOwner;
    const ownerEnd=$('#ownerEndAccess');if(ownerEnd)ownerEnd.hidden=!d.user.isOwner;
    document.body.classList.toggle('rsOwnerSignedIn',Boolean(d.user.isOwner));
  }catch{}
}
accountHeader();


function premiumInteractions(){
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('button,a').forEach(el=>{
    if(el.dataset.rsInteractive)return;el.dataset.rsInteractive='1';
    el.addEventListener('pointerdown',()=>el.classList.add('rsPressed'),{passive:true});
    const clear=()=>el.classList.remove('rsPressed');el.addEventListener('pointerup',clear,{passive:true});el.addEventListener('pointercancel',clear,{passive:true});el.addEventListener('pointerleave',clear,{passive:true});
  });
  if(!reduce){
    const hero=document.querySelector('.rsHero');
    if(hero&&matchMedia('(pointer:fine)').matches){hero.addEventListener('pointermove',e=>{const r=hero.getBoundingClientRect();hero.style.setProperty('--mx',`${((e.clientX-r.left)/r.width)*100}%`);hero.style.setProperty('--my',`${((e.clientY-r.top)/r.height)*100}%`)},{passive:true})}
  }
}
premiumInteractions();
