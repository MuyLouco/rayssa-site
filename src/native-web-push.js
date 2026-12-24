const crypto = require('crypto')

function b64url(input) {
  return Buffer.from(input).toString('base64url')
}
function unb64url(input) {
  return Buffer.from(String(input || ''), 'base64url')
}
function hkdfExtract(salt, ikm) {
  return crypto.createHmac('sha256', salt).update(ikm).digest()
}
function hkdfExpand(prk, info, length) {
  let out = Buffer.alloc(0), prev = Buffer.alloc(0), i = 1
  while (out.length < length) {
    prev = crypto.createHmac('sha256', prk).update(Buffer.concat([prev, info, Buffer.from([i++])])).digest()
    out = Buffer.concat([out, prev])
  }
  return out.subarray(0, length)
}
function rawPublicFromJwk(jwk) {
  const x = unb64url(jwk.x), y = unb64url(jwk.y)
  if (x.length !== 32 || y.length !== 32) throw new Error('Chave pública VAPID inválida.')
  return Buffer.concat([Buffer.from([4]), x, y])
}
function jwkFromPrivateRaw(privateRaw, publicRaw) {
  if (privateRaw.length !== 32 || publicRaw.length !== 65 || publicRaw[0] !== 4) throw new Error('Chave VAPID inválida.')
  return { kty: 'EC', crv: 'P-256', d: b64url(privateRaw), x: b64url(publicRaw.subarray(1, 33)), y: b64url(publicRaw.subarray(33, 65)), ext: true }
}
function generateVAPIDKeys() {
  const ecdh = crypto.createECDH('prime256v1')
  ecdh.generateKeys()
  return { publicKey: b64url(ecdh.getPublicKey()), privateKey: b64url(ecdh.getPrivateKey()) }
}

let vapidDetails = null
function setVapidDetails(subject, publicKey, privateKey) {
  if (!/^mailto:|^https:\/\//i.test(String(subject || ''))) throw new Error('VAPID subject inválido.')
  const pub = unb64url(publicKey), priv = unb64url(privateKey)
  if (pub.length !== 65 || pub[0] !== 4 || priv.length !== 32) throw new Error('Par VAPID inválido.')
  vapidDetails = { subject: String(subject), publicKey: String(publicKey), privateKey: String(privateKey) }
}
function makeVapidAuthorization(endpoint) {
  if (!vapidDetails) throw new Error('VAPID não configurado.')
  const u = new URL(endpoint)
  const aud = `${u.protocol}//${u.host}`
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const payload = b64url(JSON.stringify({ aud, exp: now + 12 * 60 * 60, sub: vapidDetails.subject }))
  const signingInput = `${header}.${payload}`
  const pubRaw = unb64url(vapidDetails.publicKey)
  const privRaw = unb64url(vapidDetails.privateKey)
  const key = crypto.createPrivateKey({ key: jwkFromPrivateRaw(privRaw, pubRaw), format: 'jwk' })
  const sig = crypto.sign('sha256', Buffer.from(signingInput), { key, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${signingInput}.${b64url(sig)}, k=${vapidDetails.publicKey}`
}
function encryptPayload(subscription, payload) {
  const keys = subscription && subscription.keys || {}
  const uaPublic = unb64url(keys.p256dh)
  const authSecret = unb64url(keys.auth)
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length < 16) throw new Error('Assinatura push inválida.')

  const as = crypto.createECDH('prime256v1')
  as.generateKeys()
  const asPublic = as.getPublicKey()
  const shared = as.computeSecret(uaPublic)

  const prkKey = hkdfExtract(authSecret, shared)
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic])
  const ikm = hkdfExpand(prkKey, keyInfo, 32)
  const salt = crypto.randomBytes(16)
  const prk = hkdfExtract(salt, ikm)
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)

  const plain = Buffer.concat([Buffer.from(String(payload ?? ''), 'utf8'), Buffer.from([2])])
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce)
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()])

  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096, 0)
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, encrypted])
}
async function sendNotification(subscription, payload, options = {}) {
  if (!subscription || !subscription.endpoint) throw new Error('Endpoint push ausente.')
  const body = encryptPayload(subscription, payload)
  const ttl = Math.max(0, Number(options.TTL ?? options.ttl ?? 86400) || 0)
  let response
  try {
    response = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        'TTL': String(ttl),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        'Authorization': makeVapidAuthorization(subscription.endpoint),
        'Urgency': 'normal'
      },
      body
    })
  } catch (err) {
    err.statusCode ||= 0
    throw err
  }
  if (!response.ok) {
    const err = new Error(`Push recusado: HTTP ${response.status}`)
    err.statusCode = response.status
    try { err.body = await response.text() } catch {}
    throw err
  }
  return { statusCode: response.status, headers: response.headers }
}

module.exports = { generateVAPIDKeys, setVapidDetails, sendNotification }
