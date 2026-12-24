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

export default {
  async fetch(request, env) {
    const id = env.RAYSSA_BRIDGE.idFromName("main");
    return env.RAYSSA_BRIDGE.get(id).fetch(request);
  }
};
