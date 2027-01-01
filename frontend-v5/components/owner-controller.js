'use strict'
const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]
const API_BASE = 'https://api.rayssamd.shop'
const apiFetch = async (path, options = {}) => {
  const response = await fetch(API_BASE + path, { ...options, credentials: 'include' })
  if (path.startsWith('/api/owner/') && [401,403].includes(response.status)) show(false)
  return response
}
let ws = null
let selectedGroup = null
let groups = []
let rents = []
let selectedRent = null
let rentFilter = 'all'
const allowedTabs = new Set(['overview','groups','rent','customers','notifications','logs','settings','diagnostics','call-player'])
const requestedTab = location.hash.slice(1)
let currentTab = allowedTabs.has(requestedTab) ? requestedTab : 'overview'
let statusLoading=false, dashboardLoading=false, ownerAuthenticated=false
let reconnectTimer = null
let feedbackTimer = null
let rentPlans = []
let rentHistory = []
let rentSearch = ''
const controlPending = new Map()
const controlEarly = new Map()

function log(msg, type = '') {
  const box = $('#logs')
  if (!box) return
  const d = document.createElement('div')
  d.className = `log ${type}`.trim()
  d.textContent = `${new Date().toLocaleTimeString('pt-BR')} — ${msg}`
  box.prepend(d)
  if (['good','bad'].includes(type) && msg !== 'Conexão segura do painel ativa.') { const feedback = $('#ownerFeedback'); if(feedback) {feedback.textContent=msg;feedback.className='ownerFeedback '+type;feedback.hidden=false;clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>{feedback.hidden=true},5500)} }
}

