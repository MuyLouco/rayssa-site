export class RayssaBridge {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.bot = null;
    this.sites = new Set();
    this.owners = new Set();
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "rayssa-bridge-worker" });
    }
    if (url.pathname !== "/ws/bot" && url.pathname !== "/ws/site" && url.pathname !== "/ws/owner") {
      return new Response("Not found", { status: 404 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }
    if (url.pathname === "/ws/bot") {
      const auth = request.headers.get("Authorization") || "";
      if (!this.env.BOT_API_KEY || auth !== `Bearer ${this.env.BOT_API_KEY}`) {
        return new Response("Unauthorized", { status: 401 });
      }
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const socket = pair[1];
    socket.accept();
    const group = url.pathname === "/ws/bot" ? "bot" : url.pathname === "/ws/owner" ? "owners" : "sites";
    if (group === "bot") {
      if (this.bot) { try { this.bot.close(1012, "New bot connection"); } catch {} }
      this.bot = socket;
    } else {
      this[group].add(socket);
    }
    socket.addEventListener("message", event => {
      let msg;
      try { msg = JSON.parse(String(event.data)); } catch { return; }
      const targets = group === "bot" ? [...this.sites, ...this.owners] : group === "owners" ? (this.bot ? [this.bot] : []) : (this.bot ? [this.bot] : []);
      const data = JSON.stringify(msg);
      for (const target of targets) { try { target.send(data); } catch {} }
    });
    socket.addEventListener("close", () => {
      if (group === "bot" && this.bot === socket) this.bot = null;
      else if (group !== "bot") this[group].delete(socket);
    });
    socket.addEventListener("error", () => {
      if (group === "bot" && this.bot === socket) this.bot = null;
      else if (group !== "bot") this[group].delete(socket);
    });
    socket.send(JSON.stringify({ id: crypto.randomUUID(), type: "bridge.ready", source: "api", payload: { api: "online", botConnected: !!this.bot } }));
    return new Response(null, { status: 101, webSocket: client });
  }
}

const SITE_ORIGINS = new Set(["https://rayssamd.shop", "https://www.rayssamd.shop"]);
const BACKEND = "https://rayssa-api.wispbyte.app";

function backendUnavailable(origin) {
  const headers = new Headers({ "Cache-Control": "no-store", "X-Rayssa-Proxy": "worker" });
  if (SITE_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }
  return Response.json({ ok: false, error: "auth_backend_unreachable", message: "O serviço de autenticação está temporariamente indisponível." }, { status: 502, headers });
}

async function proxyAuth(request) {
  const origin = request.headers.get("Origin") || "";
  if (request.method === "OPTIONS") {
    if (!SITE_ORIGINS.has(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    }});
  }
  const headers = new Headers(request.headers);
  const target = new URL(request.url);
  headers.delete("host");
  headers.set("X-Forwarded-Host", target.host);
  headers.set("X-Forwarded-Proto", "https");
  let upstream;
  try {
    upstream = await fetch(BACKEND + target.pathname + target.search, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      redirect: "manual"
    });
  } catch (error) {
    return backendUnavailable(origin);
  }
  // WebSocket responses (101) must be returned directly. Wrapping them in
  // a new Response breaks the upgrade handshake.
  if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") return upstream;

  // Falhas do host Cloudflare não são respostas válidas da API.
  if (upstream.status >= 521 && upstream.status <= 526) return backendUnavailable(origin);

  const out = new Response(upstream.body, upstream);
  out.headers.set("X-Rayssa-Proxy", "worker");
  if (SITE_ORIGINS.has(origin)) {
    out.headers.set("Access-Control-Allow-Origin", origin);
    out.headers.set("Access-Control-Allow-Credentials", "true");
    out.headers.append("Vary", "Origin");
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Keep HTTP API and WebSocket traffic on the same Node bridge.
    // This prevents separate socket registries for the bot and the dashboard.
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws/")) {
      return proxyAuth(request);
    }
    const id = env.RAYSSA_BRIDGE.idFromName("main");
    return env.RAYSSA_BRIDGE.get(id).fetch(request);
  }
};
