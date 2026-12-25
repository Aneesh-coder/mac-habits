"use strict";
/* How late is a page in Safari? Opens pages, looks from the order until nothing changes any more, and writes one line for each into pages-results/pages.jsonl.
   node explore/pages.js [own | public] [--seed 7] [--minutes 11] [--this-mac-is-only-for-tests]
   The driver (atlas/Page.swift) looks and clicks, plan.js says what is opened, times.js makes the times. */
const fs = require("node:fs"), path = require("node:path");
const { Driver, ownWords } = require("../atlas/walk.js"), { veil, find, shape } = require("../atlas/shape.js"), { never } = require("../atlas/places.js");
const { OWN, PUBLIC, VISITS, chance, mixed, label, link } = require("./plan.js"), { times, landed, letters, round, plain } = require("./times.js"), robots = require("./robots.js"), { more } = require("./names.js");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), SAFARI = "com.apple.Safari", four = (n) => String(n).padStart(4, "0");
// Pages that want to know who is there, or that let nobody in. Then the site is left alone from there on.
const SHUT = /just a moment|attention required|access denied|are you (?:a )?(?:human|robot)|verify you are|captcha|unusual traffic|403 forbidden|too many requests/i;

class Pages {
  /** command: how the driver is started. server: web/pages.js, already listening at `home`. now: this program's clock, the server's one, too. */
  constructor({ command, folder, server, home, seed = 1, hide = (v) => v, now = () => performance.now(), stop = Infinity, say = () => {}, get = fetch, pause = 1, quiet = 700, loose = 3000 }) {
    Object.assign(this, { command, folder, server, home, seed, hide, now, stop, say, get, pause, quiet, loose, rand: chance(seed), n: 0, id: 0, hung: 0, failed: 0, places: {}, run: { form: 1, tool: "mac-habits pages", seed, notes: [], lines: 0, finished: false } });
    fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, "pages.jsonl"), "");
  }
  save() { fs.writeFileSync(path.join(this.folder, "run.json"), JSON.stringify(this.hide(this.run), null, 1)); }
  note(why) { this.say(why); this.run.notes.push(why); this.save(); }
  write(line) { this.run.lines++; const { os, arch } = this.run.mac ?? {}; fs.appendFileSync(path.join(this.folder, "pages.jsonl"), JSON.stringify(this.hide({ form: 1, what: "page", app: SAFARI, os, arch, seed: this.seed, n: ++this.n, ...line })) + "\n"); }
  async ask(order, spare) { const got = await this.driver.ask(order, spare); if (got.error) throw Error(`${order.do}: ${got.error}`); return got; }

  /** How far the driver's clock is before this one: the question that was answered fastest says it best. */
  async clocks() {
    let best = Infinity; for (let i = 0; i < 15; i++) { const t = this.now(), { at } = await this.ask({ do: "clock" }), took = this.now() - t; if (took < best) { best = took; this.ahead = at - (t + took / 2); } }
    this.run.clock = { within: Math.round(best * 50) / 100 };
  }
  async begin() {
    this.driver?.end(); this.driver = new Driver(this.command); const hello = await this.driver.ask({ do: "hello", limit: 10_000 }); Object.assign(this.run, { mac: hello.mac, rights: hello.rights }); this.save();
    const screen = await this.driver.ask({ do: "screen" }); if (/isn't there for tests/.test(screen.error)) return "tests"; if (!hello.rights?.accessibility) { this.note("no right to read the tree and to click, so nothing could be measured"); return "rights"; }
    await this.clocks(); const url = `${this.home}/${this.next()}/start`, got = await this.ask({ do: "open", app: SAFARI, files: [url], limit: 25_000 }); this.pid = got.pid; this.run.safari = got.version;
    this.run.start ??= { window: round(got.window), tree: round(got.tree) }; const still = await this.ask({ do: "settle", roots: [{ pid: this.pid, of: "AXWindows" }], from: got.at, before: null, patience: 6000, limit: 15_000 }); this.run.start.still ??= round(still.still);
    // The first page often stays under a page that welcomes, or doesn't come at all. From here on addresses are typed.
    await this.front(); await this.keys("escape"); return "ready";
  }
  async all(what) {
    try {
      const went = await this.begin(); if (went !== "ready") return went;
      await (what === "public" ? this.public() : this.own()); this.run.finished = true; return "done";
    } finally { this.driver.end(); this.save(); }
  }
  next() { return four(++this.id); }
  async front() { const got = await this.ask({ do: "front", pid: this.pid }); if (!got.front) throw Error("Safari did not come to the front, so nothing was typed"); if (!got.was) await sleep(200); }
  keys(keys) { return this.ask({ do: "keys", keys }); }
  /** Types an address and takes away what Safari adds to it by itself. Return is left to the driver, because the time counts from there. */
  async address(url) { await this.front(); await this.keys("cmd+l"); await sleep(150 * this.pause); await this.ask({ do: "type", text: url, limit: 2000 + url.length * 40 }); await this.keys("forwarddelete"); await sleep(120 * this.pause); }
  load(more) { return this.ask({ do: "load", pid: this.pid, quiet: this.quiet, loose: this.loose, limit: 15_000, ...more }, 12_000); }
  /** The page that comes before the one that is measured. Gives back where its aim is, in the middle. */
  async before(kind, q, aim) {
    const n = this.next(), url = `${this.home}/${n}/${kind}?${new URLSearchParams(q)}`; await this.address(url); const raw = await this.load({ by: "return", want: `page ${n}`, aim: { id: `${aim}-${n}` } });
    const at = raw.events.filter((e) => e[1] === "aim" && Array.isArray(e[2])).at(-1)?.[2]; if (!at) throw Error(`the page before (${kind}) did not show its link`); return { n, url, place: [at[0] + at[2] / 2, at[1] + at[3] / 2] };
  }

  // MARK: The own pages
  async own() {
    for (let round = 1; !(round > this.rounds); round++) for (const one of mixed(OWN, this.rand)) {
      if (this.now() + 12_000 > this.stop) { this.note(`round ${round} was cut by the time`); return; }
      try { await this.one(one, round); this.failed = 0; } catch (error) { if (!(await this.trouble(Object.values(label(one)).filter(Boolean).join(", "), error))) return; }
    }
  }
  /** Something went wrong. Gives back whether it goes on. */
  async trouble(where, error) {
    this.note(`${where}: ${error.message}`); if (!this.driver.gone && ++this.failed < 6) return true; this.failed = 0; // six times in a row nothing went: Safari begins anew 
    if (++this.hung > 3) { this.note("it hung too often, so this was the end"); return false; }
    try { this.driver.end(); this.driver = new Driver(this.command); const { pid } = await this.driver.ask({ do: "who", app: SAFARI }); if (pid) await this.driver.ask({ do: "quit", pid, limit: 6000 }); return (await this.begin()) === "ready"; } catch (again) { this.note(`a new start: ${again.message}`); return false; }
  }
  async one(one, visit) {
    const { page, q, way, aim } = one; let { act } = one, n = this.next(), url = `/${n}/${page}`, order; const ask = new URLSearchParams(q).toString(); if (ask) url += "?" + ask;
    // Without a place from an earlier visit a click before the page is there has no aim. The first round then only looks.
    const known = this.places[`${page} ${aim}`]; if (act?.do === "click" && ["start", "url"].includes(act.after) && !known) act = null;
    if (way === "address") { this.server.forget(); await this.address(this.home + url); order = { by: "return" }; }
    else if (way === "open") { await this.front(); order = { by: "open", url: this.home + url }; }
    else if (way === "link" || way === "tab") { const was = await this.before("leads", { to: url, ...(way === "tab" && { tab: 1 }) }, "to"); order = { by: "click", place: was.place }; }
    else if (way === "inside") { const was = await this.before(page, q, aim); n = was.n; order = { by: "click", place: was.place, want: `part two of ${n}` }; }
    else { const was = await this.before(page, q, aim); n = was.n; url = was.url.slice(this.home.length); await this.before("light", {}, "go"); order = { by: "keys", keys: "cmd+[" }; }
    // What the page itself does later has to be waited for, so nothing is called still before.
    const late = q.late ?? (["late", "cover", "asleep"].includes(page) ? 800 : 0);
    if (way !== "address") this.server.forget(); const raw = await this.load({ ...(one.blind && { blind: one.blind }), quiet: Math.max(this.quiet, late ? late + 500 * Math.min(1, this.quiet / 500) : 0), want: `page ${n}`, ...order, aim: { id: `${aim}-${n}` }, ...(act && { act: { n: 12, every: 40, ...act, ...(["start", "url"].includes(act.after) && known && { place: known }) } }) });
    await sleep(120 * this.pause); // The page's last word is on its way.
    // "Nobody" is only said when the page had time enough to tell: a busy one says it late.
    if (act?.do === "click" && raw.acted.click) for (let i = 0; i < 30 && landed(this.server.log.map((l) => ({ ...l, at: l.at + this.ahead })), n, raw.at + raw.acted.click[0], aim).got === "nobody"; i++) await sleep(50 * this.pause);
    const log = this.server.log.map((l) => ({ ...l, at: l.at + this.ahead })), said = (what) => round(log.find((l) => l.n === n && l.what === what)?.at - raw.at), title = page === "changes" ? undefined : n;
    const seen = times(raw, { ...(way !== "inside" && { url: this.home + url }), title }), places = raw.events.filter((e) => e[1] === "aim" && Array.isArray(e[2])).map((e) => e[2]); if (places[0]) this.places[`${page} ${aim}`] = [places[0][0] + places[0][2] / 2, places[0][1] + places[0][3] / 2];
    const { page: name, act: did } = label({ ...one, act }), line = { set: "own", page: name, way, act: did, visit, ms: seen.ms, server: { asked: said("asked"), answered: said("answered"), read: said("read"), loaded: said("loaded"), late: said("late") ?? said("changed") ?? said("focused") }, while: seen.while, titles: seen.titles, parts: seen.parts, moved: places.length > 1, look: seen.look };
    if (seen.silent) line.silent = seen.silent; if (!raw.arrived) line.never = true; if (one.blind) { line.blind = one.blind; for (const k of ["ms", "while", "titles", "parts", "moved"]) delete line[k]; line.ms = {}; line.while = {}; }
    if (act?.do === "click") line.click = this.clicked(raw, log, n, aim); if (act?.do === "letters") line.letters = this.written(raw, log, n);
    this.write(line); if (way === "tab" || way === "open") await this.shut();
  }
  /** Closes the tab that came. If it was the only one, the window is gone with it, and Safari gets a new one. */
  async shut() {
    await this.keys("cmd+w"); await sleep(400 * this.pause); const { windows = [] } = await this.ask({ do: "screen" }); if (windows.some((w) => w.pid === this.pid && w.layer === 0 && w.size[0] > 300)) return;
    await this.ask({ do: "open", app: SAFARI, files: [`${this.home}/${this.next()}/start`], limit: 10_000 }); await sleep(1500 * this.pause);
  }
  clicked(raw, log, n, aim) { const [down] = raw.acted.click ?? []; if (down === undefined) return { got: "not clicked, it was never seen" }; return { at: round(down), ...(raw.acted.under && { under: raw.acted.under }), ...landed(log, n, raw.at + down, aim) }; }
  written(raw, log, n) {
    const sent = raw.acted.letters; if (!sent) return { sent: 0 }; const values = {}; for (const l of log) if (l.what === "typed") values[l.value[0]] = l.value[1];
    return { at: round(sent[0]), every: Math.round((sent.at(-1) - sent[0]) / (sent.length - 1) * 10) / 10, ...letters(sent.length, values, raw.events.filter((e) => e[1] === "field" && e[0] > sent[0]).at(-1)?.[2]) };
  }

  // MARK: Public pages
  async public() {
    const sites = []; for (const url of mixed(this.list ?? PUBLIC, this.rand)) {
      const rules = await robots.read(new URL(url).origin, this.get); if (rules.error) { this.note(`${url} is left out, ${rules.error}`); continue; }
      if (!robots.allowed(rules, url)) { this.note(`${url} is left out, robots.txt doesn't allow it`); continue; } if (rules.delay > 60) { this.note(`${url} is left out, it wants ${rules.delay} s between two visits`); continue; }
      sites.push({ url, rules, last: -Infinity });
    }
    for (const [i, visit] of VISITS.entries()) for (const site of sites) {
      if (site.shut) continue; const calm = Math.max(45_000, site.rules.delay * 1000) * this.pause, wait = site.last + calm - this.now(); if (this.now() + Math.max(0, wait) + 25_000 > this.stop) { this.note(`${site.url}: no time for visit ${i + 1}`); continue; }
      if (wait > 0) await sleep(wait); try { await this.visit(site, visit, i + 1); this.failed = 0; } catch (error) { if (!(await this.trouble(site.url, error))) return; } site.last = this.now(); await sleep(1500 * this.pause);
    }
  }
  async visit(site, { act }, visit) {
    if (act && !site.link) act = undefined;
    // The page before has to be another one, or nobody can say when the new one is there.
    if (this.lastSite === site) await this.before("start", {}, "go"); this.lastSite = site; await this.address(site.url);
    const raw = await this.load({ by: "return", limit: 20_000, ...(site.link && { aim: { url: site.link.url } }), ...(act && { act: { ...act, only: true } }) }), clicked = raw.acted.click?.[0], one = { events: raw.events, before: raw.before };
    // After the click another page comes. What belongs to the first one ends there.
    if (clicked !== undefined) one.events = raw.events.filter((e) => e[0] <= clicked + 50); const urls = raw.events.filter((e) => e[1] === "url" && e[2]), first = urls.find((e) => clicked === undefined || e[0] <= clicked)?.[2];
    const seen = times({ ...raw, ...one, stands: raw.stands && clicked === undefined }, { url: clicked === undefined ? urls.at(-1)?.[2] : first }), name = new URL(site.url), line = { set: "public", page: name.host + name.pathname.replace(/\/$/, ""), way: "address", act: act ? label({ page: "", act }).act : "", visit, ms: seen.ms, while: seen.while, titles: seen.titles, parts: seen.parts, look: seen.look };
    if (urls.length > 1 && clicked === undefined) line.addresses = urls.length; if (seen.silent) line.silent = seen.silent; if (!raw.arrived) line.never = true;
    if (clicked !== undefined) { const to = urls.find((e) => e[0] > clicked && plain(e[2]) !== plain(first)), aimed = to && plain(to[2]) === plain(site.link.url), began = raw.events.some((e) => e[0] > clicked && e[1] === "button" && e[2] === "stop");
      line.click = { at: round(clicked), under: raw.acted.under, got: aimed ? "the aim" : to ? "another page than the link says" : began ? "something began to load, no new address in time" : "nobody saw it", did: aimed ? true : to || began ? null : false, ...(to && { ms: round(to[0] - clicked) }) }; }
    // Something lay over the link, perhaps a question about cookies. Then nothing is clicked, because nobody knows what it would agree to.
    else if (raw.acted.held) line.click = { got: "not clicked, something lay over it", under: raw.acted.under };
    if (raw.events.some((e) => e[1] === "title" && SHUT.test(e[2]))) { site.shut = true; line.shut = true; this.note(`${site.url} wants to know who is there, so it was left alone`); }
    // Only now, because reading everything takes time: is there a question about cookies, and which link may the next visit click? No words of the page are kept but the name of that link.
    else if (!site.link) { let got = {}; try { got = await this.ask({ do: "links", pid: this.pid, limit: 5000 }); line.question = !!got.cookies; } catch (error) { this.note(`${site.url}: ${error.message}`); } // the times of the visit are kept all the same
      site.link = link(got.links ?? [], site.url, { allowed: (to) => robots.allowed(site.rules, to), never: (words) => never(words) || more(words) }); if (!site.link) this.note(`${site.url}: no link that may be clicked`); }
    if (site.link) line.link = site.link.name; this.write(line);
  }
}
async function main() {
  const words = process.argv.slice(2), after = (name, usual) => { const i = words.indexOf(name); return i < 0 ? usual : Number(words[i + 1]); }, what = words[0] === "public" ? "public" : "own", folder = path.join(__dirname, "..", "pages-results");
  fs.rmSync(folder, { recursive: true, force: true }); const server = require("../web/pages.js").serve(); await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const seed = after("--seed", 0) || Math.floor(Math.random() * 1e6) + 1, pages = new Pages({ command: [path.join(__dirname, "..", "atlas", "driver"), ...words.filter((w) => w === "--this-mac-is-only-for-tests")], folder, server, home: `http://127.0.0.1:${server.address().port}`, seed, hide: veil(ownWords()), stop: performance.now() + after("--minutes", 11) * 60_000, say: (line) => console.error(line) });
  Object.assign(pages.run, { set: what, at: new Date().toISOString() }); for (const type of ["SIGINT", "SIGTERM"]) process.on(type, () => { pages.note("was ended from outside"); pages.driver?.end(); process.exit(130); }); process.on("exit", () => pages.driver?.end());
  let went; try { went = await pages.all(what); } catch (error) { pages.note(`the end: ${error.message}`); }
  if (went === "tests") console.error("This clicks and types. It runs only on a machine that is there for tests."); server.closeAllConnections(); server.close(); process.exit(went === "tests" ? 2 : 0);
}
module.exports = { Pages };
if (require.main === module) main();
