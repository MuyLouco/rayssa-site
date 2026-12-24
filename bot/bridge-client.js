const WebSocket = require('ws')

/**
 * Cliente da Rayssa para a ponte do site.
 *
 * onSiteEvent recebe eventos vindos do site.
 * Na integração real, essa função poderá chamar sock.sendMessage(...).
 */
function startRayssaBridge({ url, apiKey, onSiteEvent = async () => {} }) {
  if (!url || !apiKey) throw new Error('BRIDGE_URL e BOT_API_KEY são obrigatórios')

  let ws
  let reconnectTimer
  let stopped = false

  const connect = () => {
    if (stopped) return

    ws = new WebSocket(`${url.replace(/\/$/, '')}/ws/bot`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    })

    ws.on('open', () => console.log('🌐 Rayssa conectada à API/site'))

    ws.on('message', async raw => {
      try {
        const evt = JSON.parse(raw.toString())
        await onSiteEvent(evt)

        // Prova de ida e volta: site -> bot -> site
        if (evt.type === 'bridge.ping' && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'bridge.pong',
            payload: { message: `Rayssa recebeu: ${evt.payload?.message || ''}` }
          }))
        }
      } catch (err) {
        console.error('Erro no evento do site:', err.message)
      }
    })

    ws.on('close', () => {
      if (!stopped) reconnectTimer = setTimeout(connect, 3000)
    })

    ws.on('error', () => {
      // close agenda a reconexão
    })
  }

  connect()

  return {
    send(type, payload = {}) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false
      ws.send(JSON.stringify({ type, payload }))
      return true
    },
    stop() {
      stopped = true
      clearTimeout(reconnectTimer)
      ws?.close()
    }
  }
}

module.exports = { startRayssaBridge }
