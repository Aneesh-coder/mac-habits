"use strict";
/* Goes through the places of the plan, brings each into its states, and writes down what is there.
   node atlas/walk.js [part, names, or all] [--this-mac-is-only-for-tests]
   Writes into atlas-results/ and overwrites the last run there: run.json (what was visited and what went wrong), states/*.json, pictures/*.jpg. index.js makes the index from that.
   The driver (Swift) is the hand and the eye. If it hangs, it is ended and a new one goes on with the next place. */
const { spawn, execFileSync } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), readline = require("node:readline");
const { chosen, split, never, PARTS, WAYS_ON } = require("./places.js"), { shape, find, fits, menuList, findItem, difference, veil, asks, GREETS } = require("./shape.js"), tries = require("./tries.js"), examples = require("./examples.js");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), round = (v) => (typeof v === "number" ? Math.round(v) : null);
class Hung extends Error {} // the driver, or the app that it asked
class Missed extends Error {} // a step found nothing to act on

/** One driver, one question at a time. A question without an answer ends it. */
class Driver {
  constructor(command) {
    this.waiting = new Map(); this.n = 0; this.child = spawn(command[0], command.slice(1), { stdio: ["pipe", "pipe", "inherit"] });
    const gone = (why) => { this.gone = why; for (const { no, timer } of this.waiting.values()) { clearTimeout(timer); no(new Hung(why)); } this.waiting.clear(); };
    this.child.on("error", (error) => gone(`did not start (${error.code ?? "error"})`)); this.child.on("exit", (code, signal) => gone(this.gone ?? `ended by itself (${signal ?? "code " + code})`)); this.child.stdin.on("error", () => {});
    readline.createInterface({ input: this.child.stdout }).on("line", (line) => { let got; try { got = JSON.parse(line); } catch { return; } const one = this.waiting.get(got.n); if (!one) return; clearTimeout(one.timer); this.waiting.delete(got.n); one.ok(got); });
  }
  /** `spare`: so many ms more than the order itself may take. */
  ask(order, spare = 8000) {
    if (this.gone) return Promise.reject(new Hung(this.gone));
    const n = ++this.n, limit = (order.limit ?? 3000) + spare;
    return new Promise((ok, no) => { this.waiting.set(n, { ok, no, timer: setTimeout(() => this.end(`"${order.do}" had no answer after ${Math.round(limit / 1000)} s`), limit) }); this.child.stdin.write(JSON.stringify({ n, ...order }) + "\n"); });
  }
  end(why = "ended") { this.gone = this.gone ?? why; this.child.kill("SIGKILL"); }
}

