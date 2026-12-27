(()=>{
  const API_BASE='https://api.rayssamd.shop';
  const apiFetch=(path,options={})=>fetch(API_BASE+path,{...options,credentials:'include'});
  const card=document.getElementById('waVerifyCard'),btn=document.getElementById('waVerifyBtn'),title=document.getElementById('waVerifyTitle'),txt=document.getElementById('waVerifyText'),st=document.getElementById('waVerifyStatus');
  const dlg=document.getElementById('waAppChoiceDialog'),close=document.getElementById('waAppChoiceClose'),normal=document.getElementById('waOpenNormal'),business=document.getElementById('waOpenBusiness'),hint=document.getElementById('waChoiceHint');
  if(!card||!btn)return;
  document.querySelector('[data-member-page="perfil"]')?.appendChild(card);
  let timer=null,deadline=0,currentVerified=false;
  function stop(){if(timer){clearInterval(timer);timer=null}}
  function syncPhoneInput(phone=''){
    const input=document.getElementById('accountWhatsappInput');
    if(input&&phone)input.value=phone;
    window.dispatchEvent(new CustomEvent('rayssa:whatsapp-verified',{detail:{phone}}));
  }
  function paint(d){
    const p=d?.profile||d,verified=!!(p?.whatsappVerified||p?.verified);currentVerified=verified;
    if(verified){card.classList.add('verified');title.textContent='WhatsApp verificado';txt.textContent=p.whatsapp?('Número vinculado: +'+p.whatsapp):'Número confirmado com sucesso.';btn.textContent='Trocar WhatsApp';btn.disabled=false;st.textContent='';stop();syncPhoneInput(p.whatsapp||'');return true}
    card.classList.remove('verified');title.textContent='Verificação rápida';txt.textContent='Confirme seu número enviando uma única mensagem para a Rayssa.';btn.textContent='Verificar WhatsApp';btn.disabled=false;return false;
  }
  function appLinks(phone,message){
    const text=encodeURIComponent(message), web=`https://wa.me/${phone}?text=${text}`;
    const android=/Android/i.test(navigator.userAgent);
    return android?{
      normal:`intent://send?phone=${phone}&text=${text}#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=${encodeURIComponent(web)};end`,
      business:`intent://send?phone=${phone}&text=${text}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(web)};end`
    }:{normal:`whatsapp://send?phone=${phone}&text=${text}`,business:`whatsapp-smb://send?phone=${phone}&text=${text}`,fallback:web};
  }
  function showChoice(d){
    const phone=String(d.verifyPhone||'').replace(/\D/g,''),message=String(d.message||'');
    const links=appLinks(phone,message);normal.href=links.normal;business.href=links.business;
    if(hint)hint.textContent='Escolha o aplicativo que contém o número que você quer vincular.';
    if(typeof dlg?.showModal==='function')dlg.showModal();
  }
  async function status(){
    try{const r=await apiFetch('/api/member/whatsapp/verification/status',{cache:'no-store',credentials:'same-origin'}),d=await r.json();if(r.ok&&d.ok&&paint(d))return true;
      if(deadline&&Date.now()>deadline){stop();deadline=0;btn.disabled=false;btn.textContent=currentVerified?'Trocar WhatsApp':'Gerar novo código';st.textContent='O código expirou. Gere outro para tentar novamente.'}
    }catch{}return false;
  }
  async function start(){
    const phoneInput=document.getElementById('accountWhatsappInput');
    const phone=String(phoneInput?.value||'').replace(/\D/g,'');
    if(phone.length<10||phone.length>15){st.textContent='Digite seu número completo com DDD e código do país.';phoneInput?.focus();return}
    btn.disabled=true;st.textContent='Gerando verificação…';
    try{const r=await apiFetch('/api/member/whatsapp/verification/start',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({phone})}),d=await r.json();if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível iniciar a verificação.');
      deadline=Number(d.expiresAt||0);st.textContent='Envie a mensagem pelo WhatsApp do número informado: +'+phone+'. A Rayssa confirma automaticamente.';btn.textContent='Aguardando mensagem…';showChoice(d);stop();timer=setInterval(status,1500);
    }catch(e){btn.disabled=false;btn.textContent=currentVerified?'Trocar WhatsApp':'Verificar WhatsApp';st.textContent=e.message}
  }
  btn.addEventListener('click',start);close?.addEventListener('click',()=>dlg?.close());
  normal?.addEventListener('click',()=>{if(hint)hint.textContent='Aguardando a mensagem pelo WhatsApp normal…'});
  business?.addEventListener('click',()=>{if(hint)hint.textContent='Aguardando a mensagem pelo WhatsApp Business…'});
  apiFetch('/api/member/whatsapp/verification/status',{cache:'no-store',credentials:'same-origin'}).then(r=>r.json()).then(d=>{
    const verified=paint(d);
    if(!verified&&d?.pending){deadline=Number(d.expiresAt||0);btn.disabled=false;btn.textContent='Abrir WhatsApp';st.textContent='Há uma verificação pendente. Você pode gerar outra se precisar.';stop();timer=setInterval(status,1500)}
  }).catch(()=>{});
  window.addEventListener('focus',()=>setTimeout(status,350));
})();

// Deploy trigger: publish WhatsApp verification fix.