function setTab(name) {
  const view = document.querySelector(`[data-view="${CSS.escape(name)}"]`)
  if (!view) return
  currentTab = name
  if (location.hash !== '#' + name) history.replaceState(null, '', location.pathname + location.search + '#' + name)
  $$('.panelSection').forEach(el => el.classList.toggle('active', el.dataset.view === name))
  $$('[data-tab]').forEach(el => { const active=el.dataset.tab===name;el.classList.toggle('active',active);if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current') })
  $('#adminMoreTrigger')?.classList.toggle('active', ['customers','notifications','logs','settings','call-player'].includes(name))
  window.scrollTo({ top: 0, behavior: 'smooth' })
  if (name === 'groups' && groups.length === 0) log('Aba de grupos aberta.')
  if (name === 'rent' && rents.length === 0) loadRentDashboard()
  if (name === 'notifications') { loadNotifyRecipients(); loadOwnerAlerts(); }
  if (name === 'customers') loadCustomers()
  if (name === 'overview' || name === 'settings') loadOwnerDashboard()
}

function bindNavigation() {
  $$('[data-tab]').forEach(btn => btn.addEventListener('click', () => setTab(btn.dataset.tab)))
  $$('[data-go]').forEach(btn => btn.addEventListener('click', () => setTab(btn.dataset.go)))
  window.addEventListener('hashchange', () => { const next = location.hash.slice(1); if(ownerAuthenticated && allowedTabs.has(next)) setTab(next) })
}

async function session() {
  try {
    const r = await apiFetch('/api/auth/session', { credentials: 'include', cache: 'no-store' })
    const d = await r.json()
    if (!r.ok || !d.authenticated || d.user?.role !== 'owner') return location.replace('/inicio.html')
    show(true, d.user)
  } catch {
    location.replace('/inicio.html')
  }
}

function show(ok, user = null) {
  const gate = $('#accessGuard')
  if (gate) gate.classList.toggle('hidden', ok)
  $('#panelView').classList.toggle('hidden', !ok)
  ownerAuthenticated=ok
  if (!ok) { clearTimeout(reconnectTimer); try { ws?.close(); $('#rentDialog')?.close() } catch {} location.replace('/inicio.html'); return }
  if (ok) {
    const label = $('#ownerIdentity')
    if (label && user) label.textContent = `${user.name || 'Luis'} · ${user.email || user.username || ''}`
    connect()
    refreshStatus()
    setTab(currentTab)
  }
}

$('#logout').addEventListener('click', async () => {
  try { await apiFetch('/api/auth/logout', { method: 'POST', credentials: 'include' }) } catch {}
  location.replace('/')
})

async function refreshStatus() {
  if(!ownerAuthenticated||statusLoading||document.hidden)return;statusLoading=true;
  try {
    const r = await apiFetch('/api/status', { cache: 'no-store' })
    const d = await r.json()
    const botOn = Boolean(d.botConnected)
    $('#oApi').textContent = d.ok ? 'Online' : 'Offline'
    $('#oBot').textContent = botOn ? 'Online' : 'Offline'
    $('#ownerStatus').textContent = botOn ? '● Rayssa online' : '● Rayssa offline'
    $('#ownerStatus').classList.toggle('offlinePill', !botOn)
  } catch {
    $('#oApi').textContent = 'Offline'
    $('#oBot').textContent = 'Offline'
    $('#ownerStatus').textContent = '● Sem conexão'
    $('#ownerStatus').classList.add('offlinePill')
  } finally {statusLoading=false}
}


function fmtBytes(v){const n=Number(v||0);if(!n)return'—';const u=['B','KB','MB','GB','TB'];let x=n,i=0;while(x>=1024&&i<u.length-1){x/=1024;i++}return`${x>=10||i===0?x.toFixed(0):x.toFixed(1)} ${u[i]}`}
function fmtUptime(sec){sec=Math.max(0,Number(sec||0));const d=Math.floor(sec/86400),h=Math.floor(sec%86400/3600),m=Math.floor(sec%3600/60);return d?`${d}d ${h}h`:`${h}h ${m}m`}
function setBar(id,value){const el=$(id);if(el)el.style.width=`${Math.max(0,Math.min(100,Number(value||0)))}%`}
async function loadOwnerDashboard(){
  if(!ownerAuthenticated||dashboardLoading||document.hidden)return;dashboardLoading=true;
  const btn=$('#refreshDashboard');if(btn){btn.disabled=true;btn.textContent='Atualizando…'}
  try{const r=await apiFetch('/api/owner/dashboard',{credentials:'same-origin',cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Falha ao carregar estatísticas.');
    $('#dashAccounts').textContent=d.accounts.total;$('#dashAccountsMeta').textContent=`${d.accounts.activeSessions} sessão(ões) ativa(s)`;$('#dashRents').textContent=d.rent.total==null?'—':d.rent.total;$('#dashRentsMeta').textContent=d.rent.total==null?'Rayssa indisponível':`${d.rent.clients} clientes · ${d.rent.owner} dono`;$('#dashPush').textContent=d.notifications.subscriptions;$('#dashOrders').textContent=d.commerce.orders;$('#dashOrdersMeta').textContent=`${d.commerce.paid} pago(s) · ${d.commerce.pendingTopups} recarga(s) pendente(s)`;
    $('#settingsAccounts').textContent=d.accounts.total;$('#settingsSessions').textContent=d.accounts.activeSessions;$('#settingsWallets').textContent=d.commerce.wallets;$('#settingsWalletTotal').textContent=Number(d.commerce.walletTotal||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const mem=d.host.memory?.percent||0;$('#hostMemoryPercent').textContent=`${mem}%`;setBar('#hostMemoryBar',mem);$('#hostMemoryText').textContent=`${fmtBytes(d.host.memory?.used)} de ${fmtBytes(d.host.memory?.total)}`;
    const cpuPct=Math.min(100,Math.round((Number(d.host.load1||0)/Math.max(1,Number(d.host.cpuCount||1)))*100));$('#hostCpuLoad').textContent=`${cpuPct}%`;setBar('#hostCpuBar',cpuPct);$('#hostCpuText').textContent=`load ${Number(d.host.load1||0).toFixed(2)} · ${d.host.cpuCount} vCPU`;
    const disk=d.host.disk?.percent||0;$('#hostDiskPercent').textContent=d.host.disk?`${disk}%`:'—';setBar('#hostDiskBar',disk);$('#hostDiskText').textContent=d.host.disk?`${fmtBytes(d.host.disk.used)} de ${fmtBytes(d.host.disk.total)}`:'não disponível';
    $('#hostUptime').textContent=fmtUptime(d.host.uptime?.system);$('#hostNode').textContent=d.host.node;$('#hostProcessMemory').textContent=fmtBytes(d.host.memory?.processRss);$('#hostPlatform').textContent=`${d.host.platform} · ${d.host.arch}`;
  }catch(e){log(e.message,'bad')}finally{dashboardLoading=false;if(btn){btn.disabled=false;btn.textContent='Atualizar'}}
}
$('#refreshDashboard')?.addEventListener('click',loadOwnerDashboard)
async function runMaintenance(action,label){const st=$('#maintenanceStatus');if(st)st.textContent='Executando…';try{const r=await apiFetch('/api/owner/maintenance',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({action})}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Não foi possível executar.');if(st)st.textContent=`${label}: ${d.removed||0} item(ns) removido(s).`;loadOwnerDashboard()}catch(e){if(st)st.textContent=e.message}}
$('#pruneSessions')?.addEventListener('click',()=>runMaintenance('prune-sessions','Sessões expiradas'))
$('#pruneNotifications')?.addEventListener('click',()=>runMaintenance('prune-notifications','Notificações antigas'))

function connect() {
  clearTimeout(reconnectTimer)
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return
  ws = new WebSocket('wss://api.rayssamd.shop/ws/owner')
  ws.onopen = () => log('Conexão segura do painel ativa.', 'good')
  ws.onmessage = e => {
    let ev
    try { ev = JSON.parse(e.data) } catch { return }
    if (ev.type === 'control.result' || ev.type === 'control.error') {
      const requestId = String(ev.payload?.requestId || '')
      const packet = { ok: ev.type === 'control.result' && ev.payload?.ok !== false, payload: ev.payload || {} }
      const waiter = controlPending.get(requestId)
      if (waiter) {
        clearTimeout(waiter.timer)
        controlPending.delete(requestId)
        if (packet.ok) waiter.resolve(packet.payload.data || {})
        else waiter.reject(new Error(packet.payload.detail || packet.payload.error || 'Falha no controle da Rayssa'))
      } else if (requestId) {
        controlEarly.set(requestId, { ...packet, at: Date.now() })
        setTimeout(() => controlEarly.delete(requestId), 10000)
      }
      return
    }
    if (ev.type === 'whatsapp.groups.list') {
      groups = Array.isArray(ev.payload?.groups) ? ev.payload.groups : []
      renderGroups()
      $('#oGroups').textContent = groups.length
      log(`Rayssa retornou ${groups.length} grupos.`, 'good')
    } else if (ev.type === 'whatsapp.group.sent') {
      log(`Mensagem enviada em ${ev.payload?.groupName || 'grupo'}.`, 'good')
    } else if (ev.type === 'whatsapp.group.error') {
      log(`Erro: ${ev.payload?.detail || ev.payload?.error || 'falha desconhecida'}`, 'bad')
    } else if (ev.type === 'rent.list') {
      rents = Array.isArray(ev.payload?.rents) ? ev.payload.rents : []
      renderRents()
      log(`${rents.length} aluguel(is) carregado(s) direto da Rayssa.`, 'good')
    } else if (ev.type === 'rent.renewed') {
      log(`Aluguel renovado +${ev.payload?.days || 0} dias.`, 'good')
      try { $('#rentDialog').close() } catch {}
    } else if (ev.type === 'rent.cancelled') {
      log(`Aluguel de ${ev.payload?.groupName || 'grupo'} cancelado.`, 'good')
      try { $('#rentDialog').close() } catch {}
    } else if (ev.type === 'rent.error') {
      log(`Aluguel: ${ev.payload?.detail || ev.payload?.error || 'falha'}`, 'bad')
    } else if (ev.type === 'bot.status') {
      refreshStatus()
    }
  }
  ws.onclose = () => {
    if (ownerAuthenticated && !$('#panelView').classList.contains('hidden')) reconnectTimer = setTimeout(connect, 2500)
  }
  ws.onerror = () => { try { ws.close() } catch {} }
}

async function ownerEvent(type, payload = {}) {
  const r = await apiFetch('/api/owner/event', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ type, payload })
  })
  if (r.status === 401) {
    show(false)
    throw new Error('Sua sessão expirou. Entre novamente.')
  }
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.ok) throw new Error(d.error || 'Falha ao enviar evento')
  return d
}

$('#refreshGroups').addEventListener('click', async e => {
  const btn = e.currentTarget
  btn.disabled = true
  btn.textContent = 'Carregando...'
  try {
    log('Pedindo à Rayssa a lista real de grupos...')
    const data = await ownerControl('whatsapp.groups.list')
    groups = Array.isArray(data?.groups) ? data.groups : []
    selectedGroup = null
    $('#selected').textContent = 'Nenhum grupo selecionado'
    $('#oGroups').textContent = String(groups.length)
    renderGroups()
    log(`Rayssa retornou ${groups.length} grupo(s).`, 'good')
  } catch (err) {
    log(err.message || 'Não foi possível carregar os grupos.', 'bad')
  } finally {
    btn.disabled = false
    btn.textContent = 'Atualizar grupos'
  }
})

function renderGroups() {
  const box = $('#groups')
  box.replaceChildren()
  for (const g of groups) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `group${selectedGroup?.token === g.token ? ' active' : ''}`
    const title = document.createElement('b')
    title.textContent = String(g.name || 'Grupo')
    const meta = document.createElement('small')
    meta.textContent = `${Number(g.participants || 0)} membros`
    b.append(title, meta)
    b.addEventListener('click', () => {
      selectedGroup = g
      $('#selected').textContent = `Selecionado: ${g.name}`
      renderGroups()
      log(`Grupo selecionado: ${g.name}`)
    })
    box.appendChild(b)
  }
  if (!groups.length) {
    box.innerHTML = '<div class="emptyState"><span class="uiSymbol" aria-hidden="true">&#9673;</span><b>Nenhum grupo retornado</b><small>Confira se a Rayssa está online.</small></div>'
  }
}

$('#message').addEventListener('input', e => { $('#charCount').textContent = `${e.target.value.length} / 700` })

$('#send').addEventListener('click', async e => {
  const message = $('#message').value.trim()
  if (!selectedGroup) return log('Selecione um grupo primeiro.', 'bad')
  if (!message) return log('Escreva uma mensagem.', 'bad')
  const btn = e.currentTarget
  btn.disabled = true
  btn.textContent = 'Enviando...'
  try {
    log(`Enviando para ${selectedGroup.name}...`)
    await ownerEvent('whatsapp.group.send', { groupToken: selectedGroup.token, message })
    $('#message').value = ''
    $('#charCount').textContent = '0 / 700'
  } catch (err) {
    log(err.message, 'bad')
  } finally {
    btn.disabled = false
    btn.textContent = 'Enviar pelo WhatsApp'
  }
})

$('#clearLogs').addEventListener('click', () => { $('#logs').replaceChildren(); log('Logs limpos.') })

document.addEventListener('visibilitychange', () => { if (!document.hidden&&ownerAuthenticated) { refreshStatus(); if(currentTab==='overview'||currentTab==='settings')loadOwnerDashboard() } })
bindNavigation()
session()
setInterval(()=>{if(document.hidden||!ownerAuthenticated)return;refreshStatus();if(currentTab==='overview')loadOwnerDashboard()}, 30000)

function rentStatusLabel(r) {
  if (r.infinite || r.status === 'infinite') return 'Infinito'
  if (r.status === 'expiring') return 'Vence logo'
  if (r.status === 'warning') return 'Vencendo'
  return 'Ativo'
}

function rentStatusClass(r) {
  if (r.infinite || r.status === 'infinite') return 'infinite'
  if (r.status === 'expiring') return 'danger'
  if (r.status === 'warning') return 'warning'
  return 'active'
}

function fmtDate(value) {
  let ms
  if(typeof value==='number'||(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value.trim()))){
    const n=Number(value); ms=n<100_000_000_000?n*1000:n
  } else if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}/.test(value.trim())) ms=Date.parse(value)
  else return '—'
  if(!Number.isFinite(ms)||ms<Date.UTC(2000,0,1)||!Number.isFinite(new Date(ms).getTime()))return '—'
  return new Date(ms).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
}

