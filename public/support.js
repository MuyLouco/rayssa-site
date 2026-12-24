(async()=>{
  try{
    const r=await fetch('/api/support/profile',{cache:'no-store',credentials:'same-origin'});
    const d=await r.json();
    if(!r.ok||!d?.ok||!d?.profile)return;
    const p=d.profile,a=document.getElementById('supportProfileAvatar'),n=document.getElementById('supportProfileName');
    if(n&&p.displayName)n.textContent=p.displayName;
    if(!a)return;
    const initial=String(p.displayName||'Luis').trim().charAt(0).toUpperCase()||'L';
    a.textContent=initial;
    if(!p.avatarUrl)return;
    const img=document.createElement('img');img.alt='Foto do atendimento';
    img.src=p.avatarUrl+(p.avatarUrl.includes('?')?'&':'?')+'v=owner1';
    img.onload=()=>{a.replaceChildren(img);a.classList.add('hasImage')};
    img.onerror=()=>{a.textContent=initial;a.classList.remove('hasImage')};
  }catch{}
})();
