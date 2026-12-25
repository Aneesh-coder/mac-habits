"use strict";
/* Goes through the atlas's places and states and takes harmless steps there, at three speeds: the screen before, the step, the screen after, how long it took, and whether what happened fits the name of the control.
   node explore/explore.js [part, names, or all] [--seed 7] [--this-mac-is-only-for-tests]
   Writes into tries-results/: tries.jsonl (one line a try), screens/<name>.json (each screen once), run.json. tries.js says what is tried, atlas/walk.js brings the apps into their states. */
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");
const { Walk, ownWords } = require("../atlas/walk.js"), { veil, menuList, difference, asks, flat } = require("../atlas/shape.js"), atlas = require("../atlas/tries.js"), { PLACES, split } = require("../atlas/places.js");
const { SPEEDS, WORDS, possible, choose, judge, key } = require("./tries.js"), { chance, mixed } = require("./plan.js");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), round = (v) => (typeof v === "number" ? Math.round(v) : null);

// What is only looked at, lies over other apps, or has no states of its own is left out. Every place gets more time than for the atlas, because here much more is done; System Settings and what asks for an account are never touched.
const WHERE = PLACES.filter((p) => !p.look && !p.over && !p.first && !p.bars && p.name !== "menus").map((p) => ({ ...p, limit: Math.min(300, p.limit + 60) })), PARTS = 6, MOST = 690;
function chosen(word = "all") { if (word === "all") return WHERE; if (/^\d+$/.test(word)) { const part = split(WHERE, PARTS, MOST)[+word - 1]; if (!part) throw Error(`there are ${PARTS} parts`); return part.places; } return word.split(",").map((name) => { const one = WHERE.find((p) => p.name === name.trim()); if (!one) throw Error(`no place is called "${name.trim()}". There are: ${WHERE.map((p) => p.name).join(", ")}`); return one; }); }

/** A screen, small: [role, kind, name, identifier, value, x, y, width, height, marks, holder] for each element. Marks: g gray, f has the cursor, c chosen, o open, s shut. */
const small = (all) => all.filter((e) => e.role !== "AXMenuItem").slice(0, 600).map((e) => [e.role, e.sub ?? "", (e.name ?? "").slice(0, 80), e.id ?? "", typeof e.value === "string" ? e.value.slice(0, 80) : e.value ?? null, ...(e.at ?? [null, null]), ...(e.size ?? [null, null]), (e.off ? "g" : "") + (e.focused ? "f" : "") + (e.chosen ? "c" : "") + (e.open === true ? "o" : e.open === false ? "s" : ""), e.in]);