function updateRentSummary(summary = {}) {
  $('#rentTotal').textContent = Number(summary.total ?? rents.length)
  $('#rentClients').textContent = Number(summary.clients ?? rents.filter(r => r.type === 'client').length)
  $('#rentOwner').textContent = Number(summary.owner ?? rents.filter(r => r.type === 'owner').length)
  $('#rentExpiring').textContent = Number(summary.expiring ?? rents.filter(r => ['warning','expiring'].includes(r.status)).length)
}

async function loadRents() {
  const btn = $('#refreshRents')
  if (btn) { btn.disabled = true; btn.textContent = 'Carregando...' }
  try {
    const data = await ownerControl('rent.list')
    rents = Array.isArray(data.rents) ? data.rents : []
    updateRentSummary(data.summary || {})
    renderRents()
    log(`${rents.length} aluguel(is) carregado(s).`, 'good')
  } catch (err) { log(err.message, 'bad') }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Atualizar dados' } }
}

async function loadRentPlans() {
  const btn = $('#refreshPlans')
  if (btn) { btn.disabled = true; btn.textContent = 'Carregando...' }
  try {
    const data = await ownerControl('rent.plans.list')
    rentPlans = Array.isArray(data.plans) ? data.plans : []
    renderRentPlans()
  } catch (err) { log(err.message, 'bad') }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Atualizar planos' } }
}

