require('dotenv').config()

const http = require('http')
const path = require('path')
const crypto = require('crypto')
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const rateLimit = require('express-rate-limit')
const { WebSocketServer } = require('ws')
const fs = require('fs')
const os = require('os')
const webpush = require('./native-web-push')
const bridge = require('./bridge')

const PORT = Number(process.env.PORT || 3000)
const BOT_API_KEY = String(process.env.BOT_API_KEY || '').trim()
const OWNER_USERNAME = String(process.env.OWNER_USERNAME || 'luisfut918@gmail.com').trim()
const OWNER_PASSWORD = String(process.env.OWNER_PASSWORD || '').trim()
const SESSION_TTL = 12 * 60 * 60 * 1000
const sessions = new Map()
const pendingPublic = new Map()

const DEFAULT_GOOGLE_CLIENT_ID = '734935966384-qan7ovtnp66hcnur5ef1gmr448rc7l75.apps.googleusercontent.com'

function googleOAuthConfig() {
  return {
    clientId: String(process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID).trim(),
    clientSecret: String(process.env.GOOGLE_CLIENT_SECRET || '').trim()
  }
}

// Dados de conta nunca devem morar dentro da pasta que recebe atualizações.
// Padrão: ~/.rayssa-md/site-data, fora de qualquer pasta substituída em atualização.
// Pode ser sobrescrito com RAYSSA_SITE_DATA_DIR no ambiente.
const LEGACY_DATA_DIR = path.join(__dirname, '..', 'data')
const DATA_DIR = process.env.RAYSSA_SITE_DATA_DIR
  ? path.resolve(process.env.RAYSSA_SITE_DATA_DIR)
  : path.join(os.homedir(), '.rayssa-md', 'site-data')
const STATE_FILE = path.join(DATA_DIR, 'commerce-notifications.json')
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json')
const AVATAR_DIR = path.join(DATA_DIR, 'avatars')
fs.mkdirSync(DATA_DIR, { recursive: true })
fs.mkdirSync(AVATAR_DIR, { recursive: true })

function copyIfMissing(src, dst) {
  try {
    if (!fs.existsSync(dst) && fs.existsSync(src)) {
      fs.mkdirSync(path.dirname(dst), { recursive: true })
      fs.copyFileSync(src, dst)
    }
  } catch (e) { console.warn('[DATA MIGRATION]', e?.message || e) }
}
function legacyDataCandidates() {
  const out = [LEGACY_DATA_DIR]
  const parent = path.resolve(__dirname, '..', '..')
  try {
    for (const name of fs.readdirSync(parent)) {
      const dir = path.join(parent, name)
      if (path.resolve(dir) === path.resolve(DATA_DIR)) continue
      try {
        if (fs.statSync(dir).isDirectory()) {
          const d = path.join(dir, 'data')
          if (fs.existsSync(d)) out.push(d)
        }
      } catch {}
    }
  } catch {}
  return [...new Set(out.map(x => path.resolve(x)))]
}
function newestLegacyFile(fileName) {
  let best = null, bestMtime = -1
  for (const dir of legacyDataCandidates()) {
    const f = path.join(dir, fileName)
    try {
      const st = fs.statSync(f)
      if (st.isFile() && st.mtimeMs > bestMtime) { best = f; bestMtime = st.mtimeMs }
    } catch {}
  }
  return best
}
function migrateLegacyDataOnce() {
  const stateSrc = newestLegacyFile('commerce-notifications.json')
  const authSrc = newestLegacyFile('member-auth.json')
  const vapidSrc = newestLegacyFile('vapid.json')
  if (stateSrc) copyIfMissing(stateSrc, STATE_FILE)
  if (authSrc) copyIfMissing(authSrc, path.join(DATA_DIR, 'member-auth.json'))
  if (vapidSrc) copyIfMissing(vapidSrc, VAPID_FILE)
  for (const dir of legacyDataCandidates()) {
    const oldAvatars = path.join(dir, 'avatars')
    try {
      if (!fs.existsSync(oldAvatars)) continue
      for (const name of fs.readdirSync(oldAvatars)) {
        if (/^[a-f0-9]{32}\.(?:jpg|png|webp)$/i.test(name)) {
          copyIfMissing(path.join(oldAvatars, name), path.join(AVATAR_DIR, name))
        }
      }
    } catch (e) { console.warn('[AVATAR MIGRATION]', e?.message || e) }
  }
}
migrateLegacyDataOnce()

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) } catch { return { subscriptions: [], notifications: [], orders: [], wallets: {}, memberProfiles: {} } }
}
function writeState(state) {
  const tmp = `${STATE_FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2))
  fs.renameSync(tmp, STATE_FILE)
}
function mutateState(fn) { const st = readState(); const out = fn(st) || st; writeState(out); return out }
function getVapid() {
  try { return JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8')) } catch {}
  const keys = webpush.generateVAPIDKeys(); fs.writeFileSync(VAPID_FILE, JSON.stringify(keys, null, 2)); return keys
}
const vapid = getVapid()
if (vapid.publicKey && vapid.privateKey) webpush.setVapidDetails('mailto:suporte@rayssamd.shop', vapid.publicKey, vapid.privateKey)

function cleanDeviceId(v) { v=String(v||'').trim(); return /^[A-Za-z0-9_-]{16,80}$/.test(v) ? v : '' }
function publicNotification(n,read=false) { return { id:n.id, title:n.title, body:n.body, createdAt:n.createdAt, type:n.type||'geral', url:n.url||'/membro.html#notificacoes', read:!!read } }
function notificationReaderKey(req,deviceId=''){ const ses=getMemberSession(req); if(ses?.user?.id)return `user:${ses.user.id}`; return deviceId?`device:${deviceId}`:'' }
async function sendPushTo(sub, payload) {
  try { await webpush.sendNotification(sub.subscription, JSON.stringify(payload), { TTL: 60 * 60 * 24 }); return true }
  catch (e) { if (e?.statusCode === 404 || e?.statusCode === 410) return false; console.warn('[PUSH]', e?.message || e); return true }
}
async function createNotification({ title, body, deviceId=null, type='geral', url='/membro.html#notificacoes' }) {
  title=String(title||'Rayssa MD').trim().slice(0,80); body=String(body||'').trim().slice(0,240)
  if (!body) throw new Error('Mensagem vazia.')
  const id=crypto.randomUUID(), createdAt=Date.now()
  const st=mutateState(x=>{x.subscriptions ||= []; x.notifications ||= []; x.notifications.unshift({id,title,body,deviceId:deviceId||null,type,url,createdAt}); x.notifications=x.notifications.slice(0,500); return x})
  const targets=st.subscriptions.filter(x=>(!deviceId || x.deviceId===deviceId) && subscriptionAllows(st,x,type))
  for (const sub of targets) {
    const keep=await sendPushTo(sub,{title,body,url,tag:`rayssa-${id}`})
    if (!keep) mutateState(x=>{x.subscriptions=(x.subscriptions||[]).filter(y=>y.endpoint!==sub.endpoint);return x})
  }
  return { id, targets: targets.length }
}

function createOwnerAlert({title,body,type='geral',url='/painel.html#notifications',email=''}) {
  const id=crypto.randomUUID(), createdAt=Date.now()
  title=String(title||'Rayssa MD').trim().slice(0,90); body=String(body||'').trim().slice(0,300)
  mutateState(st=>{st.ownerAlerts ||= [];st.ownerAlerts.unshift({id,title,body,type,url,email:normEmail(email),createdAt,readAt:0});st.ownerAlerts=st.ownerAlerts.slice(0,600);return st})
  return id
}

if (!BOT_API_KEY) {
  console.error('❌ BOT_API_KEY não configurada.')
  process.exit(1)
}

const app = express()
app.set('trust proxy', 1)

// Diagnóstico temporário de autenticação: nunca registra corpo, senha, cookie ou token.
app.use((req, res, next) => {
  if (!req.path.startsWith('/api/auth/')) return next()
  const startedAt = Date.now()
  const safeOrigin = String(req.headers.origin || 'sem-origin').slice(0, 120)
  console.log(`[AUTH TRACE] IN ${req.method} ${req.path} | origin=${safeOrigin} | content-type=${String(req.headers['content-type'] || '').slice(0, 80)}`)
  res.on('finish', () => {
    console.log(`[AUTH TRACE] OUT ${req.method} ${req.path} | status=${res.statusCode} | ms=${Date.now() - startedAt} | content-type=${String(res.getHeader('content-type') || 'none')}`)
  })
  next()
})
app.use(cors({
  origin: 'https://rayssamd.shop',
  credentials: true,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}))
const server = http.createServer(app)
const wss = new WebSocketServer({ noServer: true })

app.disable('x-powered-by')
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://accounts.google.com'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'", 'wss:', 'ws:', 'https://accounts.google.com'],
      frameSrc: ["'self'", 'https://accounts.google.com'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  },
  crossOriginEmbedderPolicy: false
}))
app.use(express.json({ limit: '32kb' }))

// O painel do dono nem é servido para visitantes ou contas comuns.
app.get(['/painel', '/painel.html'], (req, res) => {
  const session = getMemberSession(req)
  if (!session || !isOwnerEmail(session.user?.email)) return res.redirect('/inicio.html')
  res.setHeader('Cache-Control', 'no-store')
  return res.sendFile(path.join(__dirname, '..', 'public', 'painel.html'))
})

app.use((req,res,next)=>{
  if (/\.(?:html|js|css)$/i.test(req.path)) res.setHeader('Cache-Control','no-store, no-cache, must-revalidate, proxy-revalidate')
  next()
})
app.get('/sw.js', (_req,res)=>{res.set({'Cache-Control':'no-store, no-cache, must-revalidate','Service-Worker-Allowed':'/'});res.sendFile(path.join(__dirname,'..','public','sw.js'))})
app.get('/manifest.webmanifest', (_req,res)=>{res.set({'Cache-Control':'no-store','Content-Type':'application/manifest+json'});res.sendFile(path.join(__dirname,'..','public','manifest.webmanifest'))})
app.get('/membro.html', (req,res)=>{
  const file=path.join(__dirname,'..','public','membro.html')
  let html=fs.readFileSync(file,'utf8')
  const marker='    <section class="memberSection memberRoutePage" data-member-page="carteira">'
  const card=`<article class="waVerifyCard" id="waVerifyCard">
    <div class="waVerifyIcon">WA</div><div class="waVerifyText"><small>WHATSAPP</small><b id="waVerifyTitle">Verificação rápida</b><span id="waVerifyText">Confirme seu número enviando uma única mensagem para a Rayssa.</span></div>
    <button type="button" id="waVerifyBtn">Verificar WhatsApp</button><em id="waVerifyStatus"></em>
  </article>\n`
  if(html.includes(marker)) html=html.replace(marker,card+marker)
  html=html.replace('</head>',`<style>
.waVerifyCard{margin:22px 0 4px;padding:20px;border:1px solid rgba(255,255,255,.08);border-radius:22px;background:linear-gradient(145deg,rgba(255,255,255,.025),rgba(255,62,148,.035));display:grid;grid-template-columns:52px 1fr auto;gap:14px;align-items:center;box-shadow:0 18px 55px rgba(0,0,0,.16)}
.waVerifyIcon{width:52px;height:52px;border-radius:16px;display:grid;place-items:center;background:#14251b;color:#46dd89;font-weight:950;font-size:12px;border:1px solid rgba(70,221,137,.2)}
.waVerifyText small{display:block;font-size:8px;letter-spacing:.16em;color:#ff69a8}.waVerifyText b{display:block;font-size:17px;margin:4px 0}.waVerifyText span{display:block;color:#8f95a1;font-size:12px;line-height:1.45}.waVerifyCard button{border:0;border-radius:14px;padding:13px 16px;background:#ff4b98;color:white;font-weight:850;cursor:pointer}.waVerifyCard button:disabled{opacity:.55}.waVerifyCard em{grid-column:2/4;font-style:normal;color:#9ba1ac;font-size:11px;min-height:15px}.waVerifyCard.verified{border-color:rgba(70,221,137,.22);background:linear-gradient(145deg,rgba(70,221,137,.04),rgba(255,255,255,.02))}.waVerifyCard.verified .waVerifyIcon{background:#163021}.waVerifyCard.verified button{background:#163021;color:#46dd89}
@media(max-width:640px){.waVerifyCard{grid-template-columns:48px 1fr;padding:17px}.waVerifyIcon{width:48px;height:48px}.waVerifyCard button{grid-column:1/3;width:100%}.waVerifyCard em{grid-column:1/3}}
</style></head>`)
  html=html.replace('</body>',`<script src="/member-verify.js?v=1"></script></body>`)
  res.setHeader('Cache-Control','no-store, no-cache, must-revalidate');res.type('html').send(html)
})

app.get('/member-verify.js', (_req,res)=>{res.setHeader('Cache-Control','no-store');res.sendFile(path.join(__dirname,'..','public','member-verify.js'))})
app.get(['/', '/index.html'], (req,res)=>{
  const session=getMemberSession(req)
  if(session) return res.redirect(302,'/inicio.html')
  res.setHeader('Cache-Control','no-store')
  return res.sendFile(path.join(__dirname,'..','public','index.html'))
})
app.use(express.static(path.join(__dirname, '..', 'public'), { etag: false, maxAge: 0 }))

const siteLimiter = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: 'draft-7', legacyHeaders: false })
const sendLimiter = rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false })
const loginLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, skipSuccessfulRequests: true })

function parseCookies(raw = '') {
  const out = {}
  raw.split(';').forEach(part => {
    const i = part.indexOf('=')
    if (i < 0) return
    out[decodeURIComponent(part.slice(0, i).trim())] = decodeURIComponent(part.slice(i + 1).trim())
  })
  return out
}

function getSessionFromCookie(rawCookie = '') {
  const token = parseCookies(rawCookie)['__Host-rayssa_owner_session']
  if (!token) return null
  const session = sessions.get(token)
  if (!session || session.expiresAt < Date.now()) {
    if (token) sessions.delete(token)
    return null
  }
  return { token, ...session }
}

function sameOrigin(req, res, next) {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '')
  if (secFetchSite === 'cross-site') return res.status(403).json({ ok: false, error: 'cross_site_blocked' })
  const origin = req.headers.origin
  if (origin) {
    try {
      const requestOrigin = new URL(origin).origin
      const expected = `${req.protocol}://${req.get('host')}`
      const allowedOrigins = new Set(['https://rayssamd.shop'])
      if (requestOrigin !== expected && !allowedOrigins.has(requestOrigin)) return res.status(403).json({ ok: false, error: 'origin_not_allowed' })
    } catch { return res.status(403).json({ ok: false, error: 'invalid_origin' }) }
  }
  next()
}

