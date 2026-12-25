"use strict";
/* The pages for explore/pages.js, from this machine only: light, heavy, with parts that come later, and so on. The server knows when it was asked, when it answered, and what really arrived on a page. node web/pages.js [port]
   Every page has a number of its own in its address, its title, its words and its identifiers, so that nobody takes the page before for the new one:  /<number>/<kind>?wait=300
   wait   ms until the server says anything at all      late   ms until the late part comes      focus  "at once" (the page says so itself), "late" (a script does) or nothing */
const http = require("node:http");
const KINDS = ["start", "light", "heavy", "late", "list", "form", "changes", "never", "endless", "cover", "asleep", "leads"];
const style = "body{font:16px sans-serif;margin:24px;min-height:560px}a.go,button{display:inline-block;font-size:16px;min-width:180px;padding:10px 14px;margin:6px 0;border:1px solid #888;background:#eee;color:#000}label{display:block;margin:10px 0}input{font-size:16px;width:320px;padding:6px}#cover{position:fixed;inset:0;background:#fffe;padding:120px 80px}";
/** Runs before anything else of the page: whatever is pressed, clicked or typed anywhere is told, with the identifier of what got it. */
const ears = (n) => `const N="${n}",tell=(what,value)=>fetch("/told",{method:"POST",keepalive:true,body:JSON.stringify([N,what,value??null])}),who=(e)=>e.target.closest?.("[id]")?.id??e.target.tagName;
addEventListener("mousedown",(e)=>tell("pressed",who(e)),true);addEventListener("click",(e)=>tell("clicked",who(e)),true);addEventListener("input",(e)=>tell("typed",[e.target.id,e.target.value]),true);
addEventListener("DOMContentLoaded",()=>tell("read"));addEventListener("load",()=>tell("loaded"));const $=(id)=>document.getElementById(id+"-"+N),stay=(id,then)=>$(id).addEventListener("click",(e)=>{e.preventDefault();tell("did",id);then?.()}),busy=(ms)=>{const end=performance.now()+ms;while(performance.now()<end);};`;
const go = (n, more = "") => `<p><a class="go" id="go-${n}" href="/${n}/arrived">Go on from ${n}</a>${more}</p>`;
/** The parts of a page: what the server sends at once, and what it sends when the rest is there (null: never). */
function page(kind, n, q) {
  const title = { start: "Start", light: "Light page", heavy: "Heavy page", late: "Page with late parts", list: "Page with a long list", form: "Page with a form", changes: "Page that changes", never: "Page without its picture", endless: "Page without an end", cover: "Page with a question", asleep: "Page that sleeps", leads: "Page that leads on" }[kind];
  const head = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title} ${n}</title><style>${style}</style><script>${ears(n)}</script><h1>This is page ${n}</h1><p>${title}. Apples, pears and plums.</p>`, late = +(q.late ?? 800);
  const end = (body, script = `stay("go")`) => [head + body + `<script>${script}</script>`, ""];
  switch (kind) {
    case "start": case "light": return end(go(n));
    case "heavy": return end(go(n) + `<div>${Array.from({ length: 1500 }, (_, i) => `<p>Part ${i + 1} <a href="/${n}/arrived">a link</a> and <b>words</b> after it.</p>`).join("")}</div>`, `stay("go");busy(${+(q.busy ?? 400)});addEventListener("load",()=>setTimeout(()=>busy(${+(q.busy ?? 400)}),100))`);
    // What comes later pushes the link down, and something else lies where it was.
    case "late": return end(`<div id="above-${n}"></div>${go(n)}<div id="rest-${n}">Loading</div>`, `stay("go");setTimeout(()=>{$("above").innerHTML='<p><button id="other-${n}">Something else</button></p><p style="height:60px">News of today.</p>';$("rest").textContent="The late part of ${n}.";tell("late")},${late})`);
    case "list": return end(go(n) + `<ul>${Array.from({ length: 1500 }, (_, i) => `<li>Row ${i + 1} of page ${n}</li>`).join("")}</ul>`);
    case "form": return end(`<form id="form-${n}"><label>First <input id="first-${n}" autocomplete="off"${q.focus === "at once" ? " autofocus" : ""}></label><label>Second <input id="second-${n}" autocomplete="off"></label></form>${go(n)}`, `$("form").addEventListener("submit",(e)=>e.preventDefault());stay("go")${q.focus === "late" ? `;setTimeout(()=>{$("second").focus();tell("focused")},${late})` : ""}`);
    case "changes": return end(`<p><button id="next-${n}">Next part of ${n}</button></p><div id="part-${n}">Part one.</div>`, `$("next").onclick=()=>{tell("did","next");${q.push ? `history.pushState({},"","/${n}/part");` : ""}setTimeout(()=>{$("part").textContent="Now part two of ${n}.";${q.push ? `document.title="Part two of ${n}";` : ""}tell("changed")},${late})}`);
    case "never": return end(`${go(n)}<img alt="A picture that never comes" width="200" height="80" src="/${n}/nothing">`);
    case "endless": return [head + go(n) + `<script>stay("go")</script><p>And so on.</p>`, null];
    case "cover": return end(go(n), `stay("go");setTimeout(()=>{const d=document.createElement("div");d.id="cover-${n}";d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.innerHTML='<h2>Would you like letters from ${n}?</h2><button id="no-${n}">No, thanks</button>';document.body.append(d);d.style.cssText="position:fixed;inset:0;background:#fffe;padding:200px 80px";d.querySelector("button").onclick=()=>{d.remove();tell("did","no")};tell("late")},${late})`);
    // The button is there, but what it does comes later.
    case "asleep": return end(`<p><button id="go-${n}">Go on from ${n}</button></p>`, `setTimeout(()=>{$("go").onclick=()=>tell("did","go");tell("late")},${late})`);
    case "leads": return end(`<p><a class="go" id="to-${n}" href="${(q.to ?? "/").replace(/[^\w/?=&.%-]/g, "")}"${q.tab ? ` target="_blank"` : ""}>To the next page from ${n}</a></p>`, "");
  }
}
/** `server.log`: [{ at, n, what, value }] in its order, `at` on the server's clock. `server.forget()` empties it and ends what hangs. */
function serve({ now = () => performance.now() } = {}) {
  const hanging = new Set(), log = [], note = (n, what, value) => log.push({ at: now(), n, what, value: value ?? null });
  const server = http.createServer(async (req, res) => {
    const say = (type, body) => { res.setHeader("content-type", type); res.end(body); }; res.setHeader("cache-control", "no-store");
    if (req.url === "/told" && req.method === "POST") { let body = ""; req.on("data", (d) => { if (body.length < 5000) body += d; }); return req.on("end", () => { try { const [n, what, value] = JSON.parse(body); note(n, what, value); } catch { /* not from a page */ } say("text/plain", ""); }); }
    const url = new URL(req.url, "http://127.0.0.1"), [, n, kind] = url.pathname.split("/"), q = Object.fromEntries(url.searchParams);
    if (kind === "nothing") { hanging.add(res); return res.on("close", () => hanging.delete(res)); }
    if (kind === "arrived") { // it listens, too, under a number of its own, so that a click on it does not look like one that nobody got
      note(n, "asked", "arrived"); return say("text/html; charset=utf-8", `<!doctype html><title>Arrived from ${n}</title><script>${ears(n + "-after")}</script><h1>Arrived from ${n}</h1>`); }
    if (!/^\d{4}$/.test(n ?? "") || !KINDS.includes(kind)) { res.statusCode = 404; return res.end(); }
    note(n, "asked", kind); if (+q.wait > 0) await new Promise((ok) => setTimeout(ok, Math.min(20_000, +q.wait)));
    const [first, rest] = page(kind, n, q); res.setHeader("content-type", "text/html; charset=utf-8"); note(n, "answered"); if (rest === null) { hanging.add(res); res.on("close", () => hanging.delete(res)); return res.write(first); } res.end(first + rest);
  });
  server.log = log; server.forget = () => { log.length = 0; for (const res of hanging) res.destroy(); hanging.clear(); };
  return server;
}
module.exports = { serve, page, KINDS };
if (require.main === module) serve().listen(+(process.argv[2] ?? 8125), "127.0.0.1");