class Explorer extends Walk {
  constructor(more) { super(more); this.seed = more.seed ?? 1; this.rand = chance(this.seed); this.count = 0; this.known = new Set(); Object.assign(this.run, { tool: "mac-habits tries", seed: this.seed, tries: 0 }); fs.mkdirSync(path.join(this.folder, "screens"), { recursive: true }); fs.writeFileSync(path.join(this.folder, "tries.jsonl"), ""); }
  state(state) { return super.state({ ...state, picture: false }); }
  screen(all) { const text = JSON.stringify(this.hide(small(all))), name = crypto.createHash("sha256").update(text).digest("hex").slice(0, 12); if (!this.known.has(name)) { this.known.add(name); fs.writeFileSync(path.join(this.folder, "screens", name + ".json"), text + "\n"); } return name; }
  async menus() { const { place } = this; if (place.slowMenus) return []; const got = await this.ask({ do: "menus", pid: place.pid, limit: 4000 }); if (got.ms > 2500) place.slowMenus = true; return menuList(got.menus ?? []); }
  /** All that is tried in one state. The states that come later get their share of the time. */
  async tries(elements) {
    const { place } = this, later = place.states.slice(place.states.findIndex((s) => s.name === place.at) + 1), open = later.filter((s) => s.tries !== false).length, until = this.now() + (this.left() - later.length * 6000 - 5000) / (open + 1);
    const list = choose(possible(elements, await this.menus(), { app: place.app, own: place.own }).filter((one) => one.kind !== "field" || !/^settings/.test(place.at)), this.rand, place.done); // what is typed into settings is saved at once
    for (const one of list) {
      for (const speed of mixed(Object.keys(SPEEDS), this.rand)) { if (this.now() + 5000 > until) return []; const went = await this.one(one, speed); if (went === "stop") return []; if (went === "next") break; }
      place.done.add(key(one));
    }
    return [];
  }
  /** Finds the elements of these steps in the newest reading, and puts the driver's numbers in. */
  steps(steps, all) { return steps.map(({ e, ...s }) => { if (!e) return s; const now = atlas.nearest(all, e); return now ? { ...s, ref: now.ref } : null; }); }
  async do(steps, all, watch, limit, menu) {
    const list = this.steps(steps, all); if (list.includes(null)) return { error: "not found again" }; const on = watch && atlas.nearest(all, watch);
    const got = await this.ask({ do: "steps", pid: this.place.pid, steps: list, roots: this.roots(), ...(on && { watch: on.ref }), ...(menu && { menu }), ...(this.place.own && { anyway: true }), limit: limit ?? 3500 }, 12_000); return got;
  }
  /** One try. Gives back "next" when this control has nothing more to give, "stop" when the state is no longer what it was. */
  async one(one, speed) {
    const { place } = this, s = SPEEDS[speed], calm = speed === "calm", before = (await this.look()).elements; if (!(await this.front())) return "stop";
    // As it is now, and not as it was when this was chosen. If it is something else by now, it isn't tried any more.
    if (one.watch) { const now = atlas.nearest(before, one.watch), as = (e) => JSON.stringify([e.open, !!e.chosen, one.two ? e.value : null]); if (!now || as(now) !== as(one.watch)) return "next"; one = { ...one, watch: now }; }
    const steps = one.steps(s, calm), went = await this.do(steps, before, one.watch, undefined, one.closes); if (went.error) { if (/lies over/.test(went.error)) this.note(place.name, `"${one.e.name}" was not clicked, ${went.error}`); return "next"; }
    const { elements: after } = await this.look(), open = one.closes || one.menu ? (await this.look([{ of: "menus" }])).elements.length > 0 : false, menus = one.menu ? await this.menus() : [];
    const said = judge(one, speed, went, before, after, { menus, open }); this.line(one, speed, steps, went, before, after, said);
    if (open) { await this.ask({ do: "keys", keys: "escape" }); await sleep(250); }
    // Something came that asks for an account, a password or an agreement, or a question lies over it: Escape, and no more here.
    const { windows } = await this.others(), wants = asks(after, windows, { own: place.own }), sheet = after.filter((e) => e.role === "AXSheet").length > before.filter((e) => e.role === "AXSheet").length;
    if (wants || sheet || place.asking?.length) { this.note(place.name, `"${one.e.name}": ${wants ?? "a question came"}, so it was left`); await this.ask({ do: "keys", keys: "escape" }); await sleep(400); return "stop"; }
    return (await this.back(one, speed, before, after, said)) ? undefined : "stop";
  }
  /** Puts it back as it was. What is put back at the calm speed is a try, too, and so is taking back what was typed. */
  async back(one, speed, before, after, said) {
    if (one.undo) return this.undo(one, speed, before, after);
    if (one.watch && !one.back) return true; // a row where none was chosen before
    const now = one.watch && atlas.nearest(after, one.watch), as = (e) => JSON.stringify([e?.value, e?.open, !!e?.chosen]); if (one.closes || (one.two && speed !== "calm" && (!one.watch || as(now) === as(one.watch))) || !one.back) return true;
    if (one.menu && !said.kept) { const items = await this.menus(), here = items.find((m) => m.path.at(-1) === one.does.back); if (!here || here.off) return true; }
    const went = await this.do(one.back, after, one.watch); if (went.error) return false; if (!one.watch || one.kind === "row") return true;
    const then = atlas.nearest((await this.look()).elements, one.watch); if (as(then) === as(one.watch)) return true; this.note(this.place.name, `"${one.e.name}" did not go back as it was`); return false;
  }
  async undo(one, speed, before, after) {
    const old = atlas.nearest(before, one.watch)?.value ?? "", step = [{ do: "keys", keys: "cmd+z" }]; let was = after, value = (all) => atlas.nearest(all, one.watch)?.value ?? "";
    for (let i = 0; i < 6 && value(was) !== old; i++) {
      if (!(await this.front())) return false; const went = await this.do(step, was, one.watch, 2500); if (went.error) return false; const { elements: now } = await this.look(), got = String(value(now)), kept = got.length < String(value(was)).length;
      if (i === 0) this.line({ ...one, kind: "undo", promise: "what was typed goes away" }, speed, step, went, was, now, { kept, ...(!kept && { why: "it is as long as before" }) }); was = now; if (!kept) break;
    }
    if (value(was) === old) return true;
    // Undo didn't take it all back. In a field that was empty everything in it is ours; elsewhere it stays, and it is said.
    // Everything is chosen and deleted only when the cursor is seen in this very field and nothing but our own letters stands in it. Anywhere else the same two keys would empty a list.
    if (!flat(old)) {
      await this.do([{ do: "click", e: one.e, hold: 40 }], was, one.watch); const all = (await this.look()).elements, here = atlas.nearest(all, one.watch), only = [...flat(value(all))].every((c) => WORDS.includes(c));
      if (here?.focused && only && all.filter((e) => e.focused && !["AXWindow", "AXSheet"].includes(e.role)).length === 1 && (await this.front())) { await this.do([{ do: "keys", keys: "cmd+a" }, { do: "keys", keys: "delete", after: 100 }], all, one.watch); if (!flat(value((await this.look()).elements))) return true; }
    }
    this.note(this.place.name, `the words in "${one.e.name}" could not be taken back`); return false;
  }
  line(one, speed, steps, went, before, after, said) {
    const { place } = this, { os: system, arch } = this.run.mac ?? {}, d = difference(before, after, 6), e = one.e;
    const line = { form: 1, what: "try", app: place.app, os: system, arch, seed: this.seed, n: ++this.count, place: place.name, state: place.at, kind: one.kind, speed, pause: SPEEDS[speed].pause, role: e.role, name: e.name, id: e.id ?? "",
      steps: (went.did ?? []).map((x, i) => [x.do, x.at, ...["keys", "text", "name", "by"].filter((k) => steps[i]?.[k] !== undefined).map((k) => steps[i][k])]), before: this.screen(before), after: this.screen(after), ms: { first: round(went.first), still: round(went.still), look: round(went.look) },
      ...(went.states?.length && { states: went.states.slice(0, 8) }), ...(went.under && went.under !== "itself" && { under: went.under }), news: { ...d.numbers }, came: d.came.map((c) => [c.role, c.name]), went: d.went.map((c) => [c.role, c.name]), changed: d.changed.map((c) => [c.role, c.name, c.was, c.is]), promise: one.promise, ...said };
    fs.appendFileSync(path.join(this.folder, "tries.jsonl"), JSON.stringify(this.hide(line)) + "\n"); this.run.tries = this.count;
  }
}
async function main() {
  const words = process.argv.slice(2), i = words.indexOf("--seed"), seed = (i < 0 ? 0 : Number(words[i + 1])) || Math.floor(Math.random() * 1e6) + 1, what = words.find((w, k) => !w.startsWith("--") && (i < 0 || k !== i + 1)) ?? "all", places = chosen(what), folder = path.join(__dirname, "..", "tries-results");
  fs.rmSync(folder, { recursive: true, force: true }); const files = path.join(fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "tries-")), "Atlas files"); require("../atlas/examples.js").make(files);
  const page = require("../web/atlas.js").serve(); await new Promise((ok) => page.listen(0, "127.0.0.1", ok));
  const walk = new Explorer({ command: [path.join(__dirname, "..", "atlas", "driver"), ...words.filter((w) => w === "--this-mac-is-only-for-tests")], folder, page, seed, hide: veil(ownWords([["examples", [files, path.dirname(files)]]])), stop: performance.now() + Math.min(what === "all" || !/^\d+$/.test(what) ? Infinity : 11.7 * 60_000, (places.reduce((n, p) => n + p.limit, 0) + 60) * 1000), words: { files, home: os.homedir(), page: `http://127.0.0.1:${page.address().port}` }, say: (line) => console.error(line) });
  Object.assign(walk.run, { part: what, of: PARTS, at: new Date().toISOString() }); for (const type of ["SIGINT", "SIGTERM"]) process.on(type, () => { walk.note("run", "was ended from outside"); walk.driver?.end(); process.exit(130); });
  process.on("exit", () => { walk.driver?.end(); fs.rmSync(path.dirname(files), { recursive: true, force: true }); }); let went; try { went = await walk.all(places); } catch (error) { walk.note("driver", error.message); }
  if (went === "tests") console.error("This clicks, types and starts apps. It runs only on a machine that is there for tests."); page.closeAllConnections(); page.close(); process.exit(went === "tests" ? 2 : 0);
}
module.exports = { Explorer, chosen, small, WHERE, PARTS };
if (require.main === module) main();