function noStore(_req, res, next) { res.setHeader('Cache-Control', 'no-store'); next() }


const MEMBER_AUTH_FILE = path.join(DATA_DIR, 'member-auth.json')
const MEMBER_SESSION_DAYS = 30
function readMemberAuth(){
  try { const v=JSON.parse(fs.readFileSync(MEMBER_AUTH_FILE,'utf8')); return {users:Array.isArray(v.users)?v.users:[],sessions:Array.isArray(v.sessions)?v.sessions:[]} }
  catch { return {users:[],sessions:[]} }
}
function writeMemberAuth(st){ const tmp=`${MEMBER_AUTH_FILE}.tmp`; fs.writeFileSync(tmp,JSON.stringify(st,null,2)); fs.renameSync(tmp,MEMBER_AUTH_FILE) }
function normEmail(v){ return String(v||'').trim().toLowerCase().slice(0,180) }
function isOwnerEmail(v){ return normEmail(v) === normEmail(OWNER_USERNAME) }
function validEmail(v){ return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) }
function hashPassword(password,salt=crypto.randomBytes(16).toString('hex')){ return {salt,hash:crypto.pbkdf2Sync(String(password),salt,180000,64,'sha512').toString('hex')} }
function verifyPassword(password,user){ if(!user?.passwordHash||!user?.passwordSalt)return false; const got=hashPassword(password,user.passwordSalt).hash; return safeEqual(got,user.passwordHash) }
function memberCookie(res,token,maxAgeSec=MEMBER_SESSION_DAYS*86400){ res.setHeader('Set-Cookie',`__Host-rayssa_member_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`) }
function clearMemberCookie(res){res.setHeader('Set-Cookie','__Host-rayssa_member_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0')}
function createMemberSession(userId,res){
  const token=crypto.randomBytes(32).toString('base64url'),expiresAt=Date.now()+MEMBER_SESSION_DAYS*86400000
  const st=readMemberAuth(); st.sessions=(st.sessions||[]).filter(s=>s.expiresAt>Date.now()&&s.userId!==userId).slice(-5000); st.sessions.push({token,userId,expiresAt,createdAt:Date.now()}); writeMemberAuth(st); memberCookie(res,token); return token
}
function getMemberSession(req){
  const token=parseCookies(req.headers.cookie||'')['__Host-rayssa_member_session']; if(!token)return null
  const st=readMemberAuth(), ses=(st.sessions||[]).find(s=>s.token===token&&s.expiresAt>Date.now()); if(!ses)return null
  const user=(st.users||[]).find(u=>u.id===ses.userId); return user?{token,user}:null
}
function publicUser(u){return {id:u.id,name:u.name||'',email:u.email,provider:u.provider||'password',emailVerified:!!u.emailVerified,isOwner:isOwnerEmail(u.email),role:isOwnerEmail(u.email)?'owner':'member',createdAt:u.createdAt}}
function requireMember(req,res,next){const s=getMemberSession(req);if(!s)return res.status(401).json({ok:false,error:'unauthorized'});req.memberSession=s;next()}

app.get('/api/auth/me', noStore, (req,res)=>{const s=getMemberSession(req);if(!s)return res.status(401).json({ok:false,error:'unauthorized'});res.json({ok:true,user:publicUser(s.user)})})
app.post('/api/auth/register', sameOrigin, loginLimiter, (req,res)=>{
  const email=normEmail(req.body?.email),password=String(req.body?.password||''),name=String(req.body?.name||'').trim().slice(0,60)
  if(!validEmail(email))return res.status(400).json({ok:false,error:'invalid_email'}); if(password.length<8)return res.status(400).json({ok:false,error:'weak_password'})
  const st=readMemberAuth(); if(st.users.some(u=>u.email===email))return res.status(409).json({ok:false,error:'email_exists'})
  const p=hashPassword(password),user={id:crypto.randomUUID(),name,email,passwordSalt:p.salt,passwordHash:p.hash,provider:'password',emailVerified:false,createdAt:Date.now()}; st.users.push(user); writeMemberAuth(st); createMemberSession(user.id,res); res.status(201).json({ok:true,user:publicUser(user)})
})
app.post('/api/auth/login', sameOrigin, loginLimiter, (req,res)=>{
  try {
    console.log('[AUTH TRACE] LOGIN handler reached')
    const email=normEmail(req.body?.email),password=String(req.body?.password||'')
    const st=readMemberAuth()
    console.log(`[AUTH TRACE] LOGIN data loaded | users=${st.users.length}`)
    let user=st.users.find(u=>u.email===email)
    const ownerPasswordLogin=isOwnerEmail(email)&&!!OWNER_PASSWORD&&safeEqual(password,OWNER_PASSWORD)
    if(!user&&!ownerPasswordLogin) {
      console.log('[AUTH TRACE] LOGIN rejected | invalid_credentials')
      return res.status(401).json({ok:false,error:'invalid_credentials'})
    }
    if(ownerPasswordLogin&&!user) {
      user={id:crypto.randomUUID(),name:'Luis',email,provider:'password',emailVerified:true,createdAt:Date.now()}
      st.users.push(user)
      writeMemberAuth(st)
    }
    if(!ownerPasswordLogin&&!verifyPassword(password,user)) {
      console.log('[AUTH TRACE] LOGIN rejected | invalid_credentials')
      return res.status(401).json({ok:false,error:'invalid_credentials'})
    }
    createMemberSession(user.id,res)
    console.log('[AUTH TRACE] LOGIN session created')
    return res.json({ok:true,user:publicUser(user)})
  } catch (err) {
    console.error('[AUTH TRACE] LOGIN failed:', String(err?.stack || err?.message || err).slice(0,1600))
    if (!res.headersSent) return res.status(500).json({ok:false,error:'auth_internal_error'})
    return res.end()
  }
})
app.post('/api/auth/logout', sameOrigin, (req,res)=>{const token=parseCookies(req.headers.cookie||'')['__Host-rayssa_member_session'];if(token){const st=readMemberAuth();st.sessions=(st.sessions||[]).filter(s=>s.token!==token);writeMemberAuth(st)}clearMemberCookie(res);res.json({ok:true})})

function publicBaseUrl(req){
  const configured=String(process.env.PUBLIC_ORIGIN||'').trim().replace(/\/$/,'')
  if(configured && /^https:\/\/[^\s/]+(?::\d+)?$/i.test(configured)) return configured
  return `${req.protocol}://${req.get('host')}`
}
app.get('/api/auth/google/status', noStore, (_req,res)=>{
  const {clientId}=googleOAuthConfig()
  res.json({ok:true,configured:!!clientId,clientId})
})

app.post('/api/auth/google/credential', sameOrigin, loginLimiter, async (req,res)=>{
  try {
    const credential=String(req.body?.credential||'').trim()
    const {clientId}=googleOAuthConfig()
    if(!clientId||credential.length<100||credential.length>6000)return res.status(400).json({ok:false,error:'google_invalid'})
    const verifyUrl=`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    const vr=await fetch(verifyUrl,{headers:{accept:'application/json'}})
    const profile=await vr.json()
    const email=normEmail(profile.email)
    const verified=profile.email_verified===true||profile.email_verified==='true'
    const validIssuer=profile.iss==='https://accounts.google.com'||profile.iss==='accounts.google.com'
    const exp=Number(profile.exp||0)
    if(!vr.ok||profile.aud!==clientId||!validIssuer||!verified||!profile.sub||!validEmail(email)||exp*1000<=Date.now())return res.status(401).json({ok:false,error:'google_invalid'})
    const st=readMemberAuth()
    let user=st.users.find(u=>u.googleSub===profile.sub)
    if(!user){
      const same=st.users.find(u=>u.email===email)
      if(same&&!same.emailVerified&&same.provider!=='google')return res.status(409).json({ok:false,error:'account_link_required'})
      user=same||{id:crypto.randomUUID(),email,createdAt:Date.now()}
      user.name=String(profile.name||user.name||email.split('@')[0]).slice(0,60)
      user.googleSub=String(profile.sub)
      user.provider=same?.provider&&same.provider!=='google'?'password+google':'google'
      user.emailVerified=true
      if(!same)st.users.push(user)
      writeMemberAuth(st)
    }
    createMemberSession(user.id,res)
    res.json({ok:true,user:publicUser(user)})
  } catch(e) {
    console.warn('[GOOGLE AUTH]', e?.message||e)
    res.status(502).json({ok:false,error:'google_unavailable'})
  }
})

app.get('/auth/google', (req,res)=>{
  const {clientId,clientSecret}=googleOAuthConfig(); if(!clientId||!clientSecret)return res.redirect('/?auth=google-config')
  const next=String(req.query?.next||'/inicio.html'); const safeNext=next.startsWith('/')&&!next.startsWith('//')?next:'/inicio.html'; const state=crypto.randomBytes(24).toString('base64url')
  res.setHeader('Set-Cookie',`__Host-rayssa_google_state=${state}.${Buffer.from(safeNext).toString('base64url')}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`)
  const redirectUri=`${publicBaseUrl(req)}/auth/google/callback`; const q=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:'openid email profile',state,prompt:'select_account'}); res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`)
})
app.get('/auth/google/callback', async (req,res)=>{
  try{
    const packed=parseCookies(req.headers.cookie||'')['__Host-rayssa_google_state']||'',dot=packed.indexOf('.'),stateCookie=dot>0?packed.slice(0,dot):'',nextPart=dot>0?packed.slice(dot+1):'',state=String(req.query?.state||''),code=String(req.query?.code||''); if(!code||!state||!safeEqual(state,stateCookie))throw new Error('state')
    const {clientId,clientSecret}=googleOAuthConfig(),redirectUri=`${publicBaseUrl(req)}/auth/google/callback`
    const tr=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,grant_type:'authorization_code'})}); const td=await tr.json(); if(!tr.ok||!td.access_token)throw new Error('token')
    const ur=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{authorization:`Bearer ${td.access_token}`}}); const profile=await ur.json(); const email=normEmail(profile.email); if(!ur.ok||!validEmail(email)||profile.email_verified!==true)throw new Error('profile')
    const st=readMemberAuth(); let user=st.users.find(u=>u.googleSub===profile.sub); if(!user){const same=st.users.find(u=>u.email===email); if(same&&!same.emailVerified&&same.provider!=='google')return res.redirect('/?auth=google-failed'); user=same||{id:crypto.randomUUID(),email,createdAt:Date.now()}; user.name=String(profile.name||user.name||'').slice(0,60);user.googleSub=String(profile.sub);user.provider='google';user.emailVerified=true;if(!same)st.users.push(user);writeMemberAuth(st)}
    createMemberSession(user.id,res); let next='/inicio.html';try{next=Buffer.from(nextPart,'base64url').toString('utf8')}catch{} if(!next.startsWith('/')||next.startsWith('//'))next='/inicio.html';res.redirect(next)
  }catch(e){res.redirect('/?auth=google-failed')}
})