async function loadRentHistory() {
  const btn = $('#refreshRentHistory')
  if (btn) { btn.disabled = true; btn.textContent = 'Carregando...' }
  try {
    const data = await ownerControl('rent.history', { limit: 30 })
    rentHistory = Array.isArray(data.history) ? data.history : []
    renderRentHistory()
  } catch (err) { log(err.message, 'bad') }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Atualizar' } }
}

async function loadRentDashboard() {
  await Promise.allSettled([loadRents(), loadRentPlans(), loadRentHistory()])
}

$('#refreshRents')?.addEventListener('click', loadRents)
$('#refreshPlans')?.addEventListener('click', loadRentPlans)
$('#refreshRentHistory')?.addEventListener('click', loadRentHistory)
$('#rentSearch')?.addEventListener('input', e => { rentSearch = String(e.target.value || '').trim().toLowerCase(); renderRents() })
$$('[data-rent-filter]').forEach(b => b.addEventListener('click', () => {
  rentFilter = b.dataset.rentFilter
  $$('[data-rent-filter]').forEach(x => x.classList.toggle('active', x === b))
  renderRents()
}))

function renderRents() {
  const box = $('#rents'); if (!box) return
  box.replaceChildren()
  const list = rents.filter(r => {
    const filterOk = rentFilter === 'all'
      || r.type === rentFilter
      || (rentFilter === 'expiring' && ['warning','expiring'].includes(r.status))
    const hay = `${r.groupName || ''} ${r.client || ''}`.toLowerCase()
    return filterOk && (!rentSearch || hay.includes(rentSearch))
  })
  for (const r of list) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rentItem rentItemV2'
    const top = document.createElement('div'); top.className = 'rentTop'
    const titleWrap = document.createElement('div'); titleWrap.className = 'rentTitleWrap'
    const name = document.createElement('b'); name.textContent = r.groupName || 'Grupo'
    const sub = document.createElement('small'); sub.textContent = r.type === 'client' ? (r.client ? `Cliente ${r.client}` : 'Cliente sem número') : 'Aluguel do dono'
    titleWrap.append(name, sub)
    const badge = document.createElement('span'); badge.className = `rentStatus ${rentStatusClass(r)}`; badge.textContent = rentStatusLabel(r)
    top.append(titleWrap, badge)
    const foot = document.createElement('div'); foot.className = 'rentItemFoot'
    const time = document.createElement('span'); time.innerHTML = `<small>RESTANTE</small><b>${r.infinite ? '∞' : escapeHtml(r.remaining || '—')}</b>`
    const type = document.createElement('span'); type.innerHTML = `<small>TIPO</small><b>${r.type === 'owner' ? 'Dono' : (r.courtesy ? 'Cortesia' : 'Cliente')}</b>`
    const expiry = document.createElement('span'); expiry.innerHTML = `<small>VENCIMENTO</small><b>${r.infinite ? 'Sem limite' : fmtDate(r.expiresAt).split(' ')[0]}</b>`
    foot.append(time, type, expiry)
    b.append(top, foot)
    b.addEventListener('click', () => openRent(r))
    box.appendChild(b)
  }
  if (!list.length) box.innerHTML = '<div class="emptyState"><span>⌕</span><b>Nenhum aluguel encontrado</b><small>Ajuste a busca ou os filtros.</small></div>'
}

