(async () => {
  const API_BASE='https://api.rayssamd.shop';
  const apiFetch=(path,options={})=>fetch(API_BASE+path,{...options,credentials:'include'});

  async function readApiJson(res, fallback='Não foi possível concluir esta ação.') {
    const type=String(res.headers.get('content-type')||'').toLowerCase();
    if(type.includes('application/json')) return res.json();
    const text=await res.text().catch(()=> '');
    if(/^\s*<!doctype|^\s*<html/i.test(text)) throw new Error(fallback);
    try{return JSON.parse(text)}catch{throw new Error(fallback)}
  }

  let memberUser=null;
  let passwordSetupReady=false;
  let memberProfileCache=null;
  async function getMemberProfile(force=false){
    if(memberProfileCache&&!force)return memberProfileCache;
    const r=await apiFetch('/api/member/profile',{cache:'no-store',credentials:'same-origin'}),d=await r.json().catch(()=>({}));
    if(!r.ok||!d.ok)throw new Error('Não foi possível carregar seu perfil.');
    memberProfileCache=d.profile||{};return memberProfileCache;
  }
  async function requireVerifiedWhatsapp(){
    const p=await getMemberProfile(true);
    if(p.whatsappVerified&&String(p.whatsapp||'').replace(/\D/g,'').length>=10)return p;
    location.hash='conta';renderRoute();
    setTimeout(()=>document.querySelector('#waVerifyCard')?.scrollIntoView({behavior:'smooth',block:'center'}),120);
    throw new Error('Verifique seu WhatsApp antes de comprar.');
  }
  function applyAvatar(url,name='R'){
    const avatar=document.querySelector('#memberAvatar');if(!avatar)return
    avatar.replaceChildren();avatar.classList.toggle('hasImage',!!url)
    if(url){const img=document.createElement('img');img.src=url;img.alt='Foto de perfil';avatar.appendChild(img)}else avatar.textContent=String(name||'R').trim().charAt(0).toUpperCase()||'R'
  }
  try {
    const authRes=await apiFetch('/api/auth/me',{cache:'no-store'});
    const authData=await authRes.json().catch(()=>({}));
    if(!authRes.ok||!authData.ok||!authData.user){location.replace('/?next='+encodeURIComponent(location.pathname+location.hash));return}
    memberUser=authData.user;
    passwordSetupReady=authData.passwordSetupReady===true;
    const display=memberUser.name||memberUser.email.split('@')[0]||'Membro';
    applyAvatar('',display);
    const ident=document.querySelector('#memberIdentity'); if(ident)ident.textContent=display;
    const mail=document.querySelector('#memberEmail'); if(mail)mail.textContent=memberUser.email;
    const accMail=document.querySelector('#accountEmail'); if(accMail)accMail.textContent=memberUser.email;
    renderPasswordSettings();
  } catch { location.replace('/?next='+encodeURIComponent(location.pathname+location.hash)); return }
  function renderPasswordSettings(){
    if(!memberUser)return;
    const card=document.querySelector('#passwordSecurityCard'),form=document.querySelector('#passwordForm'),reauth=document.querySelector('#passwordReauth'),currentRow=document.querySelector('#currentPasswordRow'),current=document.querySelector('#currentPassword'),method=document.querySelector('#accountLoginMethod');
    const hasPassword=memberUser.hasPassword===true,google=memberUser.googleLinked===true;
    if(method)method.textContent=google&&hasPassword?'Google + e-mail e senha':google?'Google':hasPassword?'E-mail e senha':memberUser.provider==='google'?'Google':'E-mail e senha';
    if(!card||!form||!reauth||!currentRow||!current)return;
    card.hidden=!hasPassword&&!google;
    document.querySelector('#passwordTitle').textContent=hasPassword?'Alterar senha':'Criar uma senha';
    document.querySelector('#passwordDescription').textContent=google?'Continue usando o Google ou entre com e-mail e senha na mesma conta.':'Atualize a senha de acesso à sua conta.';
    document.querySelector('#passwordState').textContent=hasPassword?'Senha ativa':'Sem senha';
    document.querySelector('#savePassword').textContent=hasPassword?'Alterar senha':'Criar senha';
    currentRow.hidden=!hasPassword;current.required=hasPassword;
    form.hidden=!hasPassword&&!passwordSetupReady;
    reauth.hidden=hasPassword||passwordSetupReady;
  }
  const passwordForm=document.querySelector('#passwordForm');
  const passwordStatus=document.querySelector('#passwordStatus');
  const newPassword=document.querySelector('#newPassword'),confirmPassword=document.querySelector('#confirmPassword');
  document.querySelector('#memberPasswordToggle')?.addEventListener('click',()=>{
    const visible=newPassword.type==='password';newPassword.type=visible?'text':'password';confirmPassword.type=visible?'text':'password';
    const btn=document.querySelector('#memberPasswordToggle');btn.textContent=visible?'Ocultar':'Mostrar';btn.setAttribute('aria-label',visible?'Ocultar senha':'Mostrar senha');
  });
  passwordForm?.addEventListener('submit',async e=>{
    e.preventDefault();passwordStatus.textContent='';passwordStatus.classList.remove('success');
    if(newPassword.value!==confirmPassword.value){passwordStatus.textContent='As senhas não conferem.';return;}
    const btn=document.querySelector('#savePassword');btn.disabled=true;
    try{
      const response=await apiFetch('/api/auth/password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:newPassword.value,currentPassword:document.querySelector('#currentPassword').value})});
      const d=await readApiJson(response,'Não foi possível salvar a senha.');
      if(!response.ok||!d.ok){
        if(d.error==='google_reauth_required'){passwordSetupReady=false;passwordForm.reset();renderPasswordSettings();}
        throw new Error(({weak_password:'Use entre 12 e 128 caracteres.',invalid_current_password:'A senha atual está incorreta.',google_reauth_required:'Confirme novamente sua conta Google.',unauthorized:'Sua sessão expirou. Entre novamente.'})[d.error]||'Não foi possível salvar a senha. Tente novamente.');
      }
      memberUser=d.user;passwordSetupReady=false;passwordForm.reset();newPassword.type='password';confirmPassword.type='password';const toggle=document.querySelector('#memberPasswordToggle');toggle.textContent='Mostrar';toggle.setAttribute('aria-label','Mostrar senha');renderPasswordSettings();passwordStatus.classList.add('success');passwordStatus.textContent='Senha salva! Agora você pode entrar com seu e-mail e senha.';
    }catch(e){passwordStatus.textContent=e.message;}finally{btn.disabled=false;}
  });
  document.querySelector('#memberLogout')?.addEventListener('click',async()=>{try{await apiFetch('/api/auth/logout',{method:'POST'})}catch{} location.replace('/')});

  const routes = {
    perfil: ['Meu perfil.', 'Dados da conta e assinatura da Rayssa.'],
    carteira: ['Minha carteira.', 'Saldo e movimentações da sua conta.'],
    loja: ['Loja.', 'Planos da Rayssa com preços sincronizados com o sistema.'],
    assinaturas: ['Assinaturas.', 'Grupos, validade e VIP vinculados à sua conta.'],
    pagamentos: ['Pagamentos.', 'Vencimentos e histórico financeiro da sua conta.'],
    notificacoes: ['Notificações.', 'Avisos, pagamentos e vencimentos da sua conta.'],
    conta: ['Configurações.', 'Acesso, vínculo e preferências da conta.']
  };
  const tabs = [...document.querySelectorAll('[data-member-route]')];
  const pages = [...document.querySelectorAll('[data-member-page]')];
  const title = document.querySelector('#memberPageTitle');
  const subtitle = document.querySelector('#memberPageSubtitle');
  const back = document.querySelector('#memberBack');
  let lastRoute = null;

  function routeFromHash() {
    const r = location.hash.replace('#','').trim().toLowerCase();
    return routes[r] ? r : 'perfil';
  }
  function renderRoute() {
    const route = routeFromHash();
    pages.forEach(p => { p.hidden = p.dataset.memberPage !== route; p.classList.toggle('active', p.dataset.memberPage === route); });
    tabs.forEach(t => { const active=t.dataset.memberRoute===route; t.classList.toggle('active',active); if(active)t.setAttribute('aria-current','page'); else t.removeAttribute('aria-current'); });
    if (title) title.textContent = routes[route][0];
    if (subtitle) subtitle.textContent = routes[route][1];
    const activeTab=tabs.find(t=>t.dataset.memberRoute===route);
    if(activeTab&&matchMedia('(max-width:899px)').matches){const nav=activeTab.parentElement;nav.scrollLeft=activeTab.offsetLeft-nav.offsetLeft-(nav.clientWidth-activeTab.offsetWidth)/2;}
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (route === 'loja') { loadPlans(); loadVipPlans(); }
    if (route === 'assinaturas') loadSubscriptions(true);
    if (route === 'pagamentos' || route === 'perfil') loadCommerce();
    if (route === 'carteira') loadWallet();
    if (route === 'conta') loadAccountProfile();
    lastRoute = route;
  }
  tabs.forEach(t => t.addEventListener('click', () => { if (t.dataset.memberRoute === routeFromHash()) renderRoute(); }));
  addEventListener('hashchange', renderRoute);

  let loading = false;
  let latestRentPlans=[];
  async function loadPlans(force=false) {
    const box = document.querySelector('#memberPlans');
    const text = document.querySelector('#storeSyncText');
    const dot = document.querySelector('#storeSyncDot');
    if (!box || loading) return;
    loading = true;
    if (text) text.textContent = 'Sincronizando com a Rayssa…';
    dot?.classList.remove('online','offline');
    try {
      const r = await apiFetch(`/api/store/plans${force?'?refresh=1':''}`, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok || !d.ok || !Array.isArray(d.plans)) throw new Error(d.detail || 'Não foi possível carregar os planos.');
      latestRentPlans=d.plans.slice();
      let verified=false;try{const prof=await getMemberProfile();verified=!!prof.whatsappVerified}catch{}
      const gate=document.querySelector('#storeVerifyGate');if(gate)gate.hidden=verified;
      box.innerHTML = '';
      d.plans.forEach((p, i) => {
        const article = document.createElement('article');
        article.className = `storePlanCard${i===2?' featured':''}`;
        const price = Number(p.price || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
        article.innerHTML = `<div class="storePlanTop"><small>PLANO ${String(i+1).padStart(2,'0')}</small><span>${Number(p.days)||0} dias</span></div><h3>${escapeHtml(p.label || `${p.days} dias`)}</h3><strong>${price}</strong><p>Rayssa ativa no grupo durante ${Number(p.days)||0} dias.</p><div class="storeBuyActions"><button type="button" class="storeBuyBtn wallet" ${verified?'':'disabled'}>Usar saldo</button><button type="button" class="storeBuyBtn pix" ${verified?'':'disabled'}>Pagar via PIX</button></div>`; if(verified){article.querySelector('.storeBuyBtn.wallet').addEventListener('click',()=>openWalletPurchase(p));article.querySelector('.storeBuyBtn.pix').addEventListener('click',()=>openCheckout(p));}
        box.appendChild(article);
      });
      if (!d.plans.length) box.innerHTML = '<div class="storeUnavailable"><b>Nenhum plano disponível.</b></div>';
      if (text) text.textContent = d.cached ? 'Preços sincronizados' : 'Preços atualizados agora';
      dot?.classList.add('online');
    } catch (e) {
      box.innerHTML = `<div class="storeUnavailable"><b>Loja temporariamente indisponível.</b><p>${escapeHtml(e.message || 'Tente novamente em instantes.')}</p></div>`;
      if (text) text.textContent = 'Não foi possível sincronizar';
      dot?.classList.add('offline');
    } finally { loading = false; }
  }
  function escapeHtml(v='') { const d=document.createElement('div'); d.textContent=String(v); return d.innerHTML; }
  document.querySelector('#reloadPlans')?.addEventListener('click', () => loadPlans(true));
  document.querySelector('#storeVerifyBtn')?.addEventListener('click',()=>{location.hash='conta';renderRoute();setTimeout(()=>document.querySelector('#waVerifyBtn')?.click(),180)});


  let vipKind='user',vipPlansData={userPlans:[],groupPlans:[]},subscriptionData={rents:[],userVip:{active:false},groupVips:[]},subscriptionsLoading=false;
  async function loadVipPlans(force=false){
    const box=document.querySelector('#vipPlans');if(!box)return;
    try{const r=await apiFetch(`/api/store/vip-plans${force?'?refresh=1':''}`,{cache:'no-store'}),d=await readApiJson(r,'Não foi possível carregar o VIP.');if(!r.ok||!d.ok)throw new Error(d.detail||'VIP indisponível.');vipPlansData={userPlans:d.userPlans||[],groupPlans:d.groupPlans||[]};await loadSubscriptions(false);renderVipPlans()}catch(e){box.innerHTML=`<div class="storeUnavailable"><b>VIP indisponível.</b><p>${escapeHtml(e.message)}</p></div>`}
  }
  function renderVipPlans(){
    const box=document.querySelector('#vipPlans'),picker=document.querySelector('#vipGroupPicker'),sel=document.querySelector('#vipGroupSelect');if(!box)return;
    const plans=vipKind==='group'?vipPlansData.groupPlans:vipPlansData.userPlans;picker.hidden=vipKind!=='group';
    if(sel&&vipKind==='group'){const cur=sel.value;sel.innerHTML=(subscriptionData.rents||[]).map(r=>`<option value="${escapeHtml(r.token)}">${escapeHtml(r.groupName)}</option>`).join('');if([...sel.options].some(o=>o.value===cur))sel.value=cur}
    if(vipKind==='group'&&!subscriptionData.rents?.length){box.innerHTML='<div class="storeUnavailable"><b>Você precisa ter um aluguel ativo.</b><p>Depois de ativar a Rayssa em um grupo, o VIP do grupo fica disponível aqui.</p></div>';return}
    box.innerHTML='';plans.forEach((p,i)=>{const a=document.createElement('article');a.className=`storePlanCard vipPlanCard${i===2?' featured':''}`;a.innerHTML=`<div class="storePlanTop"><small>${vipKind==='group'?'VIP GRUPO':'VIP PESSOAL'}</small><span>${Number(p.days)===0?'∞':Number(p.days)+' dias'}</span></div><h3>${escapeHtml(p.label)}</h3><strong>${money(p.price)}</strong><p>${vipKind==='group'?'Libera recursos VIP para o grupo selecionado.':'Libera os comandos e recursos VIP na sua conta.'}</p><button class="storeBuyBtn wallet" type="button">Assinar com saldo</button>`;a.querySelector('button').addEventListener('click',()=>buyVip(p));box.appendChild(a)})
  }
  document.querySelectorAll('[data-vip-kind]').forEach(b=>b.addEventListener('click',()=>{vipKind=b.dataset.vipKind;document.querySelectorAll('[data-vip-kind]').forEach(x=>x.classList.toggle('active',x===b));renderVipPlans()}));
  const vipPurchaseDialog=document.querySelector('#vipPurchaseDialog');let pendingVipPurchase=null;
  async function buyVip(plan){try{await requireVerifiedWhatsapp()}catch{return}const rentToken=vipKind==='group'?document.querySelector('#vipGroupSelect')?.value:'';if(vipKind==='group'&&!rentToken)return;const target=vipKind==='group'?document.querySelector('#vipGroupSelect')?.selectedOptions?.[0]?.textContent||'Seu grupo':'Sua conta';pendingVipPurchase={plan,kind:vipKind,rentToken};document.querySelector('#vipPurchaseKicker').textContent=vipKind==='group'?'VIP DO GRUPO':'VIP PESSOAL';document.querySelector('#vipPurchaseTitle').textContent=plan.label;document.querySelector('#vipPurchasePrice').textContent=money(plan.price);document.querySelector('#vipPurchaseTarget').textContent=target;document.querySelector('#vipPurchaseStatus').textContent='';vipPurchaseDialog?.showModal()}
  document.querySelector('#vipPurchaseClose')?.addEventListener('click',()=>vipPurchaseDialog?.close());
  document.querySelector('#vipPurchaseConfirm')?.addEventListener('click',async e=>{if(!pendingVipPurchase)return;const b=e.currentTarget,st=document.querySelector('#vipPurchaseStatus'),{plan,kind,rentToken}=pendingVipPurchase;b.disabled=true;b.textContent='Ativando…';st.textContent='Confirmando saldo e ativação…';try{const r=await apiFetch('/api/store/vip/buy',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({kind,planId:plan.id,rentToken,deviceId:window.RayssaDevice?.id?.()||''})}),d=await readApiJson(r,'Não foi possível ativar o VIP.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível ativar o VIP.');walletLoaded=false;await loadWallet(true);await loadSubscriptions(true);st.textContent=kind==='group'?`VIP ativado em ${d.groupName||'seu grupo'}.`:'VIP ativado na sua conta.';setTimeout(()=>vipPurchaseDialog?.close(),1000)}catch(err){st.textContent=err.message}finally{b.disabled=false;b.textContent='Confirmar assinatura'}})

  async function loadSubscriptions(force=false){
    if(subscriptionsLoading)return subscriptionData;subscriptionsLoading=true;
    try{const r=await apiFetch('/api/member/subscriptions',{cache:'no-store',credentials:'same-origin'}),d=await readApiJson(r,'Não foi possível carregar suas assinaturas.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível carregar.');subscriptionData={rents:d.rents||[],userVip:d.userVip||{active:false},groupVips:d.groupVips||[]};renderSubscriptions();return subscriptionData}catch(e){const box=document.querySelector('#subscriptionList');if(box)box.innerHTML=`<div class="storeUnavailable"><b>Não foi possível carregar suas assinaturas.</b><p>${escapeHtml(e.message)}</p></div>`;return subscriptionData}finally{subscriptionsLoading=false}
  }
  function renderSubscriptions(){
    const box=document.querySelector('#subscriptionList'),hero=document.querySelector('#subscriptionVipHero');if(!box)return;
    const uv=subscriptionData.userVip||{active:false};if(hero){hero.hidden=!uv.active;hero.innerHTML=uv.active?`<div><small>VIP PESSOAL</small><b>VIP ativo</b><span>${escapeHtml(uv.label||'Ativo')}</span></div><a href="#loja">Renovar VIP</a>`:''}
    const rents=subscriptionData.rents||[];if(!rents.length){box.innerHTML='<div class="subscriptionEmpty"><b>Nenhum aluguel ativo</b><p>Quando você ativar a Rayssa em um grupo, ele aparece aqui com todas as opções de gerenciamento.</p><a href="#loja">Ver planos</a></div>';return}
    box.innerHTML=rents.map(r=>`<article class="subscriptionCard" data-rent-token="${escapeHtml(r.token)}"><div class="subscriptionTop"><div><small>ALUGUEL ATIVO</small><h3>${escapeHtml(r.groupName)}</h3></div><span class="subscriptionStatus">ATIVO</span></div><div class="subscriptionStats"><div><small>RESTANTE</small><b>${escapeHtml(r.remaining||'Ativo')}</b></div><div><small>VENCIMENTO</small><b>${r.expiresAt?new Date(r.expiresAt).toLocaleDateString('pt-BR'):'Sem prazo'}</b></div><div><small>VIP DO GRUPO</small><b>${r.groupVip?.active?escapeHtml(r.groupVip.label||'Ativo'):'Não ativo'}</b></div></div><div class="subscriptionActions"><button type="button" data-manage-rent="${escapeHtml(r.token)}">Gerenciar</button><a href="#loja">Adicionar VIP</a></div></article>`).join('');box.querySelectorAll('[data-manage-rent]').forEach(b=>b.addEventListener('click',()=>openRentManager(b.dataset.manageRent)))
  }

  const rentManageDialog=document.querySelector('#rentManageDialog');let selectedMemberRent=null;
  function rentPanel(id){['rentManageHome','rentManageRenew','rentManageMove','rentManageCancel'].forEach(x=>{const e=document.querySelector('#'+x);if(e)e.hidden=x!==id});document.querySelector('#rentManageStatus').textContent=''}
  function openRentManager(token){selectedMemberRent=(subscriptionData.rents||[]).find(r=>r.token===token);if(!selectedMemberRent)return;document.querySelector('#rentManageTitle').textContent=selectedMemberRent.groupName||'Seu grupo';const sel=document.querySelector('#rentRenewPlan');sel.innerHTML=latestRentPlans.map(p=>`<option value="${p.id}">${escapeHtml(p.label)} · ${money(p.price)}</option>`).join('');document.querySelector('#rentMoveLink').value='';rentPanel('rentManageHome');rentManageDialog?.showModal()}
  document.querySelector('#rentManageClose')?.addEventListener('click',()=>rentManageDialog?.close());document.querySelectorAll('[data-rent-action]').forEach(b=>b.addEventListener('click',()=>rentPanel({renew:'rentManageRenew',move:'rentManageMove',cancel:'rentManageCancel'}[b.dataset.rentAction])));
  document.querySelector('#rentRenewConfirm')?.addEventListener('click',async e=>{if(!selectedMemberRent)return;const b=e.currentTarget,st=document.querySelector('#rentManageStatus'),planId=Number(document.querySelector('#rentRenewPlan').value);b.disabled=true;b.textContent='Renovando…';try{const r=await apiFetch('/api/member/rent/renew',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({rentToken:selectedMemberRent.token,planId,deviceId:window.RayssaDevice?.id?.()||''})}),d=await readApiJson(r,'Não foi possível renovar.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível renovar.');st.textContent='Dias adicionados com sucesso.';walletLoaded=false;await loadWallet(true);await loadSubscriptions(true);setTimeout(()=>rentManageDialog?.close(),800)}catch(err){st.textContent=err.message}finally{b.disabled=false;b.textContent='Adicionar dias'}})
  document.querySelector('#rentMoveConfirm')?.addEventListener('click',async e=>{if(!selectedMemberRent)return;const b=e.currentTarget,st=document.querySelector('#rentManageStatus'),inviteLink=cleanWhatsappInvite(document.querySelector('#rentMoveLink').value);if(!inviteLink){st.textContent='Cole um link válido do novo grupo.';return}b.disabled=true;b.textContent='Trocando grupo…';try{const r=await apiFetch('/api/member/rent/change-group',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({rentToken:selectedMemberRent.token,inviteLink,deviceId:window.RayssaDevice?.id?.()||''})}),d=await readApiJson(r,'Não foi possível trocar o grupo.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível trocar o grupo.');st.textContent=`Grupo atualizado para ${d.groupName||'novo grupo'}.`;await loadSubscriptions(true);setTimeout(()=>rentManageDialog?.close(),900)}catch(err){st.textContent=err.message}finally{b.disabled=false;b.textContent='Trocar grupo'}})
  document.querySelector('#rentCancelConfirm')?.addEventListener('click',async e=>{if(!selectedMemberRent)return;const b=e.currentTarget,st=document.querySelector('#rentManageStatus');b.disabled=true;b.textContent='Cancelando…';try{const r=await apiFetch('/api/member/rent/cancel',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({rentToken:selectedMemberRent.token,deviceId:window.RayssaDevice?.id?.()||''})}),d=await readApiJson(r,'Não foi possível cancelar.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível cancelar.');st.textContent='Aluguel cancelado. Não há reembolso.';commerceLoaded=false;await loadSubscriptions(true);await loadCommerce(true);setTimeout(()=>rentManageDialog?.close(),1000)}catch(err){st.textContent=err.message}finally{b.disabled=false;b.textContent='Confirmar cancelamento'}})



  let commerceLoaded=false, commerceLoading=false;
  function money(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
  function orderStatus(v){return ({pendente:'Aguardando pagamento',pago:'Pagamento aprovado',ativo:'Ativo',cancelado:'Cancelado',expirado:'Expirado'})[String(v||'').toLowerCase()]||String(v||'Pedido')}
  async function loadCommerce(force=false){
    if(commerceLoading || (commerceLoaded&&!force))return;commerceLoading=true;
    try{const r=await apiFetch('/api/member/commerce',{cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Não foi possível carregar sua conta.');
      const active=d.activeRent||null,last=d.lastPayment||null;
      const pr=document.querySelector('#profileRent'),pg=document.querySelector('#profileGroup'),pe=document.querySelector('#profileExpiry');
      [pr,pg,pe].forEach(x=>{if(x)x.hidden=!active});
      if(active&&pr){pr.querySelector('strong').textContent=`${Number(active.plan?.days||0)} dias`;pr.querySelector('span').textContent=orderStatus(active.status)}
      if(active&&pg){pg.querySelector('strong').textContent=active.groupName||'Grupo';pg.querySelector('span').textContent='Grupo vinculado'}
      if(active&&pe){pe.querySelector('strong').textContent=active.expiresAt?new Date(active.expiresAt).toLocaleDateString('pt-BR'):'Sem prazo';pe.querySelector('span').textContent=active.expiresAt?'Próximo vencimento':'Plano ativo'}
      const summary=document.querySelector('#paymentSummary'),nextBlock=document.querySelector('#paymentNextBlock'),lastBlock=document.querySelector('#paymentLastBlock'),next=document.querySelector('#paymentNextExpiry'),nextMeta=document.querySelector('#paymentNextMeta'),lastVal=document.querySelector('#paymentLastValue'),lastMeta=document.querySelector('#paymentLastMeta'),hist=document.querySelector('#paymentHistory'),histHead=document.querySelector('#paymentHistoryHead');
      if(summary)summary.hidden=!(active||last);if(nextBlock)nextBlock.hidden=!active;if(lastBlock)lastBlock.hidden=!last;
      if(active&&next){next.textContent=active.expiresAt?new Date(active.expiresAt).toLocaleDateString('pt-BR'):'Plano ativo';nextMeta.textContent=active.groupName||'Grupo ativo'}
      if(last&&lastVal){lastVal.textContent=money(last.plan?.price);lastMeta.textContent=last.paidAt?new Date(last.paidAt).toLocaleString('pt-BR'):orderStatus(last.status)}
      const orders=d.orders||[];if(hist){hist.hidden=!orders.length;hist.innerHTML=orders.map(o=>`<article class="paymentHistoryItem"><div class="paymentHistoryMark"><span></span></div><div><small>${escapeHtml(o.plan?.label||`${o.plan?.days||''} dias`)}</small><b>${money(o.plan?.price)}</b><p>${escapeHtml(orderStatus(o.status))}${o.groupName?` · ${escapeHtml(o.groupName)}`:''}</p></div><time>${new Date(o.createdAt).toLocaleDateString('pt-BR')}</time></article>`).join('')}if(histHead)histHead.hidden=!orders.length;
      commerceLoaded=true;
    }catch(e){const hist=document.querySelector('#paymentHistory');if(hist)hist.innerHTML='<div class="notifyEmpty"><b>Não foi possível carregar.</b><span>Tente novamente em instantes.</span></div>'}finally{commerceLoading=false}
  }


  let walletLoaded=false, walletLoading=false;
  async function loadWallet(force=false){
    if(walletLoading||(walletLoaded&&!force))return;walletLoading=true;
    const bal=document.querySelector('#walletBalance'),hist=document.querySelector('#walletHistory');
    if(bal&&!walletLoaded)bal.textContent='…';
    try{const r=await apiFetch('/api/member/wallet',{cache:'no-store',credentials:'same-origin'}),d=await r.json();if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível carregar a carteira.');
      if(bal)bal.textContent=money(d.wallet?.balance||0);
      const rows=d.wallet?.ledger||[],head=document.querySelector('#walletHistoryHead');
      if(hist){hist.hidden=!rows.length;hist.innerHTML=rows.map(x=>`<article class="walletHistoryItem ${x.type==='debito'?'debit':'credit'}"><div class="walletHistorySign">${x.type==='debito'?'−':'+'}</div><div><small>${escapeHtml(x.reason||'Movimentação')}</small><b>${x.type==='debito'?'-':'+'}${money(Math.abs(x.amount||0))}</b><p>${new Date(x.createdAt).toLocaleString('pt-BR')}</p></div></article>`).join('')}if(head)head.hidden=!rows.length;
      walletLoaded=true;
    }catch(e){if(bal)bal.textContent='—';if(hist)hist.hidden=true;const head=document.querySelector('#walletHistoryHead');if(head)head.hidden=true}finally{walletLoading=false}
  }
  document.querySelector('#walletRefresh')?.addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;const old=b.textContent;b.textContent='Atualizando...';walletLoaded=false;await loadWallet(true);b.disabled=false;b.textContent=old});


  const walletTopupDialog=document.querySelector('#walletTopupDialog');let walletTopupPaymentId=null,walletTopupPoll=null;
  function topupStep(id){['walletTopupChoose','walletTopupPix','walletTopupDone'].forEach(x=>{const e=document.querySelector('#'+x);if(e)e.hidden=x!==id})}
  document.querySelector('#walletAdd')?.addEventListener('click',()=>{topupStep('walletTopupChoose');document.querySelector('#walletTopupError').textContent='';walletTopupDialog?.showModal()});
  document.querySelectorAll('[data-wallet-value]').forEach(b=>b.addEventListener('click',()=>{document.querySelector('#walletTopupAmount').value=Number(b.dataset.walletValue).toLocaleString('pt-BR',{minimumFractionDigits:2})}));
  function parseMoneyInput(v){const s=String(v||'').replace(/[^0-9,.-]/g,'').replace(/\.(?=.*\.)/g,'').replace(',','.');return Number(s)}
  document.querySelector('#walletTopupGenerate')?.addEventListener('click',async()=>{const btn=document.querySelector('#walletTopupGenerate'),err=document.querySelector('#walletTopupError'),amount=parseMoneyInput(document.querySelector('#walletTopupAmount').value);btn.disabled=true;btn.textContent='Gerando PIX...';err.textContent='';try{const r=await apiFetch('/api/member/wallet/topup',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({amount,deviceId:window.RayssaDevice?.id?.()||''})}),d=await readApiJson(r,'Não foi possível gerar o PIX agora.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível gerar a recarga.');walletTopupPaymentId=String(d.paymentId);document.querySelector('#walletTopupQr').src=`data:image/png;base64,${d.qrBase64||''}`;document.querySelector('#walletTopupCopy').value=d.copiaECola||'';topupStep('walletTopupPix');clearInterval(walletTopupPoll);walletTopupPoll=setInterval(checkWalletTopup,3500);checkWalletTopup()}catch(e){err.textContent=e.message}finally{btn.disabled=false;btn.textContent='Gerar PIX'}});
  document.querySelector('#walletTopupCopyBtn')?.addEventListener('click',async()=>{const v=document.querySelector('#walletTopupCopy').value;try{await navigator.clipboard.writeText(v);document.querySelector('#walletTopupStatus').textContent='PIX copiado ✅ Aguardando pagamento…'}catch{document.querySelector('#walletTopupCopy').select()}});
  async function checkWalletTopup(){if(!walletTopupPaymentId)return;try{const r=await apiFetch(`/api/member/wallet/topup/${encodeURIComponent(walletTopupPaymentId)}`,{cache:'no-store',credentials:'same-origin'}),d=await readApiJson(r,'Não foi possível consultar o PIX.');if(!r.ok||!d.ok)return;if(d.status==='pago'||d.credited){clearInterval(walletTopupPoll);document.querySelector('#walletTopupNewBalance').textContent=money(d.wallet?.balance||0);topupStep('walletTopupDone');walletLoaded=false;await loadWallet(true)}}catch{}}
  walletTopupDialog?.addEventListener('close',()=>clearInterval(walletTopupPoll));

  const walletPurchaseDialog=document.querySelector('#walletPurchaseDialog');let walletPurchasePlan=null,currentWalletBalance=0;
  async function getWalletBalance(){const r=await apiFetch('/api/member/wallet',{cache:'no-store',credentials:'same-origin'}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Não foi possível consultar seu saldo.');currentWalletBalance=Number(d.wallet?.balance||0);return currentWalletBalance}
  async function openWalletPurchase(p){try{await requireVerifiedWhatsapp()}catch{return}walletPurchasePlan=p;const st=document.querySelector('#walletPurchaseStatus');st.textContent='Consultando saldo...';document.querySelector('#walletPurchasePlan').textContent=p.label||`${p.days} dias`;document.querySelector('#walletPurchasePrice').textContent=money(p.price||0);document.querySelector('#walletPurchaseGroup').value='';walletPurchaseDialog?.showModal();try{const bal=await getWalletBalance();document.querySelector('#walletPurchaseBalance').textContent=money(bal);st.textContent=bal+1e-9<Number(p.price||0)?'Saldo insuficiente. Adicione saldo à carteira.':''}catch(e){st.textContent=e.message}}
  document.querySelector('#walletPurchaseConfirm')?.addEventListener('click',async()=>{const btn=document.querySelector('#walletPurchaseConfirm'),st=document.querySelector('#walletPurchaseStatus');if(!walletPurchasePlan)return;const inviteLink=cleanWhatsappInvite(document.querySelector('#walletPurchaseGroup').value);if(!inviteLink){st.textContent='Cole um link de convite válido do grupo.';return}document.querySelector('#walletPurchaseGroup').value=inviteLink;btn.disabled=true;btn.textContent='Entrando no grupo…';st.textContent='Validando convite e conectando a Rayssa…';try{const r=await apiFetch('/api/store/wallet-purchase',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({planId:walletPurchasePlan.id,inviteLink,deviceId:window.RayssaDevice?.id?.()||''})}),d=await r.json();if(!r.ok||!d.ok){if(d.error==='insufficient_balance'){walletPurchaseDialog?.close();topupStep('walletTopupChoose');document.querySelector('#walletTopupAmount').value=Math.max(5,Number(walletPurchasePlan.price||0)-currentWalletBalance).toLocaleString('pt-BR',{minimumFractionDigits:2});walletTopupDialog?.showModal();return}throw new Error(d.detail||'Não foi possível concluir a compra.')}st.textContent=`Ativado${d.groupName?` em ${d.groupName}`:''}.`;walletLoaded=false;commerceLoaded=false;await loadWallet(true);await loadCommerce(true);setTimeout(()=>walletPurchaseDialog?.close(),900)}catch(e){st.textContent=e.message}finally{btn.disabled=false;btn.textContent='Comprar e ativar'}});

  let accountLoaded=false;
  function prepareWhatsappField(profile={}){
    const w=document.querySelector('#accountWhatsappInput');if(!w)return;
    w.value=profile.whatsapp||'';
    w.readOnly=false;
    w.disabled=false;
    w.type='tel';
    w.inputMode='tel';
    w.autocomplete='tel';
    w.classList.remove('accountWhatsappLocked');
    w.placeholder='Digite ou cole seu número com DDD';
    w.setAttribute('aria-label','Número de WhatsApp com DDD');
    let wrap=w.closest('.verifiedPhoneWrap');
    if(!wrap){wrap=document.createElement('div');wrap.className='verifiedPhoneWrap';w.parentNode.insertBefore(wrap,w);wrap.appendChild(w);const b=document.createElement('button');b.type='button';b.className='accountWhatsappChange';b.textContent=profile.whatsappVerified?'Trocar WhatsApp':'Verificar WhatsApp';b.addEventListener('click',()=>{const digits=String(w.value||'').replace(/\D/g,'');if(digits.length<10){const st=document.querySelector('#accountSaveStatus');if(st)st.textContent='Digite seu número com DDD antes de iniciar a verificação.';w.focus();return}document.getElementById('waVerifyBtn')?.click()});wrap.appendChild(b)}
    else {const b=wrap.querySelector('.accountWhatsappChange');if(b)b.textContent=profile.whatsappVerified?'Trocar WhatsApp':'Verificar WhatsApp'}
  }
  async function loadAccountProfile(force=false){
    if(accountLoaded&&!force)return;
    try{const r=await apiFetch('/api/member/profile',{cache:'no-store',credentials:'same-origin'}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Não foi possível carregar os dados.');
      memberProfileCache=d.profile||{};const n=document.querySelector('#accountNameInput');if(n)n.value=d.profile?.displayName||'';prepareWhatsappField(d.profile||{});applyAvatar(d.profile?.avatarUrl?`${d.profile.avatarUrl}${d.profile.avatarUrl.includes('?')?'&':'?'}t=${Date.now()}`:'',d.profile?.displayName||memberUser?.name||'R');applySettings(d.profile?.settings||{});accountLoaded=true;
    }catch(e){const st=document.querySelector('#accountSaveStatus');if(st)st.textContent=e.message}
  }
  window.addEventListener('rayssa:whatsapp-verified',e=>{const w=document.querySelector('#accountWhatsappInput');if(w&&e.detail?.phone)w.value=e.detail.phone;const b=document.querySelector('.accountWhatsappChange');if(b)b.textContent='Trocar WhatsApp';accountLoaded=false;memberProfileCache=null;loadPlans(true)});
  document.querySelector('#accountForm')?.addEventListener('submit',async e=>{e.preventDefault();const btn=e.currentTarget.querySelector('button[type=submit]'),st=document.querySelector('#accountSaveStatus');btn.disabled=true;btn.textContent='Salvando...';if(st)st.textContent='';try{const r=await apiFetch('/api/member/profile',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({displayName:document.querySelector('#accountNameInput').value})}),d=await readApiJson(r,'Não foi possível salvar seus dados.');if(!r.ok||!d.ok)throw new Error(d.error==='invalid_name'?'Informe seu nome.':'Não foi possível salvar.');if(st)st.textContent='Dados atualizados.';const mi=document.querySelector('#memberIdentity');if(mi&&d.profile?.displayName)mi.textContent=d.profile.displayName;if(d.profile?.displayName)memberUser.name=d.profile.displayName;accountLoaded=true}catch(err){if(st)st.textContent=err.message}finally{btn.disabled=false;btn.textContent='Salvar dados'}});

  const nameEdit=document.querySelector('#memberNameEdit'),nameForm=document.querySelector('#memberInlineNameForm'),nameInput=document.querySelector('#memberInlineNameInput'),nameCancel=document.querySelector('#memberInlineNameCancel'),nameStatus=document.querySelector('#memberInlineNameStatus');
  function openNameEditor(){if(!nameForm||!nameInput)return;nameInput.value=String(memberUser?.name||document.querySelector('#memberIdentity')?.textContent||'').trim();nameForm.hidden=false;nameEdit?.setAttribute('aria-expanded','true');requestAnimationFrame(()=>{nameInput.focus();nameInput.select()})}
  function closeNameEditor(){if(nameForm)nameForm.hidden=true;nameEdit?.setAttribute('aria-expanded','false');if(nameStatus)nameStatus.textContent=''}
  nameEdit?.addEventListener('click',()=>nameForm?.hidden?openNameEditor():closeNameEditor());
  nameCancel?.addEventListener('click',closeNameEditor);
  nameForm?.addEventListener('submit',async e=>{e.preventDefault();const btn=e.currentTarget.querySelector('button[type=submit]'),displayName=String(nameInput?.value||'').trim();if(displayName.length<2){if(nameStatus)nameStatus.textContent='Digite um nome válido.';return}btn.disabled=true;btn.textContent='Salvando…';if(nameStatus)nameStatus.textContent='';try{const r=await apiFetch('/api/member/profile',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({displayName})}),d=await readApiJson(r,'Não foi possível alterar o nome.');if(!r.ok||!d.ok)throw new Error(d.error==='invalid_name'?'Digite um nome válido.':'Não foi possível alterar o nome.');const updated=d.profile?.displayName||displayName;memberUser.name=updated;const mi=document.querySelector('#memberIdentity');if(mi)mi.textContent=updated;const acc=document.querySelector('#accountNameInput');if(acc)acc.value=updated;if(nameStatus)nameStatus.textContent='Nome atualizado.';setTimeout(closeNameEditor,650)}catch(err){if(nameStatus)nameStatus.textContent=err.message}finally{btn.disabled=false;btn.textContent='Salvar'}});


  const settingMap={settingPush:'pushEnabled',settingRent:'rentAlerts',settingPayments:'paymentAlerts',settingGeneral:'generalAlerts',settingMotion:'reduceMotion'};
  let settingsHydrating=false;
  function applySettings(cfg){settingsHydrating=true;for(const [id,key] of Object.entries(settingMap)){const el=document.querySelector('#'+id);if(el)el.checked=cfg?.[key]!==false}const motion=document.querySelector('#settingMotion');if(motion)motion.checked=cfg?.reduceMotion===true;document.documentElement.classList.toggle('reduceMotion',cfg?.reduceMotion===true);settingsHydrating=false}
  async function saveSettings(){if(settingsHydrating)return;const payload={};for(const [id,key] of Object.entries(settingMap)){const el=document.querySelector('#'+id);if(el)payload[key]=!!el.checked}const st=document.querySelector('#memberSettingsStatus');if(st)st.textContent='Salvando…';try{const r=await apiFetch('/api/member/settings',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify(payload)}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Não foi possível salvar.');applySettings(d.settings||payload);if(payload.pushEnabled===false&&window.RayssaDevice?.id){try{await apiFetch('/api/push/unsubscribe',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({deviceId:window.RayssaDevice.id()})});const reg=await navigator.serviceWorker?.getRegistration('/');const sub=await reg?.pushManager?.getSubscription();await sub?.unsubscribe()}catch{}}if(st)st.textContent='Preferências atualizadas.'}catch(e){if(st)st.textContent=e.message}}
  Object.keys(settingMap).forEach(id=>document.querySelector('#'+id)?.addEventListener('change',saveSettings));

  async function transcodeAvatar(file){
    let bitmap=null;
    try{
      if('createImageBitmap' in window){
        bitmap=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>createImageBitmap(file));
        const max=720,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height)),w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale));
        const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{alpha:false});x.fillStyle='#0b0c10';x.fillRect(0,0,w,h);x.drawImage(bitmap,0,0,w,h);
        bitmap.close?.();bitmap=null;
        const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('Falha ao preparar a imagem.')),'image/jpeg',.84));
        return blob;
      }
    }catch{}
    finally{try{bitmap?.close?.()}catch{}}
    return new Promise((resolve,reject)=>{
      const fr=new FileReader();
      fr.onerror=()=>reject(new Error('Não consegui ler essa imagem.'));
      fr.onload=()=>{
        const img=new Image();
        img.onload=()=>{
          try{
            const max=720,scale=Math.min(1,max/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height)),w=Math.max(1,Math.round((img.naturalWidth||img.width)*scale)),h=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));
            const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{alpha:false});x.fillStyle='#0b0c10';x.fillRect(0,0,w,h);x.drawImage(img,0,0,w,h);
            c.toBlob(b=>b?resolve(b):reject(new Error('Falha ao preparar a imagem.')),'image/jpeg',.84);
          }catch(e){reject(e)}
        };
        img.onerror=()=>reject(new Error('Formato de foto não compatível com este navegador.'));
        img.src=String(fr.result||'');
      };
      fr.readAsDataURL(file);
    })
  }
  const avatarInput=document.querySelector('#memberAvatarInput'),avatarEdit=document.querySelector('#memberAvatarEdit'),avatarMain=document.querySelector('#memberAvatar'),avatarStatus=document.querySelector('#memberAvatarStatus');
  const openAvatarPicker=()=>{if(avatarInput&&!avatarEdit?.disabled)avatarInput.click()};
  avatarEdit?.addEventListener('click',openAvatarPicker);
  avatarMain?.addEventListener('click',openAvatarPicker);
  avatarInput?.addEventListener('change',async e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(avatarEdit)avatarEdit.disabled=true;if(avatarMain)avatarMain.disabled=true;if(avatarStatus)avatarStatus.textContent='Salvando foto…';
    try{
      if(file.size>12*1024*1024)throw new Error('Escolha uma foto de até 12 MB.');
      if(file.type&&!String(file.type).startsWith('image/'))throw new Error('Escolha um arquivo de imagem.');
      const type=String(file.type||'').toLowerCase();
      const direct=/^image\/(jpeg|jpg|png|webp)$/.test(type);
      const body=direct?file:await transcodeAvatar(file);
      const contentType=direct?(type==='image/jpg'?'image/jpeg':type):'image/jpeg';
      const r=await apiFetch('/api/member/avatar',{method:'POST',headers:{'content-type':contentType},cache:'no-store',credentials:'same-origin',body});
      const d=await readApiJson(r,'Não foi possível salvar a foto.');
      if(!r.ok||!d.ok)throw new Error(d.error==='invalid_avatar'?'A imagem não pôde ser processada.':d.error==='avatar_type'?'Formato de imagem não aceito.':'Não foi possível salvar a foto.');
      const url=`${d.avatarUrl||'/api/member/avatar'}${String(d.avatarUrl||'').includes('?')?'&':'?'}t=${Date.now()}`;
      applyAvatar(url,memberUser?.name||'R');
      if(avatarStatus)avatarStatus.textContent='Foto atualizada.';
    }catch(err){
      try{const r=await apiFetch('/api/member/profile',{cache:'no-store',credentials:'same-origin'}),d=await r.json();applyAvatar(d?.profile?.avatarUrl?`${d.profile.avatarUrl}${d.profile.avatarUrl.includes('?')?'&':'?'}t=${Date.now()}`:'',d?.profile?.displayName||memberUser?.name||'R')}catch{}
      if(avatarStatus)avatarStatus.textContent=err.message||'Não foi possível atualizar a foto.';
    }finally{if(avatarEdit)avatarEdit.disabled=false;if(avatarMain)avatarMain.disabled=false;e.target.value=''}
  });



  loadAccountProfile(true);
  const checkoutDialog=document.querySelector('#checkoutDialog');
  let checkoutPlan=null,paymentId=null,pollTimer=null;
  function showStep(id){['checkoutChoose','checkoutPix','checkoutActivate','checkoutDone'].forEach(x=>{const e=document.querySelector('#'+x);if(e)e.hidden=x!==id})}
  async function openCheckout(p){try{await requireVerifiedWhatsapp()}catch{return}checkoutPlan=p;paymentId=null;showStep('checkoutChoose');document.querySelector('#checkoutPlanName').textContent=p.label||`${p.days} dias`;document.querySelector('#checkoutPlanPrice').textContent=Number(p.price||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});checkoutDialog?.showModal()}
  document.querySelector('#generatePix')?.addEventListener('click',async()=>{const btn=document.querySelector('#generatePix');btn.disabled=true;btn.textContent='Gerando PIX...';try{const r=await apiFetch('/api/store/checkout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({planId:checkoutPlan.id,deviceId:window.RayssaDevice?.id?.()||''})});const d=await readApiJson(r,'Não foi possível gerar o PIX agora.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível gerar o PIX.');paymentId=String(d.paymentId);document.querySelector('#checkoutQr').src=`data:image/png;base64,${d.qrBase64||''}`;document.querySelector('#checkoutCopy').value=d.copiaECola||'';showStep('checkoutPix');startPolling()}catch(e){alert(e.message)}finally{btn.disabled=false;btn.textContent='Gerar PIX'}});
  document.querySelector('#copyPix')?.addEventListener('click',async()=>{const v=document.querySelector('#checkoutCopy').value;try{await navigator.clipboard.writeText(v);document.querySelector('#checkoutStatus').textContent='PIX copiado ✅ Aguardando pagamento…'}catch{document.querySelector('#checkoutCopy').select()}});
  function startPolling(){clearInterval(pollTimer);pollTimer=setInterval(checkPayment,3500);checkPayment()}
  async function checkPayment(){if(!paymentId)return;try{const r=await apiFetch(`/api/store/checkout/${encodeURIComponent(paymentId)}`,{cache:'no-store'});const d=await r.json();if(d.status==='pago'||d.status==='ativo'){clearInterval(pollTimer);document.querySelector('#checkoutStatus').textContent='Pagamento aprovado.';showStep('checkoutActivate');if('Notification'in window&&Notification.permission==='granted')new Notification('Pagamento aprovado',{body:'Agora cole o link do grupo para ativar a Rayssa.'})}}catch{}}
  document.querySelector('#activateRent')?.addEventListener('click',async()=>{const btn=document.querySelector('#activateRent'),statusEl=document.querySelector('#activationStatus'),inviteLink=cleanWhatsappInvite(document.querySelector('#checkoutGroup').value);if(!inviteLink){statusEl.textContent='Cole um link de convite válido do grupo.';return}document.querySelector('#checkoutGroup').value=inviteLink;btn.disabled=true;btn.textContent='Entrando no grupo…';statusEl.textContent='Conectando a Rayssa ao grupo…';try{const r=await apiFetch('/api/store/activate',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({paymentId,inviteLink,deviceId:window.RayssaDevice?.id?.()||''})});const d=await readApiJson(r,'O servidor não conseguiu concluir a ativação.');if(!r.ok||!d.ok)throw new Error(d.detail||'Não foi possível ativar a Rayssa.');document.querySelector('#checkoutDoneText').textContent=`${d.groupName||'Seu grupo'} está ativo. Foram adicionados ${d.days||0} dias.`;statusEl.textContent='Rayssa entrou no grupo.';showStep('checkoutDone');commerceLoaded=false;loadCommerce(true)}catch(e){statusEl.textContent=e.message}finally{btn.disabled=false;btn.textContent='Entrar e ativar'}});
  checkoutDialog?.addEventListener('close',()=>clearInterval(pollTimer));

  renderRoute();
})();function cleanWhatsappInvite(value){const m=String(value||'').trim().match(/(?:https?:\/\/)?chat\.whatsapp\.com\/([A-Za-z0-9_-]{10,})/i);return m?.[1]?`https://chat.whatsapp.com/${m[1]}`:''}

