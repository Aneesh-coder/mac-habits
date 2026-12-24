"use strict";
// One small page on this machine only, and what arrived on it. node web/server.js [port]
const http = require("node:http");
const page = `<!doctype html><meta charset="utf-8"><title>Habits page</title>
<style>body{font:18px sans-serif;margin:40px}button{font-size:18px;width:140px;height:48px;margin:8px}</style>
<h1>Habits page</h1><p><button id="alpha">Alpha</button><button id="beta">Beta</button><button id="late">Late</button></p><p id="more"></p>
<script>
const send = (path) => fetch(path, { method: "POST", keepalive: true });
for (const id of ["alpha", "beta"]) document.getElementById(id).onclick = () => send("/click/" + id);
document.getElementById("late").onclick = () => {
  const more = document.getElementById("more");
  if (more.firstChild) return more.replaceChildren();
  const b = document.createElement("button"); b.textContent = "Fresh"; more.append(b);
  requestAnimationFrame(() => send("/fresh"));
};
send("/ready");
</script>`;
function serve({ now = () => performance.now() } = {}) {
  let ready = false, clicks = [], fresh = null;
  return http.createServer((req, res) => {
    const answer = (what) => { res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(what)); };
    if (req.url === "/") { res.setHeader("content-type", "text/html; charset=utf-8"); return res.end(page); }
    if (req.url === "/ready") { ready = true; return answer({}); }
    if (req.url === "/fresh") { fresh = now(); return answer({}); }
    if (req.url === "/forget") { ready = false; clicks = []; fresh = null; return answer({}); }
    if (req.url === "/events") return answer({ ready, clicks, ...(fresh === null ? {} : { freshAgo: now() - fresh }) });
    const click = /^\/click\/(alpha|beta)$/.exec(req.url);
    if (click) { clicks.push(click[1]); return answer({}); }
    res.statusCode = 404; res.end();
  });
}
module.exports = { serve };
if (require.main === module) serve().listen(+(process.argv[2] ?? 8123), "127.0.0.1");