async function ensureGroupsForRent() {
  if (groups.length) return groups
  try {
    const data = await ownerControl('whatsapp.groups.list')
    groups = Array.isArray(data.groups) ? data.groups : []
    $('#oGroups').textContent = groups.length
    renderGroups()
  } catch (err) { log(err.message, 'bad') }
  return groups
}

async function fillRentGroupTargets() {
  const select = $('#rentGroupTarget'); if (!select || !selectedRent) return
  select.innerHTML = '<option value="">Carregando grupos...</option>'
  await ensureGroupsForRent()
  select.replaceChildren()
  const first = document.createElement('option'); first.value = ''; first.textContent = 'Selecione outro grupo'; select.appendChild(first)
  for (const g of groups) {
    if (String(g.name || '') === String(selectedRent.groupName || '')) continue
    const o = document.createElement('option'); o.value = g.token; o.textContent = `${g.name} · ${Number(g.participants || 0)} membros`; select.appendChild(o)
  }
}

function openRent(r) {
  selectedRent = r
  $('#rentModalName').textContent = r.groupName || 'Grupo'
  $('#rentModalRemaining').textContent = r.infinite ? '∞ Infinito' : (r.remaining || '—')
  $('#rentModalStatus').textContent = rentStatusLabel(r)
  $('#rentModalType').textContent = r.type === 'owner' ? 'Dono' : (r.courtesy ? 'Cortesia' : 'Cliente')
  $('#rentModalExpires').textContent = r.infinite ? 'Sem limite' : fmtDate(r.expiresAt)
  $('#rentModalMeta').textContent = r.type === 'client' && r.client ? `Cliente atual: ${r.client}` : 'Sem cliente vinculado.'
  $('#rentClientNumber').value = r.client || ''
  $('#rentClientHint').textContent = r.type === 'owner' ? 'Informar um número transforma este aluguel em cliente sem perder o tempo.' : 'Troque o número sem perder o tempo restante.'
  $('#setRentOwner').hidden = r.type === 'owner'
  $('#rentDays').value = '30'
  $('#rentDialog').showModal()
  fillRentGroupTargets()
}

$$('[data-days]').forEach(b => b.addEventListener('click', () => { $('#rentDays').value = b.dataset.days }))

async function runRentAction(btn, workingText, normalText, action, args, successText, close = false) {
  if (!btn) return
  btn.disabled = true; btn.textContent = workingText
  try {
    const data = await ownerControl(action, args)
    log(successText(data), 'good')
    await Promise.allSettled([loadRents(), loadRentHistory()])
    if (close) { try { $('#rentDialog').close() } catch {} }
    else if (selectedRent) {
      const newer = rents.find(x => x.token === selectedRent.token) || rents.find(x => x.groupName === selectedRent.groupName)
      if (newer) openRentRefresh(newer)
    }
    return data
  } catch (err) { log(err.message, 'bad'); throw err }
  finally { btn.disabled = false; btn.textContent = normalText }
}

function openRentRefresh(r) {
  selectedRent = r
  $('#rentModalRemaining').textContent = r.infinite ? '∞ Infinito' : (r.remaining || '—')
  $('#rentModalStatus').textContent = rentStatusLabel(r)
  $('#rentModalType').textContent = r.type === 'owner' ? 'Dono' : (r.courtesy ? 'Cortesia' : 'Cliente')
  $('#rentModalExpires').textContent = r.infinite ? 'Sem limite' : fmtDate(r.expiresAt)
  $('#rentModalMeta').textContent = r.type === 'client' && r.client ? `Cliente atual: ${r.client}` : 'Sem cliente vinculado.'
  $('#rentClientNumber').value = r.client || ''
  $('#setRentOwner').hidden = r.type === 'owner'
}

$('#renewRent')?.addEventListener('click', async e => {
  if (!selectedRent) return
  const days = Number($('#rentDays').value)
  if (!Number.isInteger(days) || days < 1 || days > 3650) return log('Informe uma quantidade válida de dias.', 'bad')
  try { await runRentAction(e.currentTarget, 'Renovando...', 'Renovar aluguel', 'rent.renew', { rentToken:selectedRent.token, days }, () => `Aluguel renovado em +${days} dia(s).`) } catch {}
})

$('#saveRentClient')?.addEventListener('click', async e => {
  if (!selectedRent) return
  const client = String($('#rentClientNumber').value || '').replace(/\D/g, '')
  if (client.length < 8) return log('Informe o número com DDI e DDD.', 'bad')
  try { await runRentAction(e.currentTarget, 'Salvando...', 'Salvar como cliente', 'rent.client.set', { rentToken:selectedRent.token, client }, () => `Cliente do aluguel atualizado para ${client}.`) } catch {}
})

