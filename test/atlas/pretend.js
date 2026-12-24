"use strict";
/* A pretended driver for the tests: the same orders and answers as atlas/driver, but its Mac is made up and nothing real is touched.
   Apps: box (a window with tabs, a check box, a pop-up menu, a button for a sheet), greets (a page that welcomes first), locked (asks for a password), terms (a welcome that is an agreement), stuck (never answers when it is read), nothing (has no window). */
const readline = require("node:readline"), deny = process.argv.includes("--deny"), blind = process.argv.includes("--blind");
const pids = { "example.box": 11, "example.greets": 12, "example.locked": 13, "example.stuck": 14, "example.nothing": 15, "example.terms": 16 }, open = new Set(), log = process.env.PRETEND_LOG;
const w = { tab: 1, tick: 0, menu: false, sheet: false, greeted: false, text: "", clock: 1000, stubborn: process.argv.includes("--stubborn") };
let refs = [], items = [];
const all = ["AXPress"], at = (x, y, ww = 80, h = 20) => ({ at: [x, y], size: [ww, h], on: true });
/** Everything that is there now: [up, element, what a press does]. */
function tree(roots) {
  const out = [], add = (up, e, press) => { out.push({ e: { up, level: up < 0 ? 0 : 1, ...e }, press }); return out.length - 1; };
  for (const r of roots) {
    if (r.of === "menus") { if (w.menu) { const m = add(-1, { role: "AXMenu", ...at(100, 200, 90, 60) }); for (const t of ["Small", "Large"]) add(m, { role: "AXMenuItem", title: t, does: all, ...at(100, 200) }); } continue; }
    if (r.pid === 11 && open.has(11)) {
      const win = add(-1, { role: "AXWindow", sub: "AXStandardWindow", title: "Box", ...at(50, 50, 500, 400), kids: 5 }), tabs = add(win, { role: "AXTabGroup", ...at(60, 80, 300, 30) });
      for (const n of [1, 2]) add(tabs, { role: "AXRadioButton", title: `Tab ${n}`, value: w.tab === n ? 1 : 0, does: all, ...at(60 + n * 90, 80) }, () => (w.tab = n));
      add(win, { role: "AXCheckBox", title: "Tick", value: w.tick, does: all, ...at(60, 150) }, () => (w.tick = w.stubborn ? 1 : 1 - w.tick)); add(win, { role: "AXPopUpButton", title: "Size", value: "Small", does: all, ...at(60, 200) }, () => (w.menu = true));
      add(win, { role: "AXButton", title: "Ask", does: all, ...at(60, 250) }, () => (w.sheet = true)); add(win, { role: "AXButton", title: "Delete all", does: all, ...at(160, 250) }, () => (w.deleted = true)); add(win, { role: "AXTextArea", value: w.text, ...at(60, 300) });
      const g = add(win, { role: "AXGroup", ...at(60, 350) }); add(g, { role: "AXStaticText", value: `The user of this is adalove, page ${w.tab}`, ...at(60, 350) });
      if (w.sheet) { const s = add(win, { role: "AXSheet", ...at(100, 80, 200, 90) }); add(s, { role: "AXButton", title: "Cancel", does: all, ...at(110, 100) }, () => (w.sheet = false)); }
    }
    if (r.pid === 12 && open.has(12)) { const win = add(-1, { role: "AXWindow", title: "Greets", ...at(50, 50, 500, 400) }); if (!w.greeted) { add(win, { role: "AXStaticText", value: "Welcome to Greets", ...at(60, 60) }); add(win, { role: "AXButton", title: "Continue", does: all, ...at(60, 90) }, () => (w.greeted = true)); } else add(win, { role: "AXStaticText", value: "Inside", ...at(60, 60) }); }
    if (r.pid === 13 && open.has(13)) { const win = add(-1, { role: "AXWindow", title: "Locked", ...at(50, 50, 500, 400) }), s = add(win, { role: "AXSheet", ...at(60, 60, 200, 100) }); add(s, { role: "AXTextField", sub: "AXSecureTextField", title: "Password", ...at(70, 70) }); }
    if (r.pid === 16 && open.has(16)) { const win = add(-1, { role: "AXWindow", title: "Terms", ...at(50, 50, 500, 400) }); add(win, { role: "AXStaticText", value: "Welcome to Terms", ...at(60, 60) }); add(win, { role: "AXStaticText", value: "By going on you agree to the Terms and Conditions.", ...at(60, 80) }); add(win, { role: "AXButton", title: "Continue", does: all, ...at(60, 110) }); }
  }
  return out;
}
const mark = (roots) => tree(roots).map(({ e }) => `${e.role}${e.at}`).join();
function take(o) {
  w.clock += 5; if (log) require("node:fs").appendFileSync(log, JSON.stringify(o) + "\n");
  if (o.do === "hello") return { rights: { accessibility: !blind, events: !blind, screen: true }, mac: { os: "27.0", arch: "arm64", virtual: true } };
  if (deny) return { error: "this Mac isn't there for tests" };
  switch (o.do) {
    case "screen": return { windows: [{ owner: "Dock", pid: 1, layer: 20, at: [0, 0], size: [900, 60] }] };
    case "open": { const pid = pids[o.app]; if (!pid) return { error: "not on this Mac" }; if (pid !== 15) open.add(pid); return { pid, at: w.clock, version: "1.2", started: 3, window: 40, tree: 60 }; }
    case "who": return { pid: open.has(pids[o.app]) ? pids[o.app] : null };
    case "quit": open.delete(o.pid); return { gone: true };
    case "front": { const there = !process.argv.includes("--behind"); return { was: there, front: there }; }
    case "mark": return { mark: mark(o.roots) };
    case "settle": { const now = mark(o.roots); return { first: now === o.before ? null : 12.4, still: now === o.before ? null : 30.6, stands: true, look: 2.2, parts: now.length, mark: now }; }
    case "read": if (o.roots.some((r) => r.pid === 14)) return null; refs = tree(o.roots); return { elements: refs.map(({ e }) => e), cut: null, ms: 7 };
    case "menus": items = [["File"], ["File", "New"], ["File", "Delete"], ["File", ""], ["View"], ["View", "as List"]]; return { menus: items.map((path, ref) => ({ path, ref, on: !(path[1] === "New" && w.sheet), ...(path[1] === "New" && { char: "N", with: 0 }), ...(path[1] === "as List" && { char: "2", with: 1, mark: w.tab === 2 ? "✓" : "" }) })), cut: false, ms: 5 };
    case "choose": if (items[o.ref][1] === "as List") w.tab = 2; return { at: w.clock, code: "done" };
    case "keys": if (o.keys === "escape") w.menu = w.sheet = false; return { at: w.clock };
    case "type": w.text += o.text; return { at: w.clock };
    case "picture": require("node:fs").writeFileSync(o.file, "picture"); return { size: [90, 60], bytes: 7 };
    case "click": case "press": { const one = refs[o.ref]; if (!one) return { error: "no such element" }; one.press?.(); return { at: w.clock, ...(o.do === "click" ? { under: "itself" } : { code: "done" }) }; }
    case "try": { const one = refs[o.ref], of = () => JSON.stringify(tree([{ pid: 11 }]).map(({ e }) => [e.title, e.value, e.role])), was = of(), menu = w.menu; one.press?.(); const saw = o.menu ? w.menu !== menu : of() !== was; return { was: "Value 0", ...(saw && !o.menu && { is: "Value 1" }), ms: saw ? 21.37 : null, alive: true, at: w.clock, ...(o.action ? { code: "done" } : { under: "itself" }) }; }
    default: return { error: "unknown order" };
  }
}
readline.createInterface({ input: process.stdin }).on("line", (line) => { const o = JSON.parse(line), got = take(o); if (got) console.log(JSON.stringify({ ...got, n: o.n })); }).on("close", () => process.exit(0));