function getOwnerMemberSession(req) {
  const session = getMemberSession(req)
  return session && isOwnerEmail(session.user?.email) ? session : null
}
function requireOwner(req, res, next) {
  const session = getOwnerMemberSession(req)
  if (!session) return res.status(403).json({ ok: false, error: 'owner_only' })
  req.ownerSession = session
  next()
}


function invokePublicControl(action, args = {}, timeoutMs = 10000, source = 'public-site') {
  return new Promise((resolve, reject) => {
    const evt = bridge.event('control.invoke', { action, args }, source)
    const delivered = bridge.toBots(evt)
    if (!delivered) return reject(new Error('Rayssa está offline.'))
    const timer = setTimeout(() => { pendingPublic.delete(evt.id); reject(new Error('Tempo de resposta esgotado.')) }, timeoutMs)
    pendingPublic.set(evt.id, { resolve, reject, timer, action })
  })
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a))
  const bb = Buffer.from(String(b))
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb)
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'rayssa-bridge', version: '1.7.0', time: new Date().toISOString() }))
app.get('/api/status', (_req, res) => {
  const s = bridge.status()
  res.json({ ok: true, api: s.api, botConnected: s.botConnected })
})

let storePlansCache = { plans: [], at: 0 }
const STORE_PLANS_CACHE_MS = 15_000
app.get('/api/store/plans', siteLimiter, async (req, res) => {
  const force = String(req.query?.refresh || '') === '1'
  if (!force && storePlansCache.plans.length && Date.now() - storePlansCache.at < STORE_PLANS_CACHE_MS) {
    return res.json({ ok: true, plans: storePlansCache.plans, cached: true })
  }
  try {
    const data = await invokePublicControl('rent.plans.list', {}, 10000)
    const plans = Array.isArray(data?.plans) ? data.plans.slice(0, 24).map(p => ({
      id: Number(p.id), days: Number(p.days), label: String(p.label || '').slice(0, 40), price: Number(p.price)
    })).filter(p => Number.isInteger(p.id) && p.id > 0 && Number.isFinite(p.days) && p.days > 0 && Number.isFinite(p.price) && p.price >= 0) : []
    storePlansCache = { plans, at: Date.now() }
    return res.json({ ok: true, plans, cached: false })
  } catch (e) {
    if (storePlansCache.plans.length) return res.json({ ok: true, plans: storePlansCache.plans, cached: true, stale: true })
    return res.status(503).json({ ok: false, error: 'store_unavailable', detail: String(e.message || e).slice(0, 160) })
  }
})


let vipPlansCache={userPlans:[],groupPlans:[],at:0}
app.get('/api/store/vip-plans', siteLimiter, async (req,res)=>{
  const force=String(req.query?.refresh||'')==='1'
  if(!force&&Date.now()-vipPlansCache.at<15000&&(vipPlansCache.userPlans.length||vipPlansCache.groupPlans.length))return res.json({ok:true,...vipPlansCache,cached:true})
  try{const d=await invokePublicControl('vip.plans.list',{},10000);vipPlansCache={userPlans:Array.isArray(d?.userPlans)?d.userPlans:[],groupPlans:Array.isArray(d?.groupPlans)?d.groupPlans:[],at:Date.now()};res.json({ok:true,...vipPlansCache,cached:false})}
  catch(e){res.status(503).json({ok:false,error:'vip_unavailable',detail:String(e.message||e).slice(0,180)})}
})

// Loja / Mercado Pago
const checkoutLimiter = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false })
app.post('/api/store/checkout', sameOrigin, requireMember, checkoutLimiter, async (req, res) => {
  const planId=Number(req.body?.planId), email=normEmail(req.memberSession.user.email)
  const phone=memberPhoneForWallet(email), deviceId=cleanDeviceId(req.body?.deviceId)
  if(!phone) return res.status(428).json({ok:false,error:'whatsapp_verification_required',detail:'Verifique seu WhatsApp antes de comprar um plano.'})
  if (!Number.isInteger(planId) || planId < 1) return res.status(400).json({ok:false,error:'invalid_plan'})
  const checkoutRef=crypto.randomBytes(18).toString('base64url')
  try {
    const data=await invokePublicControl('payment.site.create',{planId,email,checkoutRef},15000)
    mutateState(st=>{st.orders ||= []; st.orders.unshift({checkoutRef,paymentId:String(data.paymentId||''),planId,email,deviceId,status:'pendente',createdAt:Date.now(),plan:data.plano||null}); st.orders=st.orders.slice(0,1000); return st})
    res.json({ok:true,checkoutRef,paymentId:data.paymentId,copiaECola:data.copiaECola,qrBase64:data.qrBase64,expiresAt:data.expiraEm,plan:data.plano})
  } catch(e){res.status(503).json({ok:false,error:'checkout_failed',detail:String(e.message||e).slice(0,180)})}
})
app.get('/api/store/checkout/:paymentId', checkoutLimiter, async (req,res)=>{
  const paymentId=String(req.params.paymentId||'').trim().slice(0,80)
  try {
    const data=await invokePublicControl('payment.site.status',{paymentId},12000)
    mutateState(st=>{const o=(st.orders||[]).find(x=>x.paymentId===paymentId);if(o){o.status=data.status||o.status;if(data.status==='pago'&&!o.paidAt)o.paidAt=Date.now()}return st})
    res.json({ok:true,status:data.status})
  } catch(e){res.status(404).json({ok:false,error:'payment_not_found',detail:String(e.message||e).slice(0,160)})}
})

function normalizeWhatsappInviteLink(value){
  const raw=String(value||'').trim();
  const m=raw.match(/(?:https?:\/\/)?chat\.whatsapp\.com\/([A-Za-z0-9_-]{10,})/i);
  if(!m?.[1]) return null;
  return { code:m[1], url:`https://chat.whatsapp.com/${m[1]}` };
}
app.post('/api/store/activate', sameOrigin, requireMember, checkoutLimiter, async (req,res)=>{
  const paymentId=String(req.body?.paymentId||'').trim().slice(0,80), inviteInput=String(req.body?.inviteLink||'').trim().slice(0,300), invite=normalizeWhatsappInviteLink(inviteInput), email=normEmail(req.memberSession.user.email), phone=memberPhoneForWallet(email), deviceId=cleanDeviceId(req.body?.deviceId)
  if(!phone) return res.status(428).json({ok:false,error:'whatsapp_verification_required',detail:'Verifique seu WhatsApp antes de ativar a Rayssa.'})
  if(!paymentId||!invite) return res.status(400).json({ok:false,error:'missing_data',detail:'Cole um link de convite válido do grupo.'})
  const st=readState(), order=(st.orders||[]).find(x=>x.paymentId===paymentId&&normEmail(x.email)===email)
  if(!order) return res.status(404).json({ok:false,error:'order_not_found'})
  try {
    const data=await invokePublicControl('payment.site.activate',{paymentId,inviteLink:invite.url,phone},30000)
    mutateState(x=>{const o=(x.orders||[]).find(y=>y.paymentId===paymentId);if(o){o.status='ativo';o.phone=phone;o.deviceId=deviceId||o.deviceId;o.groupName=data.groupName;o.expiresAt=Number(data.expiresAt||0);o.activatedAt=Date.now();o.renewed=!!data.renewed} const sub=(x.subscriptions||[]).find(y=>y.deviceId===(deviceId||o?.deviceId));if(sub){sub.phone=phone;sub.label=phone} return x})
    if(deviceId) await createNotification({title:'Rayssa ativada',body:`${data.groupName||'Seu grupo'} está com a Rayssa ativa por ${Number(data.days||0)} dias.`,deviceId,type:'aluguel'})
    createOwnerAlert({title:'Novo aluguel',body:`${req.memberSession.user.name||email} ativou ${Number(data.days||0)} dias em ${data.groupName||'um grupo'}.`,type:'aluguel',email})
    res.json({ok:true,...data})
  } catch(e){res.status(400).json({ok:false,error:'activation_failed',detail:String(e.message||e).slice(0,200)})}
})

// Web Push + central de notificações
app.get('/api/push/public-key', (_req,res)=>{ res.set('Cache-Control','no-store'); if(!vapid.publicKey)return res.status(503).json({ok:false,available:false,error:'vapid_unavailable'}); res.json({ok:true,available:true,publicKey:vapid.publicKey}) })
app.post('/api/push/test', sameOrigin, siteLimiter, async (req,res)=>{ const deviceId=cleanDeviceId(req.body?.deviceId); if(!deviceId)return res.status(400).json({ok:false,error:'device_required'}); try{const out=await createNotification({title:'Rayssa conectada',body:'As notificações deste dispositivo estão funcionando.',deviceId,type:'individual',url:'/membro.html#notificacoes'}); if(!out.targets)return res.status(409).json({ok:false,error:'subscription_missing',detail:'Este dispositivo não possui uma assinatura push ativa.'});res.json({ok:true,...out})}catch(e){res.status(500).json({ok:false,error:'push_test_failed',detail:String(e.message||e).slice(0,160)})} })
app.post('/api/push/subscribe', sameOrigin, siteLimiter, (req,res)=>{
  const deviceId=cleanDeviceId(req.body?.deviceId), subscription=req.body?.subscription, ses=getMemberSession(req), email=normEmail(ses?.user?.email||'')
  if(!deviceId||!subscription?.endpoint||!subscription?.keys?.p256dh||!subscription?.keys?.auth) return res.status(400).json({ok:false,error:'invalid_subscription'})
  mutateState(st=>{st.subscriptions ||= []; st.subscriptions=st.subscriptions.filter(x=>x.endpoint!==subscription.endpoint&&x.deviceId!==deviceId);st.subscriptions.push({deviceId,endpoint:String(subscription.endpoint),subscription,email:email||'',label:String(req.body?.label||'Dispositivo').slice(0,80),phone:String(req.body?.phone||'').replace(/\D/g,'').slice(0,15),createdAt:Date.now(),updatedAt:Date.now()});return st})
  res.json({ok:true})
})
app.post('/api/push/unsubscribe', sameOrigin, siteLimiter, (req,res)=>{
  const deviceId=cleanDeviceId(req.body?.deviceId); if(!deviceId)return res.status(400).json({ok:false,error:'device_required'})
  mutateState(st=>{st.subscriptions=(st.subscriptions||[]).filter(x=>x.deviceId!==deviceId);return st});res.json({ok:true})
})
app.get('/api/notifications', siteLimiter, (req,res)=>{
  const deviceId=cleanDeviceId(req.query?.deviceId), st=readState(), key=notificationReaderKey(req,deviceId), reads=new Set((st.notificationReads?.[key]||[]).map(String))
  const items=(st.notifications||[]).filter(n=>!n.deviceId||(deviceId&&n.deviceId===deviceId)).slice(0,80).map(n=>publicNotification(n,reads.has(String(n.id))))
  res.json({ok:true,items,unread:items.filter(x=>!x.read).length})
})
app.post('/api/notifications/read', sameOrigin, siteLimiter, (req,res)=>{
  const deviceId=cleanDeviceId(req.body?.deviceId), key=notificationReaderKey(req,deviceId); if(!key)return res.status(400).json({ok:false,error:'reader_required'})
  const st=readState(), visible=(st.notifications||[]).filter(n=>!n.deviceId||(deviceId&&n.deviceId===deviceId)), requested=new Set(Array.isArray(req.body?.ids)?req.body.ids.map(String).slice(0,100):[])
  const ids=req.body?.all===true?visible.map(n=>String(n.id)):visible.filter(n=>requested.has(String(n.id))).map(n=>String(n.id))
  mutateState(x=>{x.notificationReads ||= {}; const current=new Set((x.notificationReads[key]||[]).map(String));ids.forEach(id=>current.add(id));x.notificationReads[key]=[...current].slice(-600);return x});res.json({ok:true,marked:ids.length})
})



