(()=>{
  const targets={
    '/membro.html':'/inicio.html',
    '/suporte.html':'/inicio.html',
    '/canal.html':'/inicio.html',
    '/termos.html':'/inicio.html',
    '/privacidade.html':'/inicio.html',
    '/painel.html':'/inicio.html'
  };
  function go(target){ location.assign(target||targets[location.pathname]||'/inicio.html'); }
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-back-target]');
    if(!btn)return;
    e.preventDefault();e.stopPropagation();
    go(btn.getAttribute('data-back-target'));
  });
})();