$('#setRentOwner')?.addEventListener('click', async e => {
  if (!selectedRent) return
  if (!confirm(`Transformar “${selectedRent.groupName}” em aluguel do dono? O cliente atual será removido, mas o tempo permanece.`)) return
  try { await runRentAction(e.currentTarget, 'Alterando...', 'Transformar em aluguel do dono', 'rent.owner.set', { rentToken:selectedRent.token }, () => 'Aluguel convertido para dono.') } catch {}
})

$('#moveRentGroup')?.addEventListener('click', async e => {
  if (!selectedRent) return
  const groupToken = $('#rentGroupTarget').value
  if (!groupToken) return log('Escolha o grupo de destino.', 'bad')
  const opt = $('#rentGroupTarget').selectedOptions?.[0]
  if (!confirm(`Mover o aluguel de “${selectedRent.groupName}” para “${opt?.textContent || 'outro grupo'}”? O tempo e o cliente serão mantidos.`)) return
  try { await runRentAction(e.currentTarget, 'Movendo...', 'Mover aluguel para este grupo', 'rent.move_group', { rentToken:selectedRent.token, groupToken }, data => `Aluguel movido para ${data.groupName || 'o novo grupo'}.`, true) } catch {}
})

$('#cancelRent')?.addEventListener('click', async e => {
  if (!selectedRent) return
  if (!confirm(`Cancelar definitivamente o aluguel de “${selectedRent.groupName}”? A Rayssa sairá do grupo.`)) return
  try { await runRentAction(e.currentTarget, 'Cancelando...', 'Cancelar definitivamente', 'rent.cancel', { rentToken:selectedRent.token }, data => `Aluguel de ${data.groupName || selectedRent.groupName} cancelado.`, true) } catch {}
})

function renderRentPlans() {
  const box = $('#rentPlans'); if (!box) return
  box.replaceChildren()
  for (const p of rentPlans) {
    const card = document.createElement('div'); card.className = 'rentPlanItem'
    const head = document.createElement('div'); head.className = 'rentPlanHead'
    const text = document.createElement('div')
    const name = document.createElement('b'); name.textContent = p.label || `${p.days} dias`
    const sub = document.createElement('small'); sub.textContent = `${Number(p.hours || 0)} horas · plano #${p.id}`
    text.append(name, sub)
    const current = document.createElement('strong'); current.textContent = `${Number(p.price || 0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})} RC`
    head.append(text, current)
    const row = document.createElement('div'); row.className = 'rentPlanEdit'
    const input = document.createElement('input'); input.className = 'input'; input.type = 'number'; input.inputMode = 'decimal'; input.min = '0'; input.step = '0.01'; input.value = Number(p.price || 0).toFixed(2)
    const save = document.createElement('button'); save.className = 'btn ghost'; save.type = 'button'; save.textContent = 'Salvar preço'
    save.addEventListener('click', async () => {
      const price = Number(String(input.value).replace(',', '.'))
      if (!Number.isFinite(price) || price < 0) return log('Preço inválido.', 'bad')
      save.disabled = true; save.textContent = 'Salvando...'
      try {
        const data = await ownerControl('rent.plan.price_set', { id:p.id, price })
        log(`${p.label}: preço atualizado para ${Number(data.plan?.price ?? price).toFixed(2)} RC.`, 'good')
        await Promise.allSettled([loadRentPlans(), loadRentHistory()])
      } catch (err) { log(err.message, 'bad') }
      finally { save.disabled = false; save.textContent = 'Salvar preço' }
    })
    row.append(input, save); card.append(head, row); box.appendChild(card)
  }
  if (!rentPlans.length) box.innerHTML = '<div class="emptyState"><span>◌</span><b>Nenhum plano retornado</b><small>Confira se a Rayssa está online.</small></div>'
}

function renderRentHistory() {
  const box = $('#rentHistory'); if (!box) return
  box.replaceChildren()
  const labels = { renew:'Renovação', 'client.set':'Cliente alterado', 'owner.set':'Virou dono', move_group:'Grupo alterado', cancel:'Cancelamento', 'plan.price_set':'Preço alterado' }
  for (const h of rentHistory) {
    const row = document.createElement('div'); row.className = 'rentHistoryRow'
    const dot = document.createElement('i'); dot.className = 'rentHistoryDot'
    const body = document.createElement('div')
    const top = document.createElement('div'); top.className = 'rentHistoryTop'
    const title = document.createElement('b'); title.textContent = labels[h.action] || h.action || 'Alteração'
    const date = document.createElement('small'); date.textContent = fmtDate(h.createdAt)
    top.append(title,date)
    const detail = document.createElement('p'); detail.textContent = `${h.groupName || 'Aluguel'}${h.detail ? ` · ${h.detail}` : ''}`
    body.append(top, detail); row.append(dot, body); box.appendChild(row)
  }
  if (!rentHistory.length) box.innerHTML = '<div class="emptyState"><span>⌁</span><b>Nenhuma alteração registrada</b><small>As próximas ações feitas por aqui aparecerão neste histórico.</small></div>'
}

