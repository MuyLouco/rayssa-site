(() => {
  const token = location.pathname.match(/^\/ppp\/([A-Za-z0-9_-]{12,80})\/?$/)?.[1] || ''
  const API = 'https://api.rayssamd.shop'
  const input = document.getElementById('photoInput')
  const picker = document.getElementById('picker')
  const preview = document.getElementById('preview')
  const previewImg = document.getElementById('previewImg')
  const changeBtn = document.getElementById('changeBtn')
  const sendBtn = document.getElementById('sendBtn')
  const status = document.getElementById('status')
  const groupName = document.getElementById('groupName')
  const counter = document.getElementById('counter')
  const cooldown = document.getElementById('cooldown')
  const cooldownTime = document.getElementById('cooldownTime')
  let file = null, objectUrl = null, maxBytes = 6 * 1024 * 1024
  let nextSendAt = 0, serverOffset = 0, sessionActive = false, loadingSession = false, sending = false

  const setStatus = (text='', kind='') => { status.textContent = text; status.className = `status ${kind}`.trim() }
  const remainingMs = () => Math.max(0, nextSendAt - (Date.now() + serverOffset))
  function renderCooldown() {
    const left = remainingMs()
    const locked = left > 0
    cooldown.hidden = !locked
    if (locked) {
      const sec = Math.ceil(left / 1000), m = Math.floor(sec / 60), s = sec % 60
      cooldownTime.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
    }
    picker.disabled = !sessionActive || locked
    changeBtn.disabled = !sessionActive || locked
    sendBtn.disabled = !sessionActive || locked || !file || sending
  }
  const resetPreview = () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = null; file = null; input.value = ''; preview.hidden = true; picker.hidden = false; sendBtn.disabled = true
  }

  async function loadSession() {
    if (loadingSession) return
    if (!token) { groupName.textContent = 'Link inválido'; setStatus('Peça um link ativo ao administrador.', 'err'); renderCooldown(); return }
    loadingSession = true
    try {
      const r = await fetch(`${API}/api/ppp/${encodeURIComponent(token)}`, { cache: 'no-store', credentials: 'omit' })
      const data = await r.json().catch(() => ({}))
      if (!r.ok || !data.ok) throw new Error(data.detail || 'Não foi possível conectar à Rayssa. Tente novamente.')
      groupName.textContent = data.groupName || 'Grupo'
      if (!sessionActive) setStatus('')
      sessionActive = true
      if (Number(data.serverNow)) serverOffset = Number(data.serverNow) - Date.now()
      nextSendAt = Number(data.nextSendAt || 0)
      renderCooldown()
      maxBytes = Number(data.maxUploadBytes || maxBytes)
      counter.textContent = data.totalSent ? `${data.totalSent} foto${data.totalSent === 1 ? '' : 's'} enviada${data.totalSent === 1 ? '' : 's'}` : 'Nenhuma foto enviada ainda'
    } catch (e) {
      groupName.textContent = 'PPP indisponível'
      setStatus(e.message || 'Este link não está mais ativo.', 'err')
      sessionActive = false
      picker.disabled = true
      renderCooldown()
    } finally { loadingSession = false }
  }

  function selectPhoto(selected) {
    if (!selected || !sessionActive || sending) return
    if (!['image/jpeg','image/png','image/webp'].includes(selected.type)) { setStatus('Use uma foto JPG, PNG ou WebP.', 'err'); resetPreview(); return }
    if (selected.size > maxBytes) { setStatus('Essa foto passa de 6 MB. Escolha uma menor.', 'err'); resetPreview(); return }
    file = selected
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = URL.createObjectURL(file)
    previewImg.src = objectUrl
    preview.hidden = false; picker.hidden = true; sendBtn.disabled = false
    renderCooldown()
    setStatus('')
  }

  picker.addEventListener('click', () => input.click())
  changeBtn.addEventListener('click', () => input.click())
  input.addEventListener('change', () => selectPhoto(input.files?.[0]))

  sendBtn.addEventListener('click', async () => {
    if (!file || sendBtn.disabled || sending) return
    sending = true
    const original = sendBtn.innerHTML
    sendBtn.disabled = true
    sendBtn.innerHTML = '<span>ENVIANDO...</span><b>•••</b>'
    setStatus('Mandando a foto para a Rayssa...')
    try {
      const r = await fetch(`${API}/api/ppp/${encodeURIComponent(token)}/photo`, {
        credentials: 'omit',
        method: 'POST',
        headers: { 'Content-Type': file.type },
        body: file,
      })
      let data = {}
      try { data = await r.json() } catch {}
      if (!r.ok || !data.ok) {
        const wait = Number(data.retryAfter || 0)
        if (wait) { nextSendAt = Date.now() + serverOffset + wait * 1000; renderCooldown() }
        throw new Error(wait ? `PPP ocupado. Aguarde o cronômetro.` : (data.detail || 'Não consegui enviar a foto.'))
      }
      nextSendAt = Number(data.nextSendAt || (Date.now() + serverOffset + 120000))
      renderCooldown()
      setStatus(`Foto #${data.number || ''} enviada. Próxima foto libera em 2 minutos.`, 'ok')
      resetPreview()
      await loadSession()
    } catch (e) {
      setStatus(e.message || 'Falha ao enviar.', 'err')
    } finally {
      sending = false
      sendBtn.innerHTML = original
      renderCooldown()
    }
  })

  addEventListener('beforeunload', () => { if (objectUrl) URL.revokeObjectURL(objectUrl) })
  renderCooldown()
  loadSession()
  setInterval(renderCooldown, 250)
  if (token) {
    setInterval(() => { if (!document.hidden && !sending) loadSession() }, 15000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !sending) loadSession() })
  }
})()