function walletKey(email){ return normEmail(email) }
function ensureWallet(st,email){
  st.wallets ||= {}
  const key=walletKey(email)
  if(!st.wallets[key]) st.wallets[key]={balanceCents:0,ledger:[],updatedAt:Date.now()}
  st.wallets[key].ledger ||= []
  st.wallets[key].balanceCents=Number(st.wallets[key].balanceCents||0)
  return st.wallets[key]
}
function publicWallet(wallet){
  return {balance:Number(wallet.balanceCents||0)/100,updatedAt:Number(wallet.updatedAt||0),ledger:(wallet.ledger||[]).slice(0,120).map(x=>({id:x.id,type:x.type,amount:Number(x.amountCents||0)/100,reason:x.reason||'',createdAt:x.createdAt,by:x.by||''}))}
}
function memberProfile(st,email){
  st.memberProfiles ||= {}
  const key=normEmail(email)
  const p=st.memberProfiles[key] ||= {displayName:'',whatsapp:'',updatedAt:0}
  p.settings ||= {pushEnabled:true,rentAlerts:true,paymentAlerts:true,generalAlerts:true,reduceMotion:false}
  return p
}
function publicMemberProfile(st,email,user=null){
  const p=memberProfile(st,email)
  return {displayName:p.displayName||user?.name||'',whatsapp:p.whatsapp||'',whatsappVerified:Boolean(p.whatsapp&&p.whatsappVerifiedAt),whatsappVerifiedAt:Number(p.whatsappVerifiedAt||0),email:normEmail(email),avatarUrl:p.avatarFile?'/api/member/avatar':'',settings:{pushEnabled:p.settings?.pushEnabled!==false,rentAlerts:p.settings?.rentAlerts!==false,paymentAlerts:p.settings?.paymentAlerts!==false,generalAlerts:p.settings?.generalAlerts!==false,reduceMotion:p.settings?.reduceMotion===true}}
}

let runtimeVerifyPhone = String(process.env.RAYSSA_VERIFY_PHONE || '').replace(/\D/g,'').slice(0,15)
const VERIFY_TTL = 10 * 60 * 1000
function verifyTokenHash(token){ return crypto.createHash('sha256').update(String(token||'').trim().toUpperCase()).digest('hex') }
function activeVerification(st,email){
  st.whatsappVerifications ||= []
  const now=Date.now(), key=normEmail(email)
  return st.whatsappVerifications.find(v=>normEmail(v.email)===key&&!v.usedAt&&Number(v.expiresAt||0)>now)||null
}
function cleanupVerifications(st){
  const cutoff=Date.now()-24*60*60*1000
  st.whatsappVerifications=(st.whatsappVerifications||[]).filter(v=>Number(v.expiresAt||0)>cutoff||Number(v.usedAt||0)>cutoff).slice(-1000)
}
function subscriptionAllows(st,sub,type){
  if(!sub?.email) return true
  const p=memberProfile(st,sub.email), cfg=p.settings||{}
  if(cfg.pushEnabled===false) return false
  if(['aluguel','vencimento'].includes(type) && cfg.rentAlerts===false) return false
  if(type==='pagamento' && cfg.paymentAlerts===false) return false
  if(type==='geral' && cfg.generalAlerts===false) return false
  return true
}


const walletTopupLimiter = rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false })
function topupList(st){ st.walletTopups ||= []; return st.walletTopups }
function moneyCents(v){ const n=Number(String(v??'').replace(',','.')); return Number.isFinite(n)?Math.round(n*100):NaN }
function memberPhoneForWallet(email){
  const st=readState(), p=memberProfile(st,email), phone=String(p?.whatsapp||'').replace(/\D/g,'').slice(0,15)
  return phone.length>=10 && Number(p?.whatsappVerifiedAt||0)>0 ? phone : ''
}
function ledgerTimestamp(value){
  const n=Number(value);
  if(!Number.isFinite(n)||n<=0)return null;
  const ms=n<100_000_000_000?n*1000:n;
  return ms>=Date.UTC(2000,0,1)&&Number.isFinite(new Date(ms).getTime())?ms:null;
}
function walletFromBot(data){
  const rows=Array.isArray(data?.transactions)?data.transactions:[]
  return {
    balance:Number(data?.balance||0), updatedAt:Date.now(),
    ledger:rows.map(x=>{
      const amount=Number(x?.amount||0), raw=String(x?.type||'').toLowerCase()
      const debit=amount<0 || /deb|saida|saída|retirada|compra/.test(raw)
      return {id:String(x?.id??''),type:debit?'debito':'credito',amount:Math.abs(amount),reason:String(x?.description||'Movimentação'),createdAt:ledgerTimestamp(x?.createdAt),by:''}
    }).slice(0,120)
  }
}
async function settleWalletTopup(email,paymentId){
  email=normEmail(email); paymentId=String(paymentId||'').trim().slice(0,90)
  const before=readState(), row=(before.walletTopups||[]).find(x=>x.paymentId===paymentId&&normEmail(x.email)===email)
  if(!row) throw new Error('Recarga não encontrada.')
  const data=await invokePublicControl('member.wallet.topup.status',{paymentId},12000)
  const status=String(data?.status||'pendente').toLowerCase()
  const paid=status==='pago'||status==='approved'
  mutateState(st=>{const t=(st.walletTopups||[]).find(x=>x.paymentId===paymentId&&normEmail(x.email)===email);if(t){t.status=paid?'pago':status;if(paid&&!t.creditedAt){t.paidAt=Date.now();t.creditedAt=Date.now()}}return st})
  let wallet={balance:Number(data?.balance||0),updatedAt:Date.now(),ledger:[]}
  if(paid){
    const phone=String(row.phone||memberPhoneForWallet(email)).replace(/\D/g,'')
    if(phone.length>=10){try{wallet=walletFromBot(await invokePublicControl('member.wallet.get',{phone,limit:30},10000))}catch{}}
    if(row.deviceId && !row.notifiedAt){
      try{await createNotification({title:'Saldo adicionado',body:`${(Number(row.amountCents||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} entrou na sua carteira.`,deviceId:row.deviceId,type:'pagamento',url:'/membro.html#carteira'})}catch{}
      mutateState(st=>{const t=(st.walletTopups||[]).find(x=>x.paymentId===paymentId&&normEmail(x.email)===email);if(t)t.notifiedAt=Date.now();return st})
    }
  }
  return {status:paid?'pago':status,credited:paid,wallet}
}
async function settlePendingWalletTopups(email){
  const st=readState(), pending=(st.walletTopups||[]).filter(x=>normEmail(x.email)===normEmail(email)&&!x.creditedAt&&['pendente','pending','in_process'].includes(String(x.status||'pendente').toLowerCase())).slice(0,4)
  for(const x of pending){ try{ await settleWalletTopup(email,x.paymentId) }catch{} }
}
app.post('/api/member/wallet/topup', sameOrigin, requireMember, walletTopupLimiter, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email), amountCents=moneyCents(req.body?.amount), deviceId=cleanDeviceId(req.body?.deviceId), phone=memberPhoneForWallet(email)
  if(!phone) return res.status(400).json({ok:false,error:'whatsapp_required',detail:'Cadastre seu WhatsApp em Conta antes de adicionar saldo.'})
  if(!Number.isInteger(amountCents)||amountCents<500||amountCents>200000) return res.status(400).json({ok:false,error:'invalid_amount',detail:'Use um valor entre R$ 5,00 e R$ 2.000,00.'})
  const checkoutRef=crypto.randomBytes(18).toString('base64url')
  try{
    const data=await invokePublicControl('member.wallet.topup.create',{phone,amount:amountCents/100,checkoutRef},15000)
    const paymentId=String(data?.paymentId||'').trim(); if(!paymentId)throw new Error('Pagamento sem identificação.')
    mutateState(st=>{topupList(st).unshift({checkoutRef,paymentId,email,phone,deviceId,amountCents,status:'pendente',createdAt:Date.now()});st.walletTopups=st.walletTopups.slice(0,1000);return st})
    res.json({ok:true,paymentId,copiaECola:data.copiaECola||'',qrBase64:data.qrBase64||'',expiresAt:data.expiraEm||data.expiresAt||null,amount:amountCents/100})
  }catch(e){res.status(503).json({ok:false,error:'topup_failed',detail:String(e.message||e).slice(0,180)})}
})
app.get('/api/member/wallet/topup/:paymentId', requireMember, walletTopupLimiter, async (req,res)=>{
  try{const r=await settleWalletTopup(req.memberSession.user.email,req.params.paymentId);res.json({ok:true,...r})}
  catch(e){res.status(404).json({ok:false,error:'topup_not_found',detail:String(e.message||e).slice(0,160)})}
})
app.post('/api/store/wallet-purchase', sameOrigin, requireMember, checkoutLimiter, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email), planId=Number(req.body?.planId), inviteInput=String(req.body?.inviteLink||'').trim().slice(0,300), invite=normalizeWhatsappInviteLink(inviteInput), phone=memberPhoneForWallet(email), deviceId=cleanDeviceId(req.body?.deviceId)
  if(!phone) return res.status(428).json({ok:false,error:'whatsapp_verification_required',detail:'Verifique seu WhatsApp antes de comprar um plano.'})
  if(!Number.isInteger(planId)||planId<1) return res.status(400).json({ok:false,error:'invalid_plan',detail:'Plano inválido.'})
  if(!invite) return res.status(400).json({ok:false,error:'invalid_invite',detail:'Cole um link de convite válido do grupo.'})
  let plans=storePlansCache.plans
  if(!plans.length||Date.now()-storePlansCache.at>STORE_PLANS_CACHE_MS){try{const d=await invokePublicControl('rent.plans.list',{},10000);plans=Array.isArray(d?.plans)?d.plans.map(p=>({id:Number(p.id),days:Number(p.days),label:String(p.label||''),price:Number(p.price)})):[];storePlansCache={plans,at:Date.now()}}catch{}}
  const plan=plans.find(p=>p.id===planId); if(!plan)return res.status(404).json({ok:false,error:'plan_not_found'})
  // Uma repetição da mesma solicitação não cria um novo débito.
  const clientRequestId=String(req.body?.requestId||'').trim()
  if(clientRequestId&&!/^[A-Za-z0-9_-]{16,80}$/.test(clientRequestId))return res.status(400).json({ok:false,error:'invalid_request_id'})
  const orderId=clientRequestId?`wallet_${crypto.createHash('sha256').update(email+':'+clientRequestId).digest('hex')}`:`wallet_${crypto.randomUUID()}`
  const previous=(readState().orders||[]).find(x=>x.paymentId===orderId&&normEmail(x.email)===email)
  if(previous){
    if(Number(previous.planId)!==planId)return res.status(409).json({ok:false,error:'purchase_already_processed',detail:'Esta solicitação já corresponde a outra compra. Abra uma nova solicitação.'})
    return res.json({ok:true,orderId,groupName:previous.groupName||'',expiresAt:Number(previous.expiresAt||0),days:Number(previous.plan?.days||0),renewed:!!previous.renewed,alreadyActive:true})
  }
  try{
    const data=await invokePublicControl('member.store.buy_balance',{planId,inviteLink:invite.url,phone,orderId},30000)
    mutateState(st=>{st.orders ||= [];st.orders.unshift({checkoutRef:orderId,paymentId:orderId,planId,email,deviceId,status:'ativo',createdAt:Date.now(),paidAt:Date.now(),activatedAt:Date.now(),paymentMethod:'saldo',phone,groupName:String(data?.groupName||''),expiresAt:Number(data?.expiresAt||0),renewed:!!data?.renewed,plan});st.orders=st.orders.slice(0,1000);return st})
    if(deviceId) { try { await createNotification({title:'Compra concluída',body:`${plan.label||plan.days+' dias'} ativado${data?.groupName?` em ${data.groupName}`:''}.`,deviceId,type:'pagamento',url:'/membro.html#pagamentos'}) } catch(e) { console.warn('[WALLET PURCHASE] falha na notificação',e?.message||e) } }
    try { createOwnerAlert({title:data?.renewed?'Aluguel renovado':'Novo aluguel',body:`${req.memberSession.user.name||email} ${data?.renewed?'renovou':'ativou'} ${plan.label}${data?.groupName?` em ${data.groupName}`:''} usando saldo.`,type:'aluguel',email}) } catch(e) { console.warn('[WALLET PURCHASE] falha no alerta',e?.message||e) }
    return res.json({ok:true,orderId,groupName:data?.groupName||'',expiresAt:Number(data?.expiresAt||0),days:Number(data?.plan?.days||plan.days||0),renewed:!!data?.renewed,wallet:{balance:Number(data?.balance||0),updatedAt:Date.now(),ledger:[]}})
  }catch(e){
    const msg=String(e.message||e), insufficient=/saldo\s+insuficiente|insufficient/i.test(msg)
    return res.status(insufficient?409:400).json({ok:false,error:insufficient?'insufficient_balance':'wallet_purchase_failed',detail:insufficient?'Saldo insuficiente. Adicione saldo à carteira.':msg.slice(0,180)})
  }
})


