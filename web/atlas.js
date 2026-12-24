"use strict";
/* The atlas's own page: one of everything that a page can hold, from this machine only. It remembers what really arrived, so that a try on it has a second witness. node web/atlas.js [port] */
const http = require("node:http");
const head = (title) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>
<style>body{font:15px sans-serif;margin:24px;max-width:900px}fieldset{margin:12px 0}label{margin-right:14px}td,th{border:1px solid #999;padding:4px 10px}[role=tab]{padding:6px 14px}[role=tab][aria-selected=true]{font-weight:bold}[role=switch]{width:60px}.icon{width:28px;height:28px}#shut{margin-top:8px}</style>`;
const page = `${head("Atlas page")}
<nav aria-label="On this page"><a href="#rows">To the long list</a> <a href="/second">To the second page</a> <a href="/small.txt" download>A small file</a></nav>
<h1 id="top">Atlas page</h1><p>Apples, pears and more apples.</p>
<form onsubmit="tell('form','sent');return false"><fieldset><legend>About you</legend>
<label>First name <input id="first" autocomplete="off"></label><label>Last name <input id="last" autocomplete="off"></label><label>Mail <input id="mail" type="email" autocomplete="off"></label>
<p><label>City <input id="city" list="cities" autocomplete="off"></label><datalist id="cities"><option>Rome<option>Rostock<option>Paris</datalist>
<label>Day <input id="day" type="date"></label><label>Secret <input id="secret" type="password" autocomplete="new-password"></label></p>
<p><label>Notes <textarea id="notes" rows="2" cols="30"></textarea></label> <input id="hint" placeholder="Only a placeholder" autocomplete="off"></p>
<p><label>Copies <input id="copies" type="number" value="2" min="1" max="9"></label><label>Size <select id="size"><option>Small<option>Middle<option>Large</select></label><label>Loudness <input id="loud" type="range" min="0" max="10" value="3"></label></p>
<p><label><input id="news" type="checkbox"> News</label><label><input id="fast" type="checkbox" role="switch"> Fast</label><button id="quiet" type="button" role="switch" aria-checked="false" aria-label="Quiet">off</button>
<label><input type="radio" name="way" id="train" checked> Train</label><label><input type="radio" name="way" id="ship"> Ship</label></p>
<button id="send">Send the form</button> <button type="button" disabled>Not now</button> <button id="bare" type="button" class="icon"><svg width="12" height="12"><circle cx="6" cy="6" r="5"/></svg></button></fieldset></form>
<div role="tablist" aria-label="Fruit"><button role="tab" id="t1" aria-selected="true" aria-controls="p">Apples</button><button role="tab" id="t2" aria-selected="false" aria-controls="p">Pears</button><button role="tab" id="t3" aria-selected="false" aria-controls="p">Plums</button></div>
<div role="tabpanel" id="p" aria-labelledby="t1">All about apples.</div>
<details id="more"><summary>More about it</summary><p>This was hidden.</p></details>
<p><button id="fold" type="button" aria-expanded="false" aria-controls="folded">Unfold</button><span id="folded" hidden> Unfolded.</span>
<button id="open" type="button">Open dialog</button> <button id="alert" type="button">Say something</button> <button id="bring" type="button">Bring more</button></p><div id="late" aria-live="polite"></div>
<table><caption>Prices</caption><thead><tr><th scope="col" aria-sort="ascending"><button type="button">Fruit</button><th scope="col">Price<th scope="col">Left</thead><tbody><tr><td>Apple<td>1.20<td>14<tr><td>Pear<td>1.50<td>3<tr><td>Plum<td>0.80<td>0</tbody></table>
<p contenteditable="true" aria-label="Free text" role="textbox">Write here.</p><p><progress max="10" value="4" aria-label="Progress"></progress> <meter min="0" max="10" value="7" aria-label="Level"></meter> <img alt="A blue square" width="16" height="16" src="data:image/gif;base64,R0lGODlhAQABAPAAAAAA/wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=="></p>
<x-part></x-part><iframe title="A page inside" src="/inside" width="300" height="60"></iframe>
<h2 id="rows">Long list</h2><ul aria-label="Long list">${Array.from({ length: 400 }, (_, i) => `<li>Row ${i + 1} of 400`).join("")}</ul><p><a href="#top">To the top</a></p>
<dialog id="ask" aria-labelledby="q"><h2 id="q">Keep this example?</h2><button id="keep" type="button">Keep it</button> <button id="drop" type="button">Drop it</button></dialog>
<script>
const $ = (id) => document.getElementById(id), tell = (what, value) => fetch("/told", { method: "POST", keepalive: true, body: JSON.stringify([what, value ?? null]) });
for (const id of ["first","last","mail","city","day","notes","copies","size","loud"]) $(id).addEventListener("change", (e) => tell(id, e.target.value));
$("copies").addEventListener("input", (e) => tell("copies", e.target.value));
for (const id of ["news","fast","train","ship"]) $(id).addEventListener("change", (e) => tell(id, e.target.checked));
$("quiet").onclick = () => { const on = $("quiet").getAttribute("aria-checked") !== "true"; $("quiet").setAttribute("aria-checked", on); $("quiet").textContent = on ? "on" : "off"; tell("quiet", on); };
for (const id of ["t1","t2","t3"]) $(id).onclick = () => { for (const o of ["t1","t2","t3"]) $(o).setAttribute("aria-selected", o === id); $("p").textContent = "All about " + $(id).textContent.toLowerCase() + "."; tell(id, true); };
$("more").addEventListener("toggle", () => tell("more", $("more").open));
$("fold").onclick = () => { const on = $("folded").hidden; $("folded").hidden = !on; $("fold").setAttribute("aria-expanded", on); tell("fold", on); };
$("bare").onclick = () => tell("bare"); $("open").onclick = () => { $("ask").showModal(); tell("open"); }; for (const id of ["keep","drop"]) $(id).onclick = () => { $("ask").close(); tell(id); };
$("alert").onclick = () => { alert("The page says something."); tell("alert"); };
$("bring").onclick = () => setTimeout(() => { $("late").innerHTML = "<button type=button>Here is more</button>"; tell("bring"); }, 600);
customElements.define("x-part", class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: "open" }).innerHTML = "<button type=button>In a shadow</button>"; } });
tell("ready");
</script>`;
const others = { "/second": `${head("Second page")}<h1>Second page</h1><p>Nothing much. <a href="/">Back to the first</a></p>`, "/inside": `${head("Inside")}<button type="button">Button inside</button>` };
/** `server.told`: what the page said, in its order: [what, value]. */
function serve() {
  const server = http.createServer((req, res) => {
    const say = (type, body) => { res.setHeader("content-type", type); res.setHeader("cache-control", "no-store"); res.end(body); };
    if (req.url === "/told" && req.method === "POST") { let body = ""; req.on("data", (d) => { if (body.length < 5000) body += d; }); return req.on("end", () => { try { server.told.push(JSON.parse(body)); } catch { /* not from the page */ } say("text/plain", ""); }); }
    if (req.url === "/") return say("text/html; charset=utf-8", page);
    if (req.url === "/small.txt") { res.setHeader("content-disposition", "attachment; filename=small.txt"); return say("text/plain; charset=utf-8", "A small file.\n"); }
    if (others[req.url]) return say("text/html; charset=utf-8", others[req.url]);
    res.statusCode = 404; res.end();
  });
  server.told = []; return server;
}
module.exports = { serve };
if (require.main === module) serve().listen(+(process.argv[2] ?? 8124), "127.0.0.1");
