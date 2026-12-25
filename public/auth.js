(() => {
  const $=s=>document.querySelector(s);
  const form=$('#authForm'), status=$('#authStatus'), nameField=$('#nameField'), nameInput=$('#authName'), email=$('#authEmail'), pass=$('#authPassword'), submit=$('#authSubmit'), googleBtn=$('#googleLogin');
  const loginBtn=$('#showLogin'), registerBtn=$('#showRegister');
  let mode='login', googleReady=false;
  const API='https://api.rayssamd.shop';
  const apiFetch=(path,options={})=>fetch(API+path,{...options,credentials:'include'});
  const params=new URLSearchParams(location.search);
  async function readJson(response){
    const raw=await response.text();
    try{return JSON.parse(raw)}catch{
      throw new Error("A API de autenticação retornou uma resposta inválida ("+response.status+").");
    }
  }
  function safeNext(){const n=params.get('next')||'/inicio.html';return n.startsWith('/')&&!n.startsWith('//')?n:'/inicio.html'}
  function setMode(v){mode=v;const reg=v==='register';loginBtn.classList.toggle('active',!reg);registerBtn.classList.toggle('active',reg);nameField.hidden=!reg;nameInput.required=reg;pass.autocomplete=reg?'new-password':'current-password';submit.textContent=reg?'Criar conta':'Entrar';status.textContent=''}
  function setGoogleBusy(v){googleBtn.disabled=v;googleBtn.querySelector('b').textContent=v?'Abrindo Google...':'Continuar com Google'}
  async function finishGoogle(credential){
    setGoogleBusy(true);status.textContent='';
    try{
      const r=await apiFetch('/api/auth/google/credential',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({credential})});
      const d=await readJson(r);
      if(!r.ok||!d.ok)throw new Error(d.error==='account_link_required'?'Esse e-mail já existe. Entre com sua senha primeiro para vincular o Google.':d.error==='google_unavailable'?'O Google não respondeu agora. Tente novamente.':'Não foi possível entrar com Google.');
      location.replace(safeNext());
    }catch(err){status.textContent=err.message;setGoogleBusy(false)}
  }
  function waitGoogle(timeout=8000){return new Promise((resolve,reject)=>{const end=Date.now()+timeout;(function tick(){if(window.google?.accounts?.id)return resolve();if(Date.now()>end)return reject(new Error('Google indisponível.'));setTimeout(tick,100)})()})}
  async function initGoogle(){
    try{
      const gs=await apiFetch('/api/auth/google/status',{cache:'no-store'});const g=await readJson(gs);if(!gs.ok||!g.clientId)throw new Error('Google não configurado.');
      await waitGoogle();
      google.accounts.id.initialize({client_id:g.clientId,callback:r=>r?.credential&&finishGoogle(r.credential),auto_select:false,cancel_on_tap_outside:true,use_fedcm_for_prompt:true});
      googleReady=true;googleBtn.disabled=false;
    }catch(e){googleBtn.disabled=true;googleBtn.title=e.message||'Google indisponível';}
  }
  loginBtn.addEventListener('click',()=>setMode('login'));registerBtn.addEventListener('click',()=>setMode('register'));
  $('#guestAccess').addEventListener('click',()=>{sessionStorage.setItem('rayssa_guest','1');location.href='/inicio.html'});
  googleBtn.disabled=true;
  googleBtn.addEventListener('click',()=>{
    if(!googleReady)return;
    status.textContent='';setGoogleBusy(true);
    try{google.accounts.id.prompt(n=>{if(n?.isNotDisplayed?.()||n?.isSkippedMoment?.()){setGoogleBusy(false);status.textContent='Escolha uma conta Google para continuar.'}})}catch{setGoogleBusy(false);status.textContent='Não foi possível abrir o Google.'}
    setTimeout(()=>{if(!document.hidden)setGoogleBusy(false)},2500);
  });
  form.addEventListener('submit',async e=>{e.preventDefault();status.textContent='';submit.disabled=true;submit.textContent=mode==='register'?'Criando conta...':'Entrando...';try{const payload={email:email.value.trim(),password:pass.value};if(mode==='register')payload.name=nameInput.value.trim();const r=await apiFetch(`/api/auth/${mode==='register'?'register':'login'}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const d=await readJson(r);if(!r.ok||!d.ok)throw new Error(d.message||({invalid_credentials:'E-mail ou senha incorretos.',email_exists:'Este e-mail já está cadastrado.',weak_password:'Use uma senha com pelo menos 8 caracteres.',invalid_email:'Digite um e-mail válido.'}[d.error])||'Não foi possível continuar.');location.replace(safeNext())}catch(err){status.textContent=err.message}finally{submit.disabled=false;submit.textContent=mode==='register'?'Criar conta':'Entrar'}});
  (async()=>{
    if(params.get('auth')==='google-failed')status.textContent='Não foi possível concluir o acesso com Google.';
    try{const me=await apiFetch('/api/auth/me',{cache:'no-store'});if(me.ok){const d=await readJson(me);if(d.ok&&d.user)return location.replace(safeNext())}}catch{}
    initGoogle();
  })();
})();