app.get('/api/member/subscriptions', requireMember, noStore, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email), phone=memberPhoneForWallet(email)
  if(!phone)return res.json({ok:true,rents:[],userVip:{active:false},groupVips:[]})
  try{const [r,v]=await Promise.all([invokePublicControl('member.rent.list',{phone},10000),invokePublicControl('member.vip.status',{phone},10000)]);res.json({ok:true,rents:Array.isArray(r?.rents)?r.rents:[],userVip:v?.userVip||{active:false},groupVips:Array.isArray(v?.groups)?v.groups:[]})}
  catch(e){res.status(503).json({ok:false,error:'subscriptions_unavailable',detail:String(e.message||e).slice(0,180)})}
})
app.post('/api/member/rent/renew', sameOrigin, requireMember, checkoutLimiter, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email),phone=memberPhoneForWallet(email),rentToken=String(req.body?.rentToken||'').trim(),planId=Number(req.body?.planId),deviceId=cleanDeviceId(req.body?.deviceId)
  if(!phone)return res.status(428).json({ok:false,error:'whatsapp_verification_required'})
  try{const d=await invokePublicControl('member.rent.renew_balance',{phone,rentToken,planId},15000);if(deviceId)await createNotification({title:'Aluguel renovado',body:`Foram adicionados ${Number(d.days||0)} dias ao seu grupo.`,deviceId,type:'aluguel',url:'/membro.html#assinaturas'});createOwnerAlert({title:'Aluguel renovado',body:`${req.memberSession.user.name||email} adicionou ${Number(d.days||0)} dias ao aluguel.`,type:'aluguel',email});res.json({ok:true,...d})}
  catch(e){res.status(400).json({ok:false,error:'rent_renew_failed',detail:String(e.message||e).slice(0,180)})}
})
app.post('/api/member/rent/change-group', sameOrigin, requireMember, checkoutLimiter, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email),phone=memberPhoneForWallet(email),rentToken=String(req.body?.rentToken||'').trim(),invite=normalizeWhatsappInviteLink(String(req.body?.inviteLink||'')),deviceId=cleanDeviceId(req.body?.deviceId)
  if(!phone)return res.status(428).json({ok:false,error:'whatsapp_verification_required'});if(!invite)return res.status(400).json({ok:false,error:'invalid_invite',detail:'Cole um link de convite válido.'})
  try{const d=await invokePublicControl('member.rent.change_group',{phone,rentToken,inviteLink:invite.url},30000);if(deviceId)await createNotification({title:'Grupo atualizado',body:`Seu aluguel agora está vinculado a ${d.groupName||'novo grupo'}.`,deviceId,type:'aluguel',url:'/membro.html#assinaturas'});createOwnerAlert({title:'Grupo do aluguel alterado',body:`${req.memberSession.user.name||email} moveu o aluguel para ${d.groupName||'outro grupo'}.`,type:'aluguel',email});res.json({ok:true,...d})}
  catch(e){res.status(400).json({ok:false,error:'rent_move_failed',detail:String(e.message||e).slice(0,200)})}
})
app.post('/api/member/rent/cancel', sameOrigin, requireMember, checkoutLimiter, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email),phone=memberPhoneForWallet(email),rentToken=String(req.body?.rentToken||'').trim(),deviceId=cleanDeviceId(req.body?.deviceId)
  if(!phone)return res.status(428).json({ok:false,error:'whatsapp_verification_required'})
  try{const d=await invokePublicControl('member.rent.cancel',{phone,rentToken},15000);if(deviceId)await createNotification({title:'Aluguel cancelado',body:`${d.groupName||'O grupo'} foi cancelado. Não há reembolso.`,deviceId,type:'aluguel',url:'/membro.html#assinaturas'});createOwnerAlert({title:'Aluguel cancelado',body:`${req.memberSession.user.name||email} cancelou ${d.groupName||'um aluguel'}.`,type:'aluguel',email});res.json({ok:true,...d,noRefund:true})}
  catch(e){res.status(400).json({ok:false,error:'rent_cancel_failed',detail:String(e.message||e).slice(0,180)})}
})
app.post('/api/store/vip/buy', sameOrigin, requireMember, checkoutLimiter, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email),phone=memberPhoneForWallet(email),kind=String(req.body?.kind||'user'),planId=Number(req.body?.planId),rentToken=String(req.body?.rentToken||'').trim(),deviceId=cleanDeviceId(req.body?.deviceId)
  if(!phone)return res.status(428).json({ok:false,error:'whatsapp_verification_required',detail:'Verifique seu WhatsApp antes de comprar VIP.'})
  try{const action=kind==='group'?'member.vip.group.buy_balance':'member.vip.buy_balance',args=kind==='group'?{phone,rentToken,planId}:{phone,planId},d=await invokePublicControl(action,args,15000);if(deviceId)await createNotification({title:'VIP ativado',body:kind==='group'?`VIP do grupo ${d.groupName||''} atualizado.`:`Seu VIP ${d.plan?.label||''} está ativo.`,deviceId,type:'pagamento',url:'/membro.html#assinaturas'});createOwnerAlert({title:kind==='group'?'VIP de grupo':'VIP de usuário',body:`${req.memberSession.user.name||email} assinou ${d.plan?.label||'VIP'}${kind==='group'&&d.groupName?` para ${d.groupName}`:''}.`,type:'vip',email});res.json({ok:true,...d})}
  catch(e){const msg=String(e.message||e),ins=/saldo\s+insuficiente/i.test(msg);res.status(ins?409:400).json({ok:false,error:ins?'insufficient_balance':'vip_purchase_failed',detail:ins?'Saldo insuficiente. Adicione saldo à carteira.':msg.slice(0,180)})}
})

app.get('/api/member/commerce', requireMember, noStore, (req,res)=>{
  const email=normEmail(req.memberSession.user.email), st=readState();
  const orders=(st.orders||[]).filter(o=>normEmail(o.email)===email).slice(0,80).map(o=>({paymentId:o.paymentId,status:o.status||'pendente',createdAt:o.createdAt,paidAt:o.paidAt||null,activatedAt:o.activatedAt||null,expiresAt:o.expiresAt||null,groupName:o.groupName||'',phone:o.phone||'',renewed:!!o.renewed,plan:o.plan?{id:o.plan.id,days:Number(o.plan.days||0),label:String(o.plan.label||''),price:Number(o.plan.price||0)}:null}));
  const activeRent=orders.find(o=>o.status==='ativo'&&(!o.expiresAt||o.expiresAt>Date.now()))||null;
  const lastPayment=orders.find(o=>o.status==='pago'||o.status==='ativo')||null;
  res.json({ok:true,orders,activeRent,lastPayment})
})