// API administrativa genérica: novas telas podem usar capacidades já expostas pela Rayssa
// sem precisar alterar o servidor da Bridge.
async function ownerControl(action, args = {}) {
  const r = await apiFetch('/api/owner/control', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    body: JSON.stringify({ action, args })
  })
  if (r.status === 401 || r.status === 403) {
    show(false)
    throw new Error('Sua sessão expirou ou não tem permissão de dono. Entre novamente.')
  }
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.ok) throw new Error(d.detail || d.error || 'Falha no controle da Rayssa')
  return d.data && typeof d.data === 'object' ? d.data : {}
}
window.RayssaOwnerControl = ownerControl


async function loadNotifyRecipients(){
  const sel=$('#notifyTarget'); if(!sel)return;
  try{const r=await apiFetch('/api/owner/notifications/recipients',{credentials:'same-origin',cache:'no-store'});const d=await r.json();if(r.status===401){show(false);return}const current=sel.value;sel.innerHTML='<option value="all">Todos que permitiram notificações</option>';for(const x of (d.recipients||[])){const o=document.createElement('option');o.value=x.deviceId;o.textContent=x.phone?`${x.phone} · ${x.label||'dispositivo'}`:(x.label||'Dispositivo');sel.appendChild(o)}if([...sel.options].some(o=>o.value===current))sel.value=current;$('#notifyAdminStatus').textContent=`${(d.recipients||[]).length} dispositivo(s) com notificações ativas.`}catch{$('#notifyAdminStatus').textContent='Não foi possível carregar os dispositivos.'}}
$('#refreshNotifyRecipients')?.addEventListener('click',loadNotifyRecipients);
$('#sendSiteNotification')?.addEventListener('click',async e=>{const btn=e.currentTarget,body=$('#notifyBody').value.trim(),title=$('#notifyTitle').value.trim()||'Rayssa MD',target=$('#notifyTarget').value;if(!body)return $('#notifyAdminStatus').textContent='Escreva uma mensagem.';btn.disabled=true;btn.textContent='Enviando...';try{const r=await apiFetch('/api/owner/notifications/send',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({target,title,body})});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.detail||d.error||'Falha');$('#notifyAdminStatus').textContent=`Notificação enviada para ${d.targets||0} dispositivo(s).`;$('#notifyBody').value=''}catch(err){$('#notifyAdminStatus').textContent=err.message}finally{btn.disabled=false;btn.textContent='Enviar notificação'}});

const adminMoreTrigger = document.getElementById('adminMoreTrigger')
const adminMoreSheet = document.getElementById('adminMoreSheet')
const adminMoreBackdrop = document.getElementById('adminMoreBackdrop')
const adminMoreClose = document.getElementById('adminMoreClose')
function toggleAdminMore(open){
  if(!adminMoreSheet || !adminMoreBackdrop) return
  adminMoreSheet.classList.toggle('open', !!open)
  adminMoreSheet.setAttribute('aria-hidden', open ? 'false' : 'true')
  adminMoreBackdrop.hidden = !open
  adminMoreTrigger?.setAttribute('aria-expanded', open ? 'true' : 'false')
  document.body.classList.toggle('adminSheetOpen', !!open)
}
adminMoreTrigger?.addEventListener('click', ()=>toggleAdminMore(true))
adminMoreClose?.addEventListener('click', ()=>toggleAdminMore(false))
adminMoreBackdrop?.addEventListener('click', ()=>toggleAdminMore(false))
document.addEventListener('keydown', e=>{if(e.key==='Escape'&&adminMoreSheet?.classList.contains('open')){toggleAdminMore(false);adminMoreTrigger?.focus()}})
document.querySelectorAll('#adminMoreSheet [data-tab]').forEach(btn=>btn.addEventListener('click', ()=>toggleAdminMore(false)))

function escapeHtml(v=''){const d=document.createElement('div');d.textContent=String(v);return d.innerHTML}


