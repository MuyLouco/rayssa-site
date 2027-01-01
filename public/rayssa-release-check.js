(() => {
  const current = document.querySelector('meta[name="rayssa-version"]')?.content;
  if (!current) return;
  const key = "_rayssa_build";
  const url = new URL(location.href);
  if (url.searchParams.get(key) === current) {
    url.searchParams.delete(key);
    history.replaceState(history.state, "", url);
  }
  let checking = false, lastCheck = 0, dismissed = "", pending = "";
  function reloadInto(version) {
    const next = new URL(location.href);
    next.searchParams.set(key, version);
    location.replace(next.href); // keeps the current route, query and hash
  }
  function offer(version) {
    pending = version;
    if (dismissed === version || document.getElementById("rayssa-update-notice")) return;
    const notice = document.createElement("aside");
    notice.id = "rayssa-update-notice";
    notice.setAttribute("aria-label", "Atualização do site");
    notice.style.cssText = "position:fixed;z-index:10000;top:calc(env(safe-area-inset-top,0px) + 12px);left:50%;transform:translateX(-50%);width:min(420px,calc(100% - 24px));display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:13px 15px;background:#242124;color:#f6eef2;border:1px solid #70435b;border-radius:12px;box-shadow:0 8px 28px #0005;font:500 14px/1.4 system-ui,sans-serif";
    const message = document.createElement("span");
    message.textContent = "Nova versão disponível.";
    message.style.flex = "1 1 150px";
    const update = document.createElement("button");
    update.type = "button";
    update.textContent = "Atualizar";
    update.style.cssText = "border:0;background:#a82e5f;color:white;padding:10px 13px;border-radius:8px;font:600 13px system-ui;cursor:pointer";
    update.onclick = () => reloadInto(pending);
    const later = document.createElement("button");
    later.type = "button";
    later.textContent = "Depois";
    later.style.cssText = "border:0;background:transparent;color:#eed5e1;padding:10px 5px;font:500 13px system-ui;cursor:pointer";
    later.onclick = () => { dismissed = pending; notice.remove(); };
    notice.append(message, update, later);
    document.body.append(notice);
  }
  async function check(force = false) {
    if (checking || document.hidden || (!force && Date.now() - lastCheck < 15000)) return;
    checking = true;
    lastCheck = Date.now();
    try {
      const response = await fetch("/rayssa-version.json", {
        cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) return;
      const {version} = await response.json();
      if (!/^[a-f0-9]{12}$/.test(version) || version === current) return;
      // An empty root can mean the previous release's bundle is gone.
      // Reload once only; never reload a mounted checkout, modal or admin form.
      if (!document.getElementById("root")?.hasChildNodes() && new URL(location.href).searchParams.get(key) !== version) {
        reloadInto(version);
      } else {
        offer(version);
      }
    } catch { /* Offline or a temporary error must not block the site. */ }
    finally { checking = false; }
  }
  check(true);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(true); });
  window.addEventListener("pageshow", event => { if (event.persisted) check(true); });
  window.addEventListener("focus", () => check());
  setInterval(() => check(), 120000);
  // Install/update the network-only worker without asking for notifications.
  // Never unregister it: existing push subscriptions must survive.
  navigator.serviceWorker?.register("/sw.js", {scope: "/", updateViaCache: "none"})
    .catch(() => {});
})();