app.get('/api/member/wallet', requireMember, noStore, async (req,res)=>{
  const email=normEmail(req.memberSession.user.email), phone=memberPhoneForWallet(email)
  if(!phone) return res.status(400).json({ok:false,error:'whatsapp_required',detail:'Cadastre seu WhatsApp em Conta para usar a carteira.'})
  await settlePendingWalletTopups(email)
  try{
    const data=await invokePublicControl('member.wallet.get',{phone,limit:50},10000), st=readState()
    const pending=(st.walletTopups||[]).filter(x=>normEmail(x.email)===email&&!x.creditedAt).slice(0,10).map(x=>({paymentId:x.paymentId,amount:Number(x.amountCents||0)/100,status:x.status||'pendente',createdAt:x.createdAt}))
    return res.json({ok:true,wallet:walletFromBot(data),pendingTopups:pending})
  }catch(e){return res.status(503).json({ok:false,error:'wallet_unavailable',detail:String(e.message||e).slice(0,160)})}
})
app.get('/api/member/profile', requireMember, noStore, (req,res)=>{
  const email=normEmail(req.memberSession.user.email), st=readState()
  res.json({ok:true,profile:publicMemberProfile(st,email,req.memberSession.user)})
})
app.get('/api/support/profile', noStore, siteLimiter, (_req,res)=>{
  const auth=readMemberAuth(), user=(auth.users||[]).find(u=>normEmail(u.email)===normEmail(OWNER_USERNAME))
  res.json({ok:true,profile:{displayName:user?.name||'Luis',avatarUrl:'/api/support/avatar'}})
})
app.get('/api/support/avatar', noStore, siteLimiter, (_req,res)=>{
  const file=path.join(__dirname,'assets','owner-support.jpg')
  if(!fs.existsSync(file))return res.status(404).end()
  res.type('jpg').setHeader('Cache-Control','public, max-age=86400, immutable');res.sendFile(file)
})
app.post('/api/member/profile', sameOrigin, requireMember, siteLimiter, (req,res)=>{
  const email=normEmail(req.memberSession.user.email), displayName=String(req.body?.displayName||'').trim().slice(0,60)
  const hasWhatsapp=Object.prototype.hasOwnProperty.call(req.body||{},'whatsapp')
  const whatsapp=hasWhatsapp?String(req.body?.whatsapp||'').replace(/\D/g,'').slice(0,15):null
  if(displayName.length<2) return res.status(400).json({ok:false,error:'invalid_name'})
  const current=memberProfile(readState(),email)
  if(hasWhatsapp && whatsapp && whatsapp.length<10) return res.status(400).json({ok:false,error:'invalid_whatsapp'})
  // WhatsApp verificado nunca é trocado por um simples POST de perfil.
  // A substituição acontece somente quando o novo número envia o token para a Rayssa.
  if(hasWhatsapp && whatsapp && whatsapp!==String(current.whatsapp||'').replace(/\D/g,'')) {
    return res.status(409).json({ok:false,error:'whatsapp_verification_required',detail:'Para trocar o WhatsApp, confirme o novo número pela verificação.'})
  }
  mutateState(st=>{const p=memberProfile(st,email);p.displayName=displayName;p.updatedAt=Date.now();return st})
  const auth=readMemberAuth(), u=(auth.users||[]).find(x=>normEmail(x.email)===email); if(u){u.name=displayName;writeMemberAuth(auth)}
  const st=readState();res.json({ok:true,profile:publicMemberProfile(st,email,req.memberSession.user)})
})
const avatarLimiter=rateLimit({windowMs:10*60_000,limit:12,standardHeaders:'draft-7',legacyHeaders:false})
app.get('/api/member/avatar', requireMember, noStore, (req,res)=>{
  const st=readState(),p=memberProfile(st,req.memberSession.user.email),name=String(p.avatarFile||'')
  if(!/^[a-f0-9]{32}\.(?:jpg|png|webp)$/.test(name))return res.status(404).end()
  const file=path.join(AVATAR_DIR,name);if(!fs.existsSync(file))return res.status(404).end()
  res.type(name.endsWith('.png')?'png':name.endsWith('.webp')?'webp':'jpg').setHeader('Cache-Control','private, max-age=300');res.sendFile(file)
})
app.post('/api/member/avatar', sameOrigin, requireMember, avatarLimiter, express.raw({type:['image/jpeg','image/png','image/webp'],limit:'12mb'}), (req,res)=>{
  const buf=req.body;if(!Buffer.isBuffer(buf)||buf.length<64||buf.length>12*1024*1024)return res.status(400).json({ok:false,error:'invalid_avatar'})
  const png=buf.length>8&&buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpg=buf[0]===0xff&&buf[1]===0xd8&&buf[2]===0xff,webp=buf.length>12&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP'
  const ext=png?'png':jpg?'jpg':webp?'webp':'';if(!ext)return res.status(415).json({ok:false,error:'avatar_type'})
  const email=normEmail(req.memberSession.user.email),name=`${crypto.createHash('md5').update(email).digest('hex')}.${ext}`,file=path.join(AVATAR_DIR,name)
  const before=readState(),old=String(memberProfile(before,email).avatarFile||'');if(old&&old!==name&&/^[a-f0-9]{32}\.(?:jpg|png|webp)$/.test(old)){try{fs.unlinkSync(path.join(AVATAR_DIR,old))}catch{}}
  fs.writeFileSync(file,buf,{mode:0o600});mutateState(st=>{const p=memberProfile(st,email);p.avatarFile=name;p.updatedAt=Date.now();return st});res.json({ok:true,avatarUrl:'/api/member/avatar?v='+Date.now()})
})
app.delete('/api/member/avatar', sameOrigin, requireMember, avatarLimiter, (req,res)=>{
  const email=normEmail(req.memberSession.user.email),st=readState(),p=memberProfile(st,email),old=String(p.avatarFile||'');if(old&&/^[a-f0-9]{32}\.(?:jpg|png|webp)$/.test(old)){try{fs.unlinkSync(path.join(AVATAR_DIR,old))}catch{}}
  mutateState(x=>{const q=memberProfile(x,email);delete q.avatarFile;q.updatedAt=Date.now();return x});res.json({ok:true})
})
const whatsappVerifyLimiter=rateLimit({windowMs:10*60_000,limit:8,standardHeaders:'draft-7',legacyHeaders:false})
app.post('/api/member/whatsapp/verification/start', sameOrigin, requireMember, whatsappVerifyLimiter, (req,res)=>{
  if(!runtimeVerifyPhone||runtimeVerifyPhone.length<10)return res.status(503).json({ok:false,error:'verify_phone_unavailable',detail:'A Rayssa precisa estar online para iniciar a verificação.'})
  const requestedPhone=String(req.body?.phone||'').replace(/\D/g,'').slice(0,15)
  if(requestedPhone.length<10||requestedPhone.length>15)return res.status(400).json({ok:false,error:'invalid_whatsapp',detail:'Digite seu número completo com DDD e código do país.'})
  const email=normEmail(req.memberSession.user.email), now=Date.now()
  const token='RAY-'+crypto.randomBytes(5).toString('hex').toUpperCase()
  const tokenHash=verifyTokenHash(token), expiresAt=now+VERIFY_TTL
  mutateState(st=>{cleanupVerifications(st);for(const v of(st.whatsappVerifications||[]))if(normEmail(v.email)===email&&!v.usedAt)v.expiresAt=0;st.whatsappVerifications.push({id:crypto.randomUUID(),email,expectedPhone:requestedPhone,tokenHash,createdAt:now,expiresAt,usedAt:0});return st})
  const message=`VERIFICAR RAYSSA ${token}`
  const deepLink=`https://wa.me/${runtimeVerifyPhone}?text=${encodeURIComponent(message)}`
  // O frontend mostra as duas opções (WhatsApp e Business). Não abrimos app automaticamente.
  res.json({ok:true,expiresAt,deepLink,verifyPhone:runtimeVerifyPhone,message})
})
app.get('/api/member/whatsapp/verification/status', requireMember, noStore, (req,res)=>{
  const email=normEmail(req.memberSession.user.email), st=readState(), p=memberProfile(st,email), pending=activeVerification(st,email)
  res.json({ok:true,verified:Boolean(p.whatsapp&&p.whatsappVerifiedAt),whatsapp:p.whatsapp||'',verifiedAt:Number(p.whatsappVerifiedAt||0),pending:!!pending,expiresAt:Number(pending?.expiresAt||0)})
})

app.post('/api/member/settings', sameOrigin, requireMember, siteLimiter, (req,res)=>{
  const email=normEmail(req.memberSession.user.email),allowed=['pushEnabled','rentAlerts','paymentAlerts','generalAlerts','reduceMotion']
  mutateState(st=>{const p=memberProfile(st,email);p.settings||={};for(const k of allowed)if(typeof req.body?.[k]==='boolean')p.settings[k]=req.body[k];p.updatedAt=Date.now();return st})
  const st=readState();res.json({ok:true,settings:publicMemberProfile(st,email,req.memberSession.user).settings})
})
app.get('/api/owner/dashboard', requireOwner, noStore, async (req,res)=>{
  const auth=readMemberAuth(),st=readState(),users=auth.users||[],now=Date.now(),activeSessions=(auth.sessions||[]).filter(x=>Number(x.expiresAt||0)>now).length
  const wallets=Object.values(st.wallets||{}),walletTotalCents=wallets.reduce((a,w)=>a+Number(w?.balanceCents||0),0),orders=st.orders||[],subs=st.subscriptions||[]
  const cpus=os.cpus()||[],load=os.loadavg(),totalMem=os.totalmem(),freeMem=os.freemem(),proc=process.memoryUsage()
  let disk=null;try{const d=fs.statfsSync(DATA_DIR),bs=Number(d.bsize||d.frsize||0),total=Number(d.blocks||0)*bs,free=Number(d.bavail||d.bfree||0)*bs;disk={total,free,used:Math.max(0,total-free),percent:total?Math.round((total-free)/total*100):0}}catch{}
  let rent={total:null,clients:null,owner:null,expiring:null};try{const d=await invokePublicControl('rent.list',{},9000);rent={total:Number(d?.summary?.total??d?.rents?.length??0),clients:Number(d?.summary?.clients??0),owner:Number(d?.summary?.owner??0),expiring:Number(d?.summary?.expiring??0)}}catch{}
  res.json({ok:true,accounts:{total:users.length,google:users.filter(x=>String(x.provider||'').includes('google')).length,password:users.filter(x=>String(x.provider||'').includes('password')).length,verified:users.filter(x=>x.emailVerified).length,activeSessions},commerce:{wallets:wallets.length,walletTotal:walletTotalCents/100,orders:orders.length,paid:orders.filter(x=>['pago','ativo'].includes(String(x.status))).length,pendingTopups:(st.walletTopups||[]).filter(x=>!x.creditedAt).length},notifications:{subscriptions:subs.length,items:(st.notifications||[]).length},rent,host:{hostname:os.hostname(),platform:`${os.platform()} ${os.release()}`,arch:os.arch(),node:process.version,cpuCount:cpus.length,cpuModel:String(cpus[0]?.model||'').trim(),load1:Number(load[0]||0),memory:{total:totalMem,free:freeMem,used:Math.max(0,totalMem-freeMem),percent:totalMem?Math.round((totalMem-freeMem)/totalMem*100):0,processRss:proc.rss},uptime:{system:os.uptime(),process:process.uptime()},disk}})
})
app.post('/api/owner/maintenance', sameOrigin, requireOwner, siteLimiter, (req,res)=>{
  const action=String(req.body?.action||'')
  if(action==='prune-sessions'){const st=readMemberAuth(),before=(st.sessions||[]).length;st.sessions=(st.sessions||[]).filter(x=>Number(x.expiresAt||0)>Date.now()).slice(-5000);writeMemberAuth(st);return res.json({ok:true,removed:before-st.sessions.length})}
  if(action==='prune-notifications'){let removed=0;mutateState(st=>{const a=st.notifications||[],keep=a.slice(0,300);removed=Math.max(0,a.length-keep.length);st.notifications=keep;return st});return res.json({ok:true,removed})}
  return res.status(400).json({ok:false,error:'invalid_action'})
})
app.get('/api/owner/wallets', requireOwner, noStore, (req,res)=>{
  const q=normEmail(req.query?.q||''), st=readState(); st.wallets ||= {}
  const auth=readMemberAuth();
  const rows=(auth.users||[]).filter(u=>!q||normEmail(u.email).includes(q)||String(u.name||'').toLowerCase().includes(String(req.query?.q||'').toLowerCase())).slice(0,80).map(u=>{
    const wallet=ensureWallet(st,u.email), profile=memberProfile(st,u.email)
    return {email:normEmail(u.email),name:profile.displayName||u.name||'',whatsapp:profile.whatsapp||'',balance:wallet.updatedAt?Number(wallet.balanceCents||0)/100:null,updatedAt:wallet.updatedAt||0}
  })
  res.json({ok:true,accounts:rows})
})
app.get('/api/owner/wallets/:email', requireOwner, noStore, async (req,res)=>{
  const email=normEmail(req.params.email), st=readState(), profile=memberProfile(st,email)
  const phone=String(profile?.whatsapp||'').replace(/\D/g,'').slice(0,15)
  if(phone.length<10) return res.json({ok:true,email,profile,wallet:{balance:0,updatedAt:Date.now(),ledger:[]},walletLinked:false})
  try{
    const data=await invokePublicControl('member.wallet.get',{phone,limit:50},10000)
    return res.json({ok:true,email,profile,wallet:walletFromBot(data),walletLinked:true})
  }catch(e){return res.status(503).json({ok:false,error:'wallet_unavailable',detail:String(e.message||e).slice(0,180)})}
})
app.post('/api/owner/wallets/adjust', sameOrigin, requireOwner, siteLimiter, async (req,res)=>{
  const email=normEmail(req.body?.email), raw=Number(req.body?.amount), reason=String(req.body?.reason||'Ajuste administrativo').trim().slice(0,120), mode=String(req.body?.mode||'credit')
  if(!validEmail(email)||!Number.isFinite(raw)||raw<=0||raw>10000000) return res.status(400).json({ok:false,error:'invalid_adjustment'})
  const st=readState(), profile=memberProfile(st,email), phone=String(profile?.whatsapp||'').replace(/\D/g,'').slice(0,15)
  if(phone.length<10) return res.status(400).json({ok:false,error:'whatsapp_required',detail:'Esta conta ainda não possui WhatsApp vinculado.'})
  const signedAmount=(mode==='debit'?-1:1)*raw
  try{
    const data=await invokePublicControl('owner.wallet.adjust',{phone,amount:signedAmount,reason},10000)
    const wallet=walletFromBot(data)
    // Mantém o cache local apenas como espelho para cards antigos do painel.
    mutateState(state=>{const w=ensureWallet(state,email);w.balanceCents=Math.round(Number(wallet.balance||0)*100);w.updatedAt=Date.now();w.ledger=(wallet.ledger||[]).map(x=>({id:x.id,type:x.type,amountCents:Math.round(Number(x.amount||0)*100),reason:x.reason,createdAt:x.createdAt,by:req.ownerSession.user.email}));return state})
    return res.json({ok:true,wallet})
  }catch(e){
    const msg=String(e.message||e)
    if(/saldo insuficiente/i.test(msg)) return res.status(409).json({ok:false,error:'insufficient_balance',detail:msg.slice(0,180)})
    return res.status(503).json({ok:false,error:'wallet_adjust_failed',detail:msg.slice(0,180)})
  }
})


