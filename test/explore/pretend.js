"use strict";
/* A pretended driver for the tests of explore/: the same orders and answers as atlas/driver. Its browser really asks the page server and tells it what a page would tell; its app is made up. Nothing on the Mac is touched.
   Its clock is 5,000 ms ahead of this one's, so that nobody mixes them up. --slips: what follows less than 100 ms after another step gets lost. --covered: something lies over the link of somebody else's page. --stuck: nothing can be undone. --elsewhere: a click into the field does not bring the cursor there. --deny: this Mac isn't there for tests. */
const readline = require("node:readline"), slips = process.argv.includes("--slips"), deny = process.argv.includes("--deny"), covered = process.argv.includes("--covered"), now = () => performance.now() + 5000, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const b = { typed: "", bar: "", url: "", title: "", n: null, html: "", history: [] }, w = { row: 0, tab: 1, text: "", old: [], y: 0, side: false, as: "as List", menu: null, item: null, cursor: "list" }, stuck = process.argv.includes("--stuck"), elsewhere = process.argv.includes("--elsewhere"); let refs = [], items = [];
const all = ["AXPress"], box = (x, y, ww = 120, h = 20) => ({ at: [x, y], size: [ww, h], on: true });
function tree(roots) {
  const out = [], add = (up, e, press) => { out.push({ e: { up, level: up < 0 ? 0 : 1, ...e }, press }); return out.length - 1; };
  for (const r of roots) {
    if (r.of === "menus") { if (w.menu) { const m = add(-1, { role: "AXMenu", ...box(0, 20) }); add(m, { role: "AXMenuItem", title: "Any", ...box(0, 20) }); } continue; } if (r.pid !== 17) continue;
    const win = add(-1, { role: "AXWindow", sub: "AXStandardWindow", title: "Notes", ...box(0, 0, 800, 600) }), list = add(win, { role: "AXOutline", title: "Folders", focus: w.cursor === "list" || undefined, ...box(10, 60, 200, 300) });
    for (const n of [0, 1, 2, 3]) { const row = add(list, { role: "AXRow", chosen: w.row === n || undefined, ...box(10, 60 + 30 * n - w.y) }, () => (w.row = n)); add(row, { role: "AXStaticText", value: ["All", "Work", "Recently Deleted", "Home"][n], ...box(12, 62 + 30 * n - w.y) }); }
    const tabs = add(win, { role: "AXTabGroup", ...box(300, 60, 300) }); for (const n of [1, 2]) add(tabs, { role: "AXRadioButton", title: `Tab ${n}`, value: w.tab === n ? 1 : 0, does: all, ...box(300 + n * 100, 60, 80) }, () => (w.tab = n));
    add(win, { role: "AXTextArea", title: "Body", id: "body", value: w.text, focus: w.cursor === "body" || undefined, ...box(300, 100, 300, 200) }, () => { if (!elsewhere) w.cursor = "body"; }); add(win, { role: "AXButton", title: "Share", does: all, ...box(300, 400) }, () => { throw Error("Share was pressed"); });
    if (w.side) add(win, { role: "AXStaticText", value: "Beside", ...box(700, 60) });
  }
  return out;
}
const state = (ref) => { const e = refs[ref] && tree([{ pid: 17 }])[ref]?.e; return e ? JSON.stringify([e.value, e.chosen, e.at]) : null; };
async function page(url, tell) {
  // Somebody else's page is made up here, too.
  if (new URL(url).host.endsWith(".example")) { Object.assign(b, { url, n: null, html: "", title: "A site" }); tell("url", url); tell("title", "A site"); tell("text", "Hello"); return; }
  const got = await fetch(url), n = new URL(url).pathname.split("/")[1], reader = got.body.getReader(); let html = ""; for (;;) { const { done, value } = await Promise.race([reader.read(), sleep(150).then(() => ({ done: true }))]); if (value) html += Buffer.from(value).toString(); if (done) break; }
  Object.assign(b, { url, n, html, title: /<title>([^<]*)/.exec(html)?.[1] ?? "" }); tell("url", url); tell("loaded", false); tell("parts", 3); tell("title", new URL(url).host); tell("title", b.title); tell("text", /<h1>([^<]*)/.exec(html)?.[1] ?? ""); 
}
const told = (n, what, value) => (/127\.0\.0\.1/.test(b.url) ? fetch(new URL("/told", b.url), { method: "POST", body: JSON.stringify([n, what, value]) }).catch(() => {}) : null);
async function load(o) {
  const from = now(), events = [], before = { url: b.url, title: b.title, loaded: "true", parts: "9" }, was = b.n, since = {}, acted = {}, tell = (what, value) => { const t = Math.round((now() - from) * 10) / 10; since[what] ??= t; events.push([t, what, value]); };
  const act = async (a) => {
    const id = o.aim?.id, spot = a.place ?? [200, 200]; await sleep(a.ms); const t = now() - from;
    if (a.do === "click") { acted.click = [t, t + 40]; acted.under = "itself"; if (o.aim?.url) { if (covered) { delete acted.click; return Object.assign(acted, { held: true, under: "something else (AXGroup)" }); } const to = o.aim.url; await sleep(20); b.url = to; return tell("url", to); } const mine = b.html.includes(`id="${id}"`) && since.url !== undefined; await told(b.n, "clicked", mine ? id : `go-${was}`); if (mine) await told(b.n, "did", id.replace(/-\d+$/, "")); return; }
    acted.letters = Array.from({ length: a.n }, (_, i) => t + i * a.every); const text = "abcdefghijkl"; if (since.url === undefined) return tell("field", `127.0.0.1${text}`); const kept = slips ? text.slice(3) : text; for (let i = 1; i <= kept.length; i++) await told(b.n, "typed", [`first-${b.n}`, kept.slice(0, i)]);
  };
  const early = o.act?.after === "start" ? act(o.act) : null; let url = o.by === "return" ? b.typed : o.by === "open" ? o.url : null;
  if (o.by === "click") { const to = /<a class="go" id="to-\d+" href="([^"]+)"/.exec(b.html)?.[1]; if (to) url = new URL(to.replace(/&amp;/g, "&"), b.url).href; } if (o.by === "keys" && o.keys === "cmd+[") { b.history.pop(); url = b.history.at(-1); }
  if (url) { tell("field", new URL(url).host); await page(url, tell); if (o.by !== "keys") b.history.push(url); } else if (o.want) { await told(b.n, "changed"); tell("text", `Now ${o.want}.`); }
  const kind = b.url.split("/")[4]?.split("?")[0]; if (o.aim && (o.aim.url || b.html.includes(`id="${o.aim.id}"`))) tell("aim", [100, 180, 200, 40]); await told(b.n, "read"); if (!/^(?:never|endless)$/.test(kind)) { await told(b.n, "loaded"); tell("loaded", true); } tell("parts", 12);
  if (early) await early; else if (o.act && since[o.act.after] !== undefined) await act(o.act); return { at: from, before, events, changed: now() - from, stands: true, arrived: true, look: { small: { n: 3, mid: 2, worst: 9 }, large: { n: 1, mid: 12, worst: 12 } }, silent: [], acted };
}
function steps(o) {
  const did = [], states = []; let was = state(o.watch), wrong, t = 0, spot = null; const before = JSON.stringify([tree([{ pid: 17 }]), w.menu]), watched = () => { const s = state(o.watch); if (o.watch !== undefined && s !== was) { was = s; states.push([t, s]); } };
  for (const [i, s] of o.steps.entries()) {
    t += 10 + (s.after ?? 0); const lost = slips && i > 0 && ["click", "type", "hit"].includes(s.do) && (s.after ?? 0) < 100 && spot === null;
    if (s.do === "click" && !lost) refs[s.ref].press?.(); if (s.do === "type") { w.old.push(w.text); w.text += lost ? s.text.slice(4) : s.text; } if (s.do === "scroll") w.y = Math.max(0, Math.min(60, w.y + s.by));
    if (s.do === "seek") spot = [s.in, s.name]; if (s.do === "hit") { if (spot[0] === "bar") w.menu = spot[1]; else { if (/Sidebar/.test(spot[1])) w.side = spot[1] === "Show Sidebar"; else w.as = spot[1]; w.menu = null; } spot = null; }
    if (s.do === "keys") { if (s.keys === "escape") w.menu = null; if (s.keys === "delete") { if (w.cursor !== "body") throw Error("the list was emptied"); w.text = ""; } if (s.keys === "cmd+z" && w.old.length && !stuck) w.text = w.old.pop(); if (s.keys === "ctrl+cmd+s") w.side = !w.side; } did.push({ do: s.do, at: t }); watched();
  }
  const same = before === JSON.stringify([tree([{ pid: 17 }]), w.menu]); return { at: now(), did, states, first: same ? null : 21.4, still: same ? null : 60.2, stands: true, look: 3, under: "itself", ...(wrong && { wrong }) };
}
async function take(o) {
  if (o.do === "hello") return { rights: { accessibility: true, events: true, screen: true }, mac: { os: "27.0", arch: "arm64", virtual: true } }; if (deny) return { error: "this Mac isn't there for tests" };
  switch (o.do) {
    case "screen": return { windows: [] }; case "clock": return { at: now() }; case "open": return { pid: o.app === "com.apple.Safari" ? 5 : 17, at: now(), version: "1", started: 3, window: 40, tree: 60 };
    case "who": return { pid: 17 }; case "quit": return { gone: true }; case "front": return { was: true, front: true }; case "mark": return { mark: JSON.stringify(tree(o.roots)) }; case "settle": return { first: 5, still: 20, stands: true, look: 2, parts: 3, mark: "m" };
    case "read": refs = tree(o.roots); return { elements: refs.map(({ e }) => e), cut: null, ms: 5 };
    case "menus": items = [["File"], ["File", "Delete Note"], ["View"], ["View", "as List"], ["View", "as Gallery"], ["View", w.side ? "Hide Sidebar" : "Show Sidebar"], ["Account"]]; return { menus: items.map((path, ref) => ({ path, ref, on: true, ...(path.length === 1 && { more: true }), ...(/Sidebar/.test(path[1]) && { char: "S", with: 4 }), ...(path[1] === w.as && { mark: "✓" }) })), cut: false, ms: 5 };
    case "keys": if (o.keys === "escape") w.menu = null; return { at: now() }; case "type": b.typed = o.text; return { at: now() }; case "load": return load(o); case "steps": return steps(o);
    case "links": return { links: [{ name: "Donate", url: b.url + "donate" }, { name: "Elsewhere", url: "https://example.org/x" }, { name: "Hidden", url: b.url + "private/x" }, { name: "About us", url: b.url + "about" }], cookies: true };
    default: return { error: `unknown order ${o.do}` };
  }
}
let line = Promise.resolve(); readline.createInterface({ input: process.stdin }).on("line", (l) => { const o = JSON.parse(l); line = line.then(async () => console.log(JSON.stringify({ ...(await take(o)), n: o.n }))); }).on("close", () => process.exit(0));
