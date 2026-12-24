const crypto = require('crypto')

const botSockets = new Set()
const siteSockets = new Set()
const ownerSockets = new Set()

function event(type, payload = {}, source = 'api') {
  return { id: crypto.randomUUID(), type, source, payload, createdAt: new Date().toISOString() }
}

function safeSend(ws, data) {
  if (ws.readyState !== ws.OPEN) return false
  ws.send(JSON.stringify(data))
  return true
}

function broadcast(sockets, data) {
  for (const ws of sockets) if (!safeSend(ws, data)) sockets.delete(ws)
}

function addSocket(set, ws) {
  set.add(ws)
  ws.on('close', () => set.delete(ws))
  ws.on('error', () => set.delete(ws))
}

function addBot(ws) { addSocket(botSockets, ws) }
function addSite(ws) { addSocket(siteSockets, ws) }
function addOwner(ws) { addSocket(ownerSockets, ws) }
function toBots(data) { broadcast(botSockets, data); return botSockets.size }
function toSites(data) { broadcast(siteSockets, data); return siteSockets.size }
function toOwners(data) { broadcast(ownerSockets, data); return ownerSockets.size }

function status() {
  return {
    api: 'online',
    botConnected: botSockets.size > 0,
    botConnections: botSockets.size,
    siteConnections: siteSockets.size,
    ownerConnections: ownerSockets.size
  }
}

module.exports = { event, addBot, addSite, addOwner, toBots, toSites, toOwners, status }