app.get('/api/owner/alerts', requireOwner, noStore, (_req,res)=>{
  const st=readState(),items=(st.ownerAlerts||[]).slice(0,120).map(x=>({id:x.id,title:x.title,body:x.body,type:x.type||'geral',email:x.email||'',createdAt:x.createdAt,read:Boolean(x.readAt)}));res.json({ok:true,items,unread:items.filter(x=>!x.read).length})
})
app.post('/api/owner/alerts/read', sameOrigin, requireOwner, siteLimiter, (req,res)=>{
  const ids=new Set(Array.isArray(req.body?.ids)?req.body.ids.map(String):[]);mutateState(st=>{for(const x of(st.ownerAlerts||[]))if(!ids.size||ids.has(String(x.id)))x.readAt=Date.now();return st});res.json({ok:true})
})
app.get('/api/owner/notifications/recipients', requireOwner, (_req,res)=>{
  const st=readState();res.json({ok:true,recipients:(st.subscriptions||[]).map(x=>({deviceId:x.deviceId,label:x.label||x.phone||'Dispositivo',phone:x.phone||'',createdAt:x.createdAt}))})
})
app.post('/api/owner/notifications/send', sameOrigin, requireOwner, siteLimiter, async (req,res)=>{
  const target=String(req.body?.target||'all'), deviceId=target==='all'?null:cleanDeviceId(target)
  try { const out=await createNotification({title:req.body?.title||'Rayssa MD',body:req.body?.body,deviceId,type:deviceId?'individual':'geral'});res.json({ok:true,...out}) }
  catch(e){res.status(400).json({ok:false,error:'notification_failed',detail:String(e.message||e).slice(0,160)})}
})

app.get('/ngl/:token', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'ngl.html')))
app.get('/ppp/:token', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'ppp.html')))

const nglReadLimiter = rateLimit({ windowMs: 60_000, limit: 50, standardHeaders: 'draft-7', legacyHeaders: false })
const nglSendLimiter = rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false })

const nglSpam = new Map()
function nglSpamKey(req, token) { return `${String(req.ip || req.socket?.remoteAddress || 'ip')}|${token}` }
function nglAntiSpam(req, token, message) {
  const now=Date.now(), key=nglSpamKey(req,token), hash=crypto.createHash('sha256').update(String(message).trim().toLowerCase().replace(/\s+/g,' ')).digest('hex').slice(0,20)
  let x=nglSpam.get(key)||{times:[],messages:[],blockedUntil:0,strikes:0}
  x.times=x.times.filter(t=>now-t<3600000); x.messages=x.messages.filter(m=>now-m.at<3600000)
  if(x.blockedUntil>now){nglSpam.set(key,x);return Math.ceil((x.blockedUntil-now)/1000)}
  const last=x.times.at(-1)||0, in5=x.times.filter(t=>now-t<300000).length, same=x.messages.filter(m=>m.hash===hash&&now-m.at<600000).length
  let retry=0
  if(now-last<20000) retry=Math.ceil((20000-(now-last))/1000)
  else if(in5>=5) retry=Math.ceil((300000-(now-x.times.find(t=>now-t<300000)))/1000)
  else if(x.times.length>=15) retry=Math.ceil((3600000-(now-x.times[0]))/1000)
  else if(same>=2) retry=600
  if(retry){x.strikes++;if(x.strikes>=3){x.blockedUntil=now+Math.min(1800000,600000*x.strikes);retry=Math.ceil((x.blockedUntil-now)/1000)}nglSpam.set(key,x);return retry}
  x.times.push(now);x.messages.push({hash,at:now});x.strikes=Math.max(0,x.strikes-1);nglSpam.set(key,x);return 0
}
setInterval(()=>{const now=Date.now();for(const [k,v] of nglSpam)if((v.times.at(-1)||0)<now-7200000&&v.blockedUntil<now)nglSpam.delete(k)},900000).unref?.()

app.get('/api/ngl/:token', nglReadLimiter, async (req, res) => {
  const token = String(req.params.token || '').trim().slice(0, 80)
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(token)) return res.status(400).json({ ok: false, error: 'invalid_link' })
  try {
    const data = await invokePublicControl('ngl.session.get', { token })
    res.json({ ok: true, ...data })
  } catch (e) { res.status(404).json({ ok: false, error: 'ngl_unavailable', detail: String(e.message || e).slice(0,180) }) }
})

app.post('/api/ngl/:token/message', sameOrigin, nglSendLimiter, async (req, res) => {
  const token = String(req.params.token || '').trim().slice(0, 80)
  const message = String(req.body?.message || '').trim().slice(0, 520)
  const mentions = Array.isArray(req.body?.mentions) ? req.body.mentions.map(x => String(x).slice(0,180)).slice(0,20) : []
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(token) || !message) return res.status(400).json({ ok: false, error: 'invalid_message' })
  const retryAfter = nglAntiSpam(req, token, message)
  if (retryAfter) return res.status(429).json({ ok: false, error: 'ngl_spam', detail: 'Você está enviando rápido demais.', retryAfter })
  try {
    await invokePublicControl('ngl.message.submit', { token, message, mentions }, 15000)
    res.json({ ok: true })
  } catch (e) { res.status(400).json({ ok: false, error: 'send_failed', detail: String(e.message || e).slice(0,180) }) }
})


const pppReadLimiter = rateLimit({ windowMs: 60_000, limit: 50, standardHeaders: 'draft-7', legacyHeaders: false })
const pppSendLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false })
const pppSpam = new Map()
function pppSpamKey(req, token) { return `${String(req.ip || req.socket?.remoteAddress || 'ip')}|${token}` }
function pppAntiSpam(req, token) {
  const now = Date.now(), key = pppSpamKey(req, token)
  let x = pppSpam.get(key) || { times: [], blockedUntil: 0, strikes: 0 }
  x.times = x.times.filter(t => now - t < 3600000)
  if (x.blockedUntil > now) { pppSpam.set(key, x); return Math.ceil((x.blockedUntil - now) / 1000) }
  const last = x.times.at(-1) || 0
  const in10 = x.times.filter(t => now - t < 600000).length
  let retry = 0
  if (now - last < 25000) retry = Math.ceil((25000 - (now - last)) / 1000)
  else if (in10 >= 4) retry = Math.ceil((600000 - (now - x.times.find(t => now - t < 600000))) / 1000)
  else if (x.times.length >= 12) retry = Math.ceil((3600000 - (now - x.times[0])) / 1000)
  if (retry) {
    x.strikes++
    if (x.strikes >= 3) {
      x.blockedUntil = now + Math.min(1800000, 300000 * x.strikes)
      retry = Math.ceil((x.blockedUntil - now) / 1000)
    }
    pppSpam.set(key, x)
    return retry
  }
  x.times.push(now); x.strikes = Math.max(0, x.strikes - 1); pppSpam.set(key, x)
  return 0
}
setInterval(() => { const now=Date.now(); for (const [k,v] of pppSpam) if ((v.times.at(-1)||0)<now-7200000 && v.blockedUntil<now) pppSpam.delete(k) }, 900000).unref?.()

app.get('/api/ppp/:token', pppReadLimiter, async (req, res) => {
  const token = String(req.params.token || '').trim().slice(0, 80)
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(token)) return res.status(400).json({ ok: false, error: 'invalid_link' })
  try {
    const data = await invokePublicControl('ppp.session.get', { token })
    res.json({ ok: true, ...data })
  } catch (e) { res.status(404).json({ ok: false, error: 'ppp_unavailable', detail: String(e.message || e).slice(0,180) }) }
})

const pppRawImage = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '6mb' })
app.post('/api/ppp/:token/photo', sameOrigin, pppSendLimiter, pppRawImage, async (req, res) => {
  const token = String(req.params.token || '').trim().slice(0, 80)
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(token)) return res.status(400).json({ ok: false, error: 'invalid_link' })
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ ok: false, error: 'photo_required', detail: 'Escolha uma foto JPG, PNG ou WebP.' })
  if (req.body.length > 6 * 1024 * 1024) return res.status(413).json({ ok: false, error: 'photo_too_large', detail: 'A foto pode ter no máximo 6 MB.' })
  const retryAfter = pppAntiSpam(req, token)
  if (retryAfter) return res.status(429).json({ ok: false, error: 'ppp_spam', detail: 'Aguarde antes de enviar outra foto.', retryAfter })
  try {
    const data = await invokePublicControl('ppp.photo.submit', { token, imageBase64: req.body.toString('base64') }, 30000)
    res.json({ ok: true, number: Number(data?.number || 0), nextSendAt: Number(data?.nextSendAt || 0), cooldownMs: Number(data?.cooldownMs || 0) })
  } catch (e) {
    const detail = String(e.message || e).slice(0,180)
    const m = detail.match(/Aguarde\s+(\d+)s/i)
    const retryAfter = m ? Number(m[1]) : 0
    res.status(retryAfter ? 429 : 400).json({ ok: false, error: retryAfter ? 'ppp_global_cooldown' : 'send_failed', detail, ...(retryAfter ? { retryAfter } : {}) })
  }
})

app.use('/api/auth', noStore)
app.use('/api/owner', noStore)

app.get('/api/auth/session', noStore, (req, res) => {
  const session = getOwnerMemberSession(req)
  res.json({
    ok: true,
    authenticated: !!session,
    user: session ? { name: session.user.name || '', email: session.user.email, username: session.user.email, role: 'owner' } : null
  })
})

app.post('/api/site/event', sameOrigin, siteLimiter, (req, res) => {
  const { type, payload } = req.body || {}
  if (type !== 'bridge.ping') return res.status(400).json({ ok: false, error: 'event_type_not_allowed' })
  const evt = bridge.event(type, { message: String(payload?.message || 'Olá da web').slice(0, 160) }, 'site')
  const deliveredToBots = bridge.toBots(evt)
  return res.status(deliveredToBots ? 202 : 503).json({ ok: deliveredToBots > 0, eventId: evt.id, deliveredToBots })
})



app.post('/api/owner/control', sameOrigin, requireOwner, siteLimiter, async (req, res) => {
  const action = String(req.body?.action || '').trim()
  const args = req.body?.args && typeof req.body.args === 'object' && !Array.isArray(req.body.args) ? req.body.args : {}
  if (!action || action.length > 80 || !/^[a-z0-9_.-]+$/i.test(action)) {
    return res.status(400).json({ ok: false, error: 'invalid_action' })
  }
  let encoded
  try { encoded = JSON.stringify(args) } catch { return res.status(400).json({ ok: false, error: 'invalid_args' }) }
  if (encoded.length > 16_000) return res.status(413).json({ ok: false, error: 'args_too_large' })

  try {
    const data = await invokePublicControl(action, args, 15000, 'owner-panel')
    if (action !== "call.player.list") console.log(`[OWNER→BOT] control.invoke:${action} | result=ok`)
    return res.json({ ok: true, action, data })
  } catch (err) {
    const detail = String(err?.message || err).slice(0, 300)
    console.warn(`[OWNER→BOT] control.invoke:${action} | error=${detail}`)
    return res.status(503).json({ ok: false, error: 'control_failed', detail })
  }
})