// Whose windows ask something in the middle of everything.
const QUESTIONS = /^(?:UserNotificationCenter|CoreServicesUIAgent|CoreLocationAgent|SecurityAgent|universalAccessAuthWarn|Problem Reporter)$/;
const ACTS = new Set(["keys", "type", "menu", "press", "click", "right", "twice", "open", "url"]);
const fileName = (...words) => words.join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** A state as text: every element, menu and try on a line of its own. */
const text = (what) => "{\n" + Object.entries(what).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${JSON.stringify(k)}: ` + (Array.isArray(v) && v.length && typeof v[0] === "object" ? "[\n" + v.map((one) => "  " + JSON.stringify(one)).join(",\n") + "\n ]" : JSON.stringify(v))).join(",\n") + "\n}\n";
/** What is new in the menus: by their path, whether they can be used and whether they are ticked. */
function menuNews(before, after) {
  const key = (m) => m.path.join(" > "), old = new Map(before.map((m) => [key(m), m])), now = new Map(after.map((m) => [key(m), m]));
  const out = { came: after.filter((m) => !old.has(key(m))).map(key), went: before.filter((m) => !now.has(key(m))).map(key), on: [], off: [], marks: [] };
  for (const [k, m] of now) { const was = old.get(k); if (!was) continue; if (!!was.off !== !!m.off) out[m.off ? "off" : "on"].push(k); if ((was.mark ?? "") !== (m.mark ?? "")) out.marks.push([k, was.mark ?? "", m.mark ?? ""]); }
  return out;
}

class Walk {
  /** command: how the driver is started. words: what $files, $home and $page stand for. page: the server of the own page, which knows what arrived there. */
  constructor({ command, folder, words = {}, page = null, hide = (v) => v, now = () => performance.now(), stop = Infinity, find: patience = 4000, say = () => {} }) {
    Object.assign(this, { command, folder, words, page, hide, now, stop, patience, say, run: { form: 1, tool: "mac-habits atlas", places: [], notes: [], finished: false }, baseline: null });
    for (const name of ["states", "pictures"]) fs.mkdirSync(path.join(folder, name), { recursive: true });
  }
  save() { fs.writeFileSync(path.join(this.folder, "run.json"), JSON.stringify(this.hide(this.run), null, 1)); }
  note(where, why) { this.say(`${where}: ${why}`); (this.place?.record.notes ?? this.run.notes).push(where === this.place?.name ? why : `${where}: ${why}`); this.save(); }
  ask(order, spare) { return this.driver.ask(order, spare); }
  fill(words) { return words.replace(/\$(files|home|page)/g, (_, name) => this.words[name] ?? ""); }

  async begin() {
    this.driver?.end(); this.driver = new Driver(this.command);
    const hello = await this.ask({ do: "hello", limit: 10_000 }); if (hello.mac) Object.assign(this.run, { mac: hello.mac, rights: hello.rights });
    return hello;
  }
  /** Everything that was asked for. Gives back "tests" when this Mac isn't there for tests, "rights" when nothing can be read. */
  async all(places) { try { return await this.visits(places); } finally { this.driver.end(); this.save(); } }
  async visits(places) {
    this.save(); await this.begin();
    const screen = await this.ask({ do: "screen" }); if (/isn't there for tests/.test(screen.error)) return "tests";
    if (!this.run.rights?.accessibility) { this.note("rights", "no right to read the tree and to click, so nothing could be visited"); return "rights"; }
    this.baseline = new Set((screen.windows ?? []).map((w) => w.owner));
    for (const place of places) {
      if (this.now() + 20_000 > this.stop) { this.note(place.name, "not visited, the time for everything was over"); continue; }
      await this.visit(place);
    }
    this.run.finished = true; return "done";
  }

  // MARK: One place
  async visit(place) {
    const began = this.now(), record = { name: place.name, app: place.app, look: place.look || undefined, states: [], notes: [] }; this.run.places.push(record);
    this.place = { ...place, record, end: Math.min(this.stop, began + place.limit * 1000), done: new Set(), n: 0, before: null, menus: null }; this.say(place.name); this.save();
    try { await this.inside(); } catch (error) {
      if (!(error instanceof Hung)) this.note(place.name, `left, a fault of the tool: ${error.message}`);
      else {
        this.note(place.name, `left, because ${this.place.at ? `at "${this.place.at}" ` : ""}the driver ${error.message}`);
        try { await this.begin(); } catch (again) { this.note(place.name, `a new driver: ${again.message}`); }
      }
    }
    for (const state of place.states) if (!record.states.some((s) => s.name === state.name) && !record.notes.some((n) => n.startsWith(state.name + ":"))) (record.missing ??= []).push(state.name);
    try { await this.leave(); } catch (error) { this.note(place.name, `leaving it: ${error.message}`); try { await this.begin(); } catch { /* said at the next place */ } }
    record.seconds = Math.round((this.now() - began) / 100) / 10; this.place = null; this.save();
  }
  left() { return this.place.end - this.now(); }
  async inside() {
    const { place } = this;
    if (place.bars) place.roots = await this.bars();
    else {
      let opened;
      if (!place.there) {
        opened = await this.ask({ do: "open", app: place.app, files: (place.files ?? []).map((f) => this.fill(f)), limit: Math.min(20_000, Math.max(3000, this.left())) }); if (opened.error) return this.note(place.name, opened.error);
        place.record.version = opened.version; place.pid = opened.pid;
      }
      if (place.there || place.shows) { for (const end = this.now() + 5000; ; await sleep(200)) { place.pid = (await this.ask({ do: "who", app: place.shows ?? place.app })).pid; if (place.pid || this.now() > end) break; } if (!place.pid) return this.note(place.name, "not running"); }
      place.roots = [{ pid: place.pid, of: place.of ?? "AXWindows" }];
      if (opened) {
        const still = await this.settle({ from: opened.at, before: null, patience: 6000, limit: 10_000 });
        place.record.opened = { window: round(opened.window), tree: round(opened.tree), still: round(still.still), look: round(still.look) };
        if (!place.over) await this.front(); if (!place.first && !place.over && !place.look && (await this.welcome()) === "leave") return;
      }
    }
    for (const state of place.states) {
      if (this.left() < 4000) { this.note(place.name, `its time was over before "${state.name}"`); break; }
      place.at = state.name; const went = await this.state(state); if (went === "leave") break;
    }
  }
  /** Leaves it as it was: closes what is open and ends the app, but not what always runs. */
  async leave() {
    const { place } = this, keep = place.there || place.bars; this.place.at = "leaving";
    for (const step of place.after ?? []) await this.step(step);
    if (place.app === "com.apple.finder") { if (await this.front()) await this.ask({ do: "keys", keys: "cmd+alt+w" }); return; }
    if (keep) return;
    // After a place that hung the number may be missing, so macOS is asked.
    const pid = (await this.ask({ do: "who", app: place.app })).pid; if (pid) { const got = await this.ask({ do: "quit", pid, limit: 6000 }); if (!got.gone) this.note(place.name, "could not be ended"); }
  }
  /** Gives back whether keys would go to this place. */
  async front() { if (this.place.over || !this.place.pid) return true; const got = await this.ask({ do: "front", pid: this.place.pid }); if (!got.front) this.note(this.place.name, "did not come to the front"); else if (!got.was) await sleep(150); return !!got.front; }
  async bars() { const { bars = [] } = await this.ask({ do: "bars", limit: 8000 }); return bars.map((b) => ({ pid: b.pid, of: "AXExtrasMenuBar" })); }
  settle(more) { return this.ask({ do: "settle", roots: this.roots(), limit: 8000, ...more }); }
  roots(menus = false) { return [...this.place.roots, ...(this.place.asking ?? []).map((pid) => ({ pid, of: "AXWindows" })), ...(menus ? [{ of: "menus" }] : [])]; }
  async look(roots = this.roots()) { const got = await this.ask({ do: "read", roots, limit: 6000 }); return { ...shape(got.elements ?? []), cut: got.cut ?? null, ms: got.ms }; }
  /** What lies on the screen that wasn't there before the first place, and whether somebody asks something. */
  async others() {
    const { windows = [] } = await this.ask({ do: "screen" }), mine = this.place.pid, news = windows.filter((w) => w.pid !== mine && !this.baseline.has(w.owner) && w.size[0] > 60 && w.size[1] > 40);
    this.place.asking = [...new Set(news.filter((w) => QUESTIONS.test(w.owner)).map((w) => w.pid))]; return { windows: news, owners: [...new Set(news.map((w) => w.owner))] };
  }

  /** The pages that an app shows only once. Each is written down like a state, then the most private way on is taken. */
  async welcome() {
    for (let i = 0; i < 4 && this.left() > 15_000; i++) {
      await this.others(); const seen = await this.look(), ways = this.waysOn(seen.elements); if (!ways) return;
      const state = { name: `welcome ${i + 1}`, do: [], tries: false }; if ((await this.state(state)) === "leave") return "leave";
      const { elements } = await this.look(), button = this.waysOn(elements); if (!button) return;
      const mark = (await this.ask({ do: "mark", roots: this.roots() })).mark, got = await this.ask({ do: "press", ref: button.ref }); this.note(this.place.name, `a page that welcomes was passed with "${button.name}"`);
      await this.settle({ from: got.at, before: mark, patience: 3000 });
    }
  }
  /** Is there a button that leads on? In an ordinary window "Close" and "Done" and "Continue" can be anything, so there it needs a page that welcomes. */
  waysOn(all) {
    const inFront = (e) => { for (let up = e.in; up !== null; up = all[up].in) if (["AXSheet"].includes(all[up].role) || all[up].modal || /Dialog$/.test(all[up].sub ?? "")) return true; return false; };
    const greets = all.some((e) => GREETS.test(e.name));
    for (const name of WAYS_ON) { const button = find(all, { role: "AXButton", name }).find((e) => !e.off && e.from !== "kind" && (inFront(e) || greets)); if (button) return button; } // "kind": the red button of the window itself
    return null;
  }

  // MARK: Steps
  /** Looks for an element until it is there. */
  async locate(want, menus) {
    const roots = want.bars ? await this.bars() : want.of === "menus" ? [{ of: "menus" }] : want.app ? [{ pid: (await this.ask({ do: "who", app: want.app })).pid, of: want.of ?? (want.app === "com.apple.dock" ? "AXChildren" : "AXWindows") }] : null, end = this.now() + Math.min(this.patience, Math.max(500, this.left() - 3000));
    for (;;) {
      const { elements } = await this.look(roots ?? this.roots(menus)), found = find(elements, want)[want.nth ?? 0]; if (found) return found;
      if (this.now() > end) throw new Missed(`no ${want.role instanceof RegExp || !want.role ? "element" : want.role} called ${want.name ?? want.id ?? "so"}`); await sleep(200);
    }
  }
  /** Does one step. `ready` is called right before something is touched. Gives back when it happened on the driver's clock and what was done, in words a program can read again. */
  async step([what, ...more], ready = async () => {}) {
    const checked = (got) => { if (got.error) throw new Missed(got.error); return got; };
    if (what === "wait") { await sleep(more[0]); return {}; }
    if (what === "front") { await this.front(); return {}; }
    // A key goes to whoever is in front. If that is somebody else, none is sent: a Return could answer a question of another program.
    if (["keys", "type", "menu"].includes(what) && !(await this.front()) && what !== "menu") throw new Missed("it was not in front, so no key was sent");
    if (["keys", "type", "url", "open"].includes(what)) await ready();
    if (what === "keys") return { ...checked(await this.ask({ do: "keys", keys: more[0] })), how: { keys: more[0] } };
    if (what === "type") { const words = this.fill(more[0]); return { ...checked(await this.ask({ do: "type", text: words, limit: 2000 + words.length * 60 })), how: { type: more[0] } }; }
    if (what === "url") return { ...checked(await this.ask({ do: "url", url: this.fill(more[0]) })), how: { url: more[0] } };
    if (what === "open") { const got = checked(await this.ask({ do: "open", app: this.place.app, files: more.map((f) => this.fill(f)), limit: 6000 })); return { at: got.at, how: { open: more } }; }
    if (what === "menu") {
      const { menus = [] } = await this.ask({ do: "menus", pid: this.place.pid, limit: 5000 }), item = findItem(menuList(menus), more);
      if (!item) throw new Missed(`no menu item ${more.map((m) => m.source ?? m).join(" > ")}`); if (item.off) throw new Missed(`the menu item ${item.path.join(" > ")} is gray`);
      if (never(item.path.at(-1), "AXMenuItem")) throw new Missed(`${item.path.at(-1)} is never pressed`);
      await ready(); return { ...checked(await this.ask({ do: "choose", ref: item.ref })), how: { menu: item.path } };
    }
    const e = await this.locate(more[0], what !== "right"); if (never(e.name, e.role)) throw new Missed(`${e.name} is never pressed`); if (e.off) throw new Missed(`${e.name} is gray`);
    await ready(); const got = checked(await this.ask(what === "press" ? { do: "press", ref: e.ref } : { do: "click", ref: e.ref, right: what === "right", twice: what === "twice" }));
    return { at: got.at, how: { [what]: { role: e.role, name: e.name, ...(e.id && { id: e.id }) }, ...(got.under && got.under !== "itself" && { under: got.under }), ...(got.code && got.code !== "done" && { answer: got.code }) } };
  }
  /** Several steps and the look afterwards. The time counts from the last thing that was done; a pause at the end only means that it is looked at for at least so long. */
  async act(steps, menus) {
    const how = [], acts = steps.map(([what]) => ACTS.has(what)), last = acts.lastIndexOf(true); let from, before = null, why = null;
    try {
      for (const [i, step] of steps.entries()) {
        if (i > last) break;
        const got = await this.step(step, i === last ? async () => { before = (await this.ask({ do: "mark", roots: this.roots(menus) })).mark; } : undefined); if (got.how) how.push(got.how); if (got.at) from = got.at;
      }
    } catch (error) { if (!(error instanceof Missed)) throw error; why = error.message; }
    const least = steps.slice(last + 1).reduce((n, [what, ms]) => n + (what === "wait" ? ms : 0), 0), ms = Math.min(8000, Math.max(1500, this.left() - 1500));
    const seen = await this.ask({ do: "settle", roots: this.roots(menus), ...(from !== undefined && { from }), before, least, patience: from === undefined ? 0 : least + 1500, limit: ms });
    return { how, why, ms: how.length ? { first: round(seen.first), still: round(seen.still), look: round(seen.look) } : { look: round(seen.look) } };
  }

  // MARK: One state
  async state(state) {
    const { place } = this, { record } = place, notes = [];
    let went = await this.act(state.do, state.menus), other = await this.others(), seen = await this.look(this.roots(state.menus)), tried = went.how;
    const there = () => !state.need || find(seen.elements, state.need).length > 0;
    if (state.or && (went.why || !there())) { if (went.why) notes.push(went.why); went = await this.act(state.or, state.menus); tried = [...tried, ...went.how]; other = await this.others(); seen = await this.look(this.roots(state.menus)); notes.push("the first way didn't lead there, the second was tried"); }
    if (went.why) notes.push(went.why);
    // Nothing could be done at all: it still looks as before.
    if (went.why && !tried.length) { this.note(place.name, `${state.name}: not reached, ${went.why}`); return place.n ? "next" : "leave"; }
    const reached = !went.why && there(), name = fileName(place.name, String(++place.n).padStart(2, "0"), state.name), { elements, counts } = seen;
    const wants = asks(elements, other.windows, { own: place.own });
    const file = { form: 1, tool: "mac-habits atlas", mac: this.run.mac, place: place.name, app: place.app, version: record.version, state: state.name, reached, how: tried, ms: { ...(place.n === 1 && record.opened && { opened: record.opened }), ...went.ms, read: round(seen.ms) } };
    if (wants) file.asks = wants; if (other.owners.length) file.others = other.owners; if (seen.cut) { file.cut = seen.cut; notes.push(`not everything was read (${seen.cut === "time" ? "it took too long" : "too many elements"})`); }
    if (went.ms.still === null) notes.push("never stood still while it was looked at");
    file.windows = elements.filter((e) => ["AXWindow", "AXSheet", "AXMenu", "AXDialog"].includes(e.role) && (e.in === null || e.role !== "AXMenu")).map(({ i, role, sub, name: title, at, size, focused, modal }) => ({ i, role, sub, name: title, at, size, focused, modal }));
    file.counts = counts; file.elements = elements;
    if (place.before) { const { numbers, moved, ...lists } = difference(place.before.elements, elements); file.news = { since: place.before.name, ...numbers }; Object.assign(file, lists); }
    if (!place.over && place.pid && !place.slowMenus && this.left() > 3000) {
      const got = await this.ask({ do: "menus", pid: place.pid, apple: !!place.apple, limit: 5000 }), list = menuList(got.menus ?? []).map(({ ref, ...m }) => m);
      if (place.menus) file.menuNews = menuNews(place.menus, list); else file.menus = list; place.menus = list; if (got.cut) notes.push("not all menus were read"); if (got.ms > 2000) place.slowMenus = true;
    }
    if (state.picture !== false) { const got = await this.ask({ do: "picture", file: path.join(this.folder, "pictures", name + ".jpg"), place: this.frame(elements, state), wide: 900, limit: 5000 }); if (got.error) notes.push(`no picture: ${got.error}`); else file.picture = name + ".jpg"; }
    if (notes.length) file.notes = notes;
    const write = () => fs.writeFileSync(path.join(this.folder, "states", name + ".json"), text(this.hide({ ...file, elements: file.elements.map(({ ref, ...e }) => e) })));
    write(); record.states.push({ name: state.name, file: name + ".json", ...(reached ? {} : { reached: false }) }); place.before = { name: state.name, elements }; this.save();
    // Escape says no. Otherwise the question would lie over the places that follow.
    if (wants) { this.note(place.name, `${state.name}: ${wants}, so it was left`); await this.ask({ do: "keys", keys: "escape" }); return place.each ? "next" : "leave"; }
    // Without a window there is nothing that the later states could begin with.
    if (!reached && place.n === 1 && !elements.length) { this.note(place.name, "nothing of it is in the tree"); return "leave"; }
    if (state.tries !== false && !place.look && !place.first && reached) { const did = await this.tries(elements); if (did.length) { file.tries = did; write(); } }
    if (place.asking?.length) await this.wayOut();
    return "next";
  }
  /** Somebody's question lies over everything: it is in the file, now it goes. */
  async wayOut() { const { elements } = await this.look(this.place.asking.map((pid) => ({ pid, of: "AXWindows" }))), button = WAYS_ON.map((name) => find(elements, { role: "AXButton", name })[0]).find(Boolean); if (button) { await this.ask({ do: "press", ref: button.ref }); this.note(this.place.name, `a question of macOS came and was answered with "${button.name}"`); await sleep(400); } }
  /** What the picture shows: the app's own windows and menus with a small edge, or the whole screen when it lies over the others. */
  frame(elements, state) {
    const boxes = this.place.over ? [] : elements.filter((e) => (e.in === null || e.role === "AXMenu") && e.at && e.size?.[0] > 20 && e.size[1] > 20).map((e) => [e.at[0], e.at[1], e.at[0] + e.size[0], e.at[1] + e.size[1]]); if (!boxes.length || state.menus) return undefined;
    const x = Math.max(0, Math.min(...boxes.map((b) => b[0])) - 10), y = Math.max(0, Math.min(...boxes.map((b) => b[1])) - 10); return [x, y, Math.max(...boxes.map((b) => b[2])) + 10 - x, Math.max(...boxes.map((b) => b[3])) + 10 - y];
  }

  // MARK: Tries
  async tries(elements) {
    const { place } = this, out = [];
    for (const one of tries.choose(elements, { own: place.own, done: place.done })) {
      // The states that are still to come need their time, too.
      const later = place.states.length - place.record.states.filter((s) => !s.name.startsWith("welcome")).length; if (this.left() < later * 6000 + 6000) { this.note(place.name, "no time for the rest of the tries"); break; }
      const entry = { kind: one.kind, i: one.e.i, role: one.e.role, name: one.e.name, tried: [] }; out.push(entry); let stop = false;
      for (const action of [null, "AXPress"]) {
        const all = (await this.look()).elements, e = tries.nearest(all, one.e), watch = one.watch === one.e ? e : tries.nearest(all, one.watch) ?? (e && tries.stepped(e, all)); if (!e) { entry.tried.push({ how: action ?? "click", did: "not tried", why: "not found again" }); stop = true; break; }
        if (action && !e.does?.includes(action)) { entry.tried.push({ how: action, did: "not offered" }); continue; }
        if (place.own) this.page.told.length = 0;
        const got = await this.ask({ do: "try", ref: e.ref, ...(watch && { watch: watch.ref }), ...(action && { action }), menu: one.menu, limit: 1500 }, 10_000), line = tries.line(action ?? "click", got);
        await sleep(300); if (place.own && !one.menu) line.told = [...this.page.told]; entry.tried.push(line);
        const after = (await this.look(this.roots(one.menu))).elements; if (!action) entry.again = tries.again(after, one.e);
        if (one.menu) { entry.items ??= after.filter((o) => o.role === "AXMenuItem" && o.name).slice(0, 30).map((o) => o.name); }
        if (line.did === "not tried") continue;
        if (!(await this.back(one, line, after))) { entry.back = "it did not go back as it was, so no more was tried here"; stop = true; break; }
      }
      if (stop && entry.back) break;
    }
    return out;
  }
  /** Puts it back as it was, and looks whether it is. */
  async back(one, line, after) {
    if (one.back === "escape") { if (line.did === "worked") await this.ask({ do: "keys", keys: "escape" }); await sleep(250); return !(await this.look([{ of: "menus" }])).elements.length; }
    if (line.did !== "worked") return true;
    const e = one.back === "again" ? one.e : one.back, found = tries.nearest(after, e); if (!found) return false;
    const got = await this.ask({ do: "click", ref: found.ref }); if (got.error) return false; await sleep(350);
    const now = tries.nearest((await this.look()).elements, one.watch); return !!now && JSON.stringify([now.value, now.open, !!now.chosen]) === JSON.stringify([one.watch.value, one.watch.open, !!one.watch.chosen]);
  }
}

/** The words that belong to this Mac and this person. They stand in no file. */
function ownWords(extra = []) {
  const ask = (command, ...args) => { try { return execFileSync(command, args, { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } }, { username, homedir } = os.userInfo(), board = ask("/usr/sbin/ioreg", "-rd1", "-c", "IOPlatformExpertDevice");
  const names = ["ComputerName", "LocalHostName", "HostName"].map((name) => ask("/usr/sbin/scutil", "--get", name));
  return [...extra, ["home", homedir], ["user", [ask("/usr/bin/id", "-F"), username]], ["this Mac", [...names, os.hostname(), os.hostname().replace(/\.local$/, "")]], ["serial number", /"IOPlatformSerialNumber" = "([^"]+)"/.exec(board)?.[1] ?? ""], ["number", /"IOPlatformUUID" = "([^"]+)"/.exec(board)?.[1] ?? ""]];
}
async function main() {
  const words = process.argv.slice(2), what = words.find((w) => !w.startsWith("--")) ?? "all", places = chosen(what), folder = path.join(__dirname, "..", "atlas-results");
  for (const name of ["states", "pictures", "run.json", "index.md"]) fs.rmSync(path.join(folder, name), { recursive: true, force: true });
  const files = path.join(fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "atlas-")), "Atlas files"); examples.make(files);
  const page = require("../web/atlas.js").serve(); await new Promise((ok) => page.listen(0, "127.0.0.1", ok));
  const seconds = places.reduce((n, p) => n + p.limit, 0), walk = new Walk({ command: [path.join(__dirname, "driver"), ...words.filter((w) => w === "--this-mac-is-only-for-tests")], folder, page, hide: veil(ownWords([["examples", [files, path.dirname(files)]]])), stop: performance.now() + (seconds + 60) * 1000,
    words: { files, home: os.homedir(), page: `http://127.0.0.1:${page.address().port}` }, say: (line) => console.error(line) });
  Object.assign(walk.run, { part: what, of: PARTS, at: new Date().toISOString() });
  for (const type of ["SIGINT", "SIGTERM"]) process.on(type, () => { walk.note("run", "was ended from outside"); walk.driver?.end(); process.exit(130); });
  process.on("exit", () => { walk.driver?.end(); fs.rmSync(path.dirname(files), { recursive: true, force: true }); });
  let went; try { went = await walk.all(places); } catch (error) { walk.note("driver", error.message); }
  if (went === "tests") console.error("This clicks, types and starts apps. It runs only on a machine that is there for tests.");
  page.closeAllConnections(); page.close(); process.exit(went === "tests" ? 2 : 0);
}
module.exports = { Walk, Driver, menuNews, text, fileName, ownWords };
if (require.main === module) main();