let customerRows=[]
let selectedCustomerEmail=''
function fmtMoney(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
async function loadCustomers(){
  const q=$('#customerSearch')?.value?.trim()||''
  const box=$('#customerList'); if(box)box.innerHTML='<div class="emptyState"><b>Carregando contas...</b></div>'
  try{const r=await apiFetch(`/api/owner/wallets?q=${encodeURIComponent(q)}`,{cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Não foi possível carregar as contas.');customerRows=d.accounts||[];renderCustomers()}catch(e){if(box)box.innerHTML=`<div class="emptyState"><b>${escapeHtml(e.message)}</b></div>`}
}
function renderCustomers(){
  const box=$('#customerList');if(!box)return;box.replaceChildren();
  if(!customerRows.length){box.innerHTML='<div class="emptyState"><b>Nenhuma conta encontrada.</b></div>';return}
  customerRows.forEach(c=>{const b=document.createElement('button');b.type='button';b.className='customerRow';b.innerHTML=`<div class="customerAvatar">${escapeHtml(String(c.name||c.email||'R').trim().charAt(0).toUpperCase())}</div><div><b>${escapeHtml(c.name||'Sem nome')}</b><small>${escapeHtml(c.email)}</small>${c.whatsapp?`<em>${escapeHtml(c.whatsapp)}</em>`:''}</div><strong>${c.balance==null?'—':fmtMoney(c.balance)}</strong>`;b.addEventListener('click',()=>openCustomer(c.email));box.appendChild(b)})
}
async function openCustomer(email){
  selectedCustomerEmail=email;const card=$('#walletAdjustCard');if(card)card.hidden=false;
  try{const r=await apiFetch(`/api/owner/wallets/${encodeURIComponent(email)}`,{cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Não foi possível abrir a carteira.');
    $('#walletCustomerName').textContent=d.profile?.displayName||email;$('#walletCustomerEmail').textContent=email;$('#walletAdminBalance').textContent=fmtMoney(d.wallet?.balance||0);renderWalletAdminHistory(d.wallet?.ledger||[]);card?.scrollIntoView({behavior:'smooth',block:'start'})
  }catch(e){log(e.message,'bad')}
}
function renderWalletAdminHistory(rows){const box=$('#walletAdminHistory');if(!box)return;box.innerHTML=rows.length?rows.slice(0,30).map(x=>`<div class="walletAdminRow"><span class="${x.type==='debito'?'debit':'credit'}">${x.type==='debito'?'−':'+'}</span><div><b>${escapeHtml(x.reason||'Ajuste')}</b><small>${fmtDate(x.createdAt)}</small></div><strong>${x.type==='debito'?'-':'+'}${fmtMoney(Math.abs(x.amount||0))}</strong></div>`).join(''):'<div class="emptyState"><b>Sem movimentações.</b></div>'}
$('#refreshCustomers')?.addEventListener('click',loadCustomers)
let customerSearchTimer=null
$('#customerSearch')?.addEventListener('input',()=>{clearTimeout(customerSearchTimer);customerSearchTimer=setTimeout(loadCustomers,250)})
$('#walletAdjustSubmit')?.addEventListener('click',async()=>{
  const status=$('#walletAdjustStatus');
  if(status){status.textContent='';status.className='walletAdjustStatus'}
  if(!selectedCustomerEmail){if(status){status.textContent='Selecione uma conta primeiro.';status.classList.add('bad')}return}
  const btn=$('#walletAdjustSubmit'),raw=String($('#walletAdjustAmount').value||'').trim().replace(',','.'),amount=Number(raw),mode=$('#walletAdjustMode').value,reason=$('#walletAdjustReason').value.trim()||'Ajuste administrativo';
  if(!Number.isFinite(amount)||amount<=0){if(status){status.textContent='Informe um valor maior que zero.';status.classList.add('bad')}return}
  if(amount>10000000){if(status){status.textContent='O limite por ajuste é R$ 10.000.000,00.';status.classList.add('bad')}return}
  btn.disabled=true;btn.textContent='Aplicando...';if(status)status.textContent='Processando ajuste...';
  try{
    const r=await apiFetch('/api/owner/wallets/adjust',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({email:selectedCustomerEmail,amount,mode,reason})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok||!d.ok){const msg=d.error==='insufficient_balance'?'Saldo insuficiente para retirar esse valor.':d.error==='invalid_adjustment'?'Valor de ajuste inválido.':d.error==='whatsapp_required'?'Essa conta precisa ter um WhatsApp vinculado antes de receber saldo.':d.error==='owner_only'?'Sua sessão de dono expirou.':d.detail||'Não foi possível ajustar o saldo.';throw new Error(msg)}
    $('#walletAdjustAmount').value='';$('#walletAdjustReason').value='';$('#walletAdminBalance').textContent=fmtMoney(d.wallet.balance);renderWalletAdminHistory(d.wallet.ledger||[]);
    if(status){status.textContent=`Saldo atualizado: ${fmtMoney(d.wallet.balance)}`;status.classList.add('good')}
    await loadCustomers();log(`Saldo de ${selectedCustomerEmail} atualizado.`,'good')
  }catch(e){if(status){status.textContent=e.message;status.classList.add('bad')}log(e.message,'bad')}finally{btn.disabled=false;btn.textContent='Aplicar ajuste'}
})


async function loadOwnerAlerts(){const box=$('#ownerAlertList');if(!box)return;box.innerHTML='<div class="muted">Carregando eventos…</div>';try{const r=await apiFetch('/api/owner/alerts',{credentials:'same-origin',cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok)throw new Error('Falha');const items=d.items||[];box.innerHTML=items.length?items.map(x=>`<article class="ownerAlertItem ${x.read?'':'unread'}"><span></span><div><small>${escapePanel(String(x.type||'EVENTO').toUpperCase())}</small><b>${escapePanel(x.title)}</b><p>${escapePanel(x.body)}</p></div><time>${fmtDate(x.createdAt)}</time></article>`).join(''):'<div class="muted">Nenhum evento recente.</div>'}catch{box.innerHTML='<div class="muted">Não foi possível carregar os eventos.</div>'}}
function escapePanel(v=''){const d=document.createElement('div');d.textContent=String(v);return d.innerHTML}
$('#markOwnerAlertsRead')?.addEventListener('click',async()=>{try{await apiFetch('/api/owner/alerts/read',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});loadOwnerAlerts()}catch{}})