app.post('/api/owner/event', sameOrigin, requireOwner, siteLimiter, (req, res) => {
  const { type, payload } = req.body || {}
  if (!['whatsapp.groups.list', 'whatsapp.group.send', 'rent.list', 'rent.renew', 'rent.cancel'].includes(type)) return res.status(400).json({ ok: false, error: 'event_type_not_allowed' })

  if (type === 'rent.renew') {
    const rentToken = String(payload?.rentToken || '').trim().slice(0, 64)
    const days = Number(payload?.days)
    if (!rentToken || !Number.isInteger(days) || days < 1 || days > 3650) return res.status(400).json({ ok: false, error: 'invalid_rent_renewal' })
    const evt = bridge.event(type, { rentToken, days }, 'owner')
    const deliveredToBots = bridge.toBots(evt)
    return res.status(deliveredToBots ? 202 : 503).json({ ok: deliveredToBots > 0, eventId: evt.id, deliveredToBots })
  }
  if (type === 'rent.cancel') {
    const rentToken = String(payload?.rentToken || '').trim().slice(0, 64)
    if (!rentToken) return res.status(400).json({ ok: false, error: 'rent_required' })
    const evt = bridge.event(type, { rentToken }, 'owner')
    const deliveredToBots = bridge.toBots(evt)
    return res.status(deliveredToBots ? 202 : 503).json({ ok: deliveredToBots > 0, eventId: evt.id, deliveredToBots })
  }
  if (type === 'whatsapp.group.send') {
    return sendLimiter(req, res, () => {
      const groupToken = String(payload?.groupToken || '').trim().slice(0, 64)
      const message = String(payload?.message || '').trim().slice(0, 700)
      if (!groupToken || !message) return res.status(400).json({ ok: false, error: 'group_and_message_required' })
      const evt = bridge.event(type, { groupToken, message }, 'owner')
      const deliveredToBots = bridge.toBots(evt)
      console.log(`[OWNER→BOT] ${type} | event=${evt.id} | bots=${deliveredToBots}`)
      return res.status(deliveredToBots ? 202 : 503).json({ ok: deliveredToBots > 0, eventId: evt.id, deliveredToBots })
    })
  }

  const evt = bridge.event(type, {}, 'owner')
  const deliveredToBots = bridge.toBots(evt)
  console.log(`[OWNER→BOT] ${type} | event=${evt.id} | bots=${deliveredToBots}`)
  return res.status(deliveredToBots ? 202 : 503).json({ ok: deliveredToBots > 0, eventId: evt.id, deliveredToBots })
})

server.on('upgrade', (req, socket, head) => {
  let pathname
  try { pathname = new URL(req.url, `http://${req.headers.host}`).pathname } catch { socket.destroy(); return }
  if (!['/ws/bot', '/ws/site', '/ws/owner'].includes(pathname)) { socket.destroy(); return }

  if (pathname === '/ws/bot') {
    if ((req.headers.authorization || '') !== `Bearer ${BOT_API_KEY}`) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return
    }
  }

  if (pathname === '/ws/owner') {
    const origin = req.headers.origin
    const allowedOrigins = new Set(['https://rayssamd.shop', 'https://www.rayssamd.shop'])
    let requestOrigin = ''
    try { requestOrigin = new URL(origin || '').origin } catch {}
    if (!allowedOrigins.has(requestOrigin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return
    }
    if (!getOwnerMemberSession({ headers: req.headers })) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return
    }
  }

  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req, pathname))
})

wss.on('connection', (ws, _req, pathname) => {
  if (pathname === '/ws/bot') {
    bridge.addBot(ws)
    console.log(`[BOT] Rayssa conectada | bots=${bridge.status().botConnections}`)
    const statusEvent = bridge.event('bot.status', { online: true }, 'api')
    bridge.toSites(statusEvent); bridge.toOwners(statusEvent)

    ws.on('message', raw => {
      try {
        const input = JSON.parse(raw.toString())
        if (raw.length > 128 * 1024) return
        if (input.type === 'whatsapp.verify.token') {
          const payload=input.payload&&typeof input.payload==='object'?input.payload:{}
          const token=String(payload.token||'').trim().toUpperCase(), phone=String(payload.phone||'').replace(/\D/g,'').slice(0,15)
          if(!/^RAY-[A-F0-9]{10}$/.test(token)||phone.length<10)return
          const hash=verifyTokenHash(token), now=Date.now()
          let matched=false,matchedEmail='',oldPhone=''
          mutateState(st=>{cleanupVerifications(st);const v=(st.whatsappVerifications||[]).find(x=>x.tokenHash===hash&&!x.usedAt&&Number(x.expiresAt||0)>now);if(!v||String(v.expectedPhone||'')!==phone)return st;v.usedAt=now;v.phone=phone;const p=memberProfile(st,v.email);oldPhone=String(p.whatsapp||'').replace(/\D/g,'');matchedEmail=normEmail(v.email);p.whatsapp=phone;p.whatsappVerifiedAt=now;p.updatedAt=now;matched=true;return st})
          if(matched){console.log(`[VERIFY] WhatsApp confirmado: ${phone}`);if(oldPhone&&oldPhone!==phone){invokePublicControl('member.rent.transfer_phone',{oldPhone,newPhone:phone},10000).catch(()=>{});createOwnerAlert({title:'WhatsApp atualizado',body:`${matchedEmail||'Um assinante'} confirmou um novo WhatsApp.`,type:'conta',email:matchedEmail})}bridge.toSites(bridge.event('whatsapp.verified',{phone},'bot'))}
          return
        }
        if (input.type === 'control.hello') {
          const caps = Array.isArray(input.payload?.capabilities) ? input.payload.capabilities.slice(0, 300).map(x => String(x).slice(0, 80)) : []
          const selfPhone=String(input.payload?.verifyPhone||'').replace(/\D/g,'').slice(0,15)
          if(selfPhone.length>=10)runtimeVerifyPhone=selfPhone
          bridge.toOwners(bridge.event('control.hello', { protocol: Number(input.payload?.protocol || 1), capabilities: caps }, 'bot'))
          return
        }
        if (input.type === 'control.result' || input.type === 'control.error') {
          const payload = input.payload && typeof input.payload === 'object' ? input.payload : {}
          const publicPending = pendingPublic.get(String(payload.requestId || ''))
          if (publicPending) {
            clearTimeout(publicPending.timer); pendingPublic.delete(String(payload.requestId || ''))
            if (input.type === 'control.result' && payload.ok !== false) publicPending.resolve(payload.data && typeof payload.data === 'object' ? payload.data : {})
            else publicPending.reject(new Error(String(payload.detail || payload.error || 'Falha no NGL')))
            return
          }
          let data = payload.data && typeof payload.data === 'object' ? payload.data : null
          try { if (data && JSON.stringify(data).length > 96_000) data = { truncated: true } } catch { data = null }
          const safe = {
            requestId: String(payload.requestId || '').slice(0, 80),
            action: String(payload.action || '').slice(0, 80),
            ok: input.type === 'control.result' && payload.ok !== false,
            data,
            error: String(payload.error || '').slice(0, 100),
            detail: String(payload.detail || '').slice(0, 400)
          }
          bridge.toOwners(bridge.event(input.type, safe, 'bot'))
          return
        }
        const passthrough = new Set(['bridge.pong', 'whatsapp.groups.list', 'whatsapp.group.sent', 'whatsapp.group.error', 'rent.list', 'rent.renewed', 'rent.cancelled', 'rent.error'])
        if (!passthrough.has(input.type)) return
        const payload = input.payload && typeof input.payload === 'object' ? input.payload : {}
        const safe = input.type === 'rent.list'
          ? { requestId: String(payload.requestId || ''), rents: Array.isArray(payload.rents) ? payload.rents.slice(0,500).map(r => ({ token:String(r.token||'').slice(0,64), groupName:String(r.groupName||'Grupo').slice(0,120), type:r.type === 'owner' ? 'owner' : 'client', client:String(r.client||'').slice(0,40), hours:Number(r.hours||0), infinite:Boolean(r.infinite), remaining:String(r.remaining||'').slice(0,60), courtesy:Boolean(r.courtesy) })) : [] }
          : input.type === 'rent.renewed'
            ? { requestId:String(payload.requestId||''), rentToken:String(payload.rentToken||'').slice(0,64), days:Number(payload.days||0), remaining:String(payload.remaining||'').slice(0,60) }
          : input.type === 'rent.cancelled'
            ? { requestId:String(payload.requestId||''), rentToken:String(payload.rentToken||'').slice(0,64), groupName:String(payload.groupName||'Grupo').slice(0,120) }
          : input.type === 'rent.error'
            ? { requestId:String(payload.requestId||''), error:String(payload.error||'rent_error').slice(0,120), detail:String(payload.detail||'').slice(0,300) }
          : input.type === 'whatsapp.groups.list'
          ? { requestId: String(payload.requestId || ''), groups: Array.isArray(payload.groups) ? payload.groups.slice(0, 500).map(g => ({ token: String(g.token || '').slice(0,64), name: String(g.name || '').slice(0,120), participants: Number(g.participants || 0) })) : [] }
          : input.type === 'whatsapp.group.sent'
            ? { requestId: String(payload.requestId || ''), ok: true, groupName: String(payload.groupName || '').slice(0,120), message: String(payload.message || '').slice(0,700) }
            : input.type === 'whatsapp.group.error'
              ? { requestId: String(payload.requestId || ''), ok: false, error: String(payload.error || 'unknown_error').slice(0,120), detail: String(payload.detail || '').slice(0,300) }
              : { message: String(payload.message || 'Resposta recebida da Rayssa').slice(0,160) }
        console.log(`[BOT→OWNER] ${input.type}${safe.groups ? ` | grupos=${safe.groups.length}` : ''}`)
        bridge.toOwners(bridge.event(input.type, safe, 'bot'))
      } catch (err) { console.warn(`[BOT] Payload inválido: ${err?.message || err}`) }
    })

    ws.on('close', () => {
      console.log('[BOT] Conexão da Rayssa fechada')
      setTimeout(() => {
        if (!bridge.status().botConnected) {
          const evt = bridge.event('bot.status', { online: false }, 'api')
          bridge.toSites(evt); bridge.toOwners(evt)
        }
      }, 100)
    })
    return
  }

  if (pathname === '/ws/owner') {
    bridge.addOwner(ws)
    ws.send(JSON.stringify(bridge.event('bridge.ready', bridge.status(), 'api')))
    if (bridge.status().botConnected) bridge.toBots(bridge.event('whatsapp.groups.list', {}, 'api'))
    return
  }

  bridge.addSite(ws)
  const s = bridge.status()
  ws.send(JSON.stringify(bridge.event('bridge.ready', { api: s.api, botConnected: s.botConnected }, 'api')))
})

setInterval(() => {
  const now = Date.now()
  for (const [token, session] of sessions) if (session.expiresAt < now) sessions.delete(token)
}, 15 * 60_000).unref()

// Avisos automáticos de vencimento via push (3d, 1d e no dia)
setInterval(async()=>{
  const now=Date.now(), st=readState();
  for(const o of (st.orders||[])){
    if(o.status!=='ativo'||!o.expiresAt||!o.deviceId) continue
    const left=o.expiresAt-now; if(left<=0) continue
    let key=null,title='',body='';
    if(left<=24*3600000){key='expiry1d';title='Seu aluguel vence em breve';body=`${o.groupName||'Seu grupo'} vence em menos de 24 horas.`}
    else if(left<=3*24*3600000){key='expiry3d';title='Renovação da Rayssa';body=`Faltam menos de 3 dias para o aluguel de ${o.groupName||'seu grupo'} vencer.`}
    if(key&&!o[key]){o[key]=Date.now();writeState(st);try{await createNotification({title,body,deviceId:o.deviceId,type:'vencimento'})}catch{}}
  }
},30*60_000).unref()

server.listen(PORT, '0.0.0.0', () => console.log(`🩷 Rayssa Site v1.3 + Bridge: http://localhost:${PORT}`))
