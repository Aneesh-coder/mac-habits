"use strict";
/* Makes the readable index of an atlas:  node atlas/index.js <folder>...
     --write     also puts index.md into the (first) folder
     --missing   says only what is missing, and ends with 1 when a right is missing or no state was written down
   Several folders, or one with the artifacts of several runs, become one index. */
const fs = require("node:fs"), path = require("node:path");
const cell = (v) => String(v ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").replace(/[<>]/g, (c) => (c === "<" ? "&lt;" : "&gt;"));
const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const one = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Every run in these folders with its states. A torn file is said and doesn't stop the others. */
function read(places) {
  const runs = [], torn = [], json = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { torn.push(path.basename(file)); return null; } };
  for (const place of places.filter((p) => fs.existsSync(p))) for (const file of [path.join(place, "run.json"), ...fs.readdirSync(place, { recursive: true }).filter((f) => f.includes(path.sep) && path.basename(f) === "run.json").sort().map((f) => path.join(place, f))]) {
    if (!fs.existsSync(file)) continue; const run = json(file); if (!run || !/atlas/.test(run.tool ?? "")) continue;
    const folder = path.dirname(file); runs.push({ ...run, folder: path.relative(place, folder), places: run.places.map((p) => ({ ...p, states: p.states.map((s) => { const at = path.join(folder, "states", s.file); return { ...s, ...(fs.existsSync(at) ? json(at) : null) }; }) })) });
  }
  return { runs, torn };
}
// What somebody could press or fill in. Has it a name, so that a program can tell it from the others?
const USED = /^AX(?:Button|MenuButton|PopUpButton|RadioButton|CheckBox|Switch|Link|TextField|TextArea|ComboBox|SearchField|Slider|DisclosureTriangle|Incrementor|DockItem|MenuBarItem|ColorWell|DateTimeArea)$/;
const nameless = (state) => { const used = (state.elements ?? []).filter((e) => USED.test(e.role)); return [used.filter((e) => !e.name && !e.id).length, used.filter((e) => !e.name).length, used.length]; };
const doing = (how = []) => how.map((h) => (h.keys ? h.keys : h.type ? `types "${h.type.replace(/\n/g, "⏎").replace(/\t/g, "⇥")}"` : h.menu ? h.menu.join(" > ") : h.open ? `opens ${h.open.join(", ")}` : h.url ? h.url.replace(/^x-apple\.systempreferences:/, "") : (([what, e]) => `${what === "press" ? "presses" : what === "right" ? "right-clicks" : what === "twice" ? "double-clicks" : "clicks"} ${e.name || e.id || e.role}`)(Object.entries(h)[0] ?? ["", {}]))).join(", then ");

/** What clicks and actions did, by kind of control. */
function tried(runs) {
  const kinds = new Map();
  for (const run of runs) for (const place of run.places) for (const state of place.states) for (const t of state.tries ?? []) {
    const k = kinds.get(t.kind) ?? { kind: t.kind, n: 0, click: [0, 0], action: [0, 0], ms: [], again: {}, notes: new Set() }; kinds.set(t.kind, k); k.n++;
    for (const one of t.tried) { const to = one.how === "click" ? k.click : k.action; if (["not tried", "not offered"].includes(one.did)) { if (one.did === "not offered") k.notes.add("not all offer an action"); continue; } to[1]++; if (one.did === "worked") { to[0]++; if (one.how === "click") k.ms.push(one.ms); } else k.notes.add(`${one.how === "click" ? "click" : one.how} on "${t.name}" in ${place.name}: nothing seen${one.told?.length ? ", though the page got it" : ""}`); if (one.gone) k.notes.add(`"${t.name}" in ${place.name} was replaced by a new element`); }
    if (t.again) k.again[t.again] = (k.again[t.again] ?? 0) + 1; if (t.back) k.notes.add(`"${t.name}" in ${place.name}: ${t.back}`);
  }
  return [...kinds.values()];
}
function index({ runs, torn = [] }) {
  const out = ["# Atlas", "", "How the apps of macOS look to a program that reads the accessibility tree. Each state has a file in `states/` with every element, and most have a picture in `pictures/`.", ""];
  if (!runs.length) out.push("Nothing was written down.", "");
  for (const run of runs) {
    const { mac = {} } = run, at = run.folder ? run.folder.split(path.sep).join("/") + "/" : "", link = (to) => encodeURI(at + to);
    out.push(`## macOS ${mac.os ?? "?"} ${mac.arch ?? ""}${mac.virtual ? ", a virtual Mac" : ""}, part ${run.part ?? "?"}`, "");
    for (const n of run.notes ?? []) out.push(`- ${n}`); if (!run.finished) out.push("- The run was ended before it was through."); if (out.at(-1) !== "") out.push("");
    for (const place of run.places) {
      const { opened } = place, asked = place.states.find((s) => s.asks);
      out.push(`### ${place.name}${place.version ? " " + place.version : ""}`, "", [place.app ?? "", opened ? `window after ${opened.window ?? "?"} ms, in the tree after ${opened.tree ?? "?"} ms, still after ${opened.still ?? "?"} ms` : "", place.look ? "only looked at" : "", asked ? "**asks for an account, a password or an agreement**" : ""].filter(Boolean).join(" · "), "");
      if (place.states.length) out.push("| state | how | elements | without a name | seen first | still | new, gone, changed |", "|---|---|---|---|---|---|---|");
      for (const s of place.states) { const [, bare, used] = nameless(s), { ms = {}, news } = s; out.push(`| [${cell(s.name)}](${link("states/" + s.file)})${s.picture ? ` [picture](${link("pictures/" + s.picture)})` : ""}${s.reached === false ? " **not reached**" : ""} | ${cell(doing(s.how))} | ${s.elements?.length ?? "?"} | ${used ? `${bare} of ${used}` : "–"} | ${ms.first ?? "–"} | ${ms.still ?? "–"} | ${news ? `${news.came}, ${news.went}, ${news.changed}` : "–"} |`); }
      if (place.states.length) out.push("");
      const notes = [...(place.notes ?? []), ...(place.missing?.length ? [`not visited: ${place.missing.join(", ")}`] : []), ...place.states.flatMap((s) => (s.notes ?? []).map((n) => `${s.name}: ${n}`))]; for (const n of notes) out.push(`- ${cell(n)}`); if (notes.length) out.push("");
    }
  }
  const all = tried(runs);
  if (all.length) {
    out.push("## What clicks did", "", "A click works when the control says afterwards that its state is another one, or when a menu opened. \"Action\" is the same control asked for its own action, without the mouse. The time is from the end of the click until the tree had it.", "", "| kind | controls | click worked | action worked | ms, in the middle | ms, at most | found again by its name |", "|---|---|---|---|---|---|---|");
    for (const k of all) out.push(`| ${k.kind} | ${k.n} | ${k.click.join(" of ")} | ${k.action.join(" of ")} | ${middle(k.ms) ?? "–"} | ${k.ms.length ? Math.max(...k.ms) : "–"} | ${Object.entries(k.again).map(([what, n]) => `${what}: ${n}`).join(", ") || "–"} |`);
    const notes = all.flatMap((k) => [...k.notes].map((n) => `- ${k.kind}: ${cell(n)}`)); if (notes.length) out.push("", ...notes); out.push("");
  }
  const bare = new Map(); for (const run of runs) for (const place of run.places) for (const s of place.states) for (const e of s.elements ?? []) if (USED.test(e.role) && !e.name) { const key = `${place.name} | ${e.role}${e.sub ? ` (${e.sub})` : ""}${e.id ? `, identifier ${cell(e.id)}` : ""}`; bare.set(key, (bare.get(key) ?? 0) + 1); }
  if (bare.size) out.push("## Controls without a name", "", "They can be used, but nothing says what they are. An identifier, where there is one, tells them apart.", "", "| place | what | times |", "|---|---|---|", ...[...bare].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([key, n]) => `| ${key} | ${n} |`), "");
  if (torn.length) out.push(`Files that could not be read: ${torn.join(", ")}`, "");
  return out.join("\n");
}
/** What keeps this run from counting: no right, or nothing written down. */
function missing({ runs }) {
  const out = []; if (!runs.length) out.push("Nothing ran.");
  for (const run of runs) {
    for (const [right, name] of [["accessibility", "Accessibility"], ["events", "Sending clicks and keys"], ["screen", "Screen Recording"]]) if (run.rights && !run.rights[right]) out.push(`The right "${name}" is missing${right === "screen" ? ", so there are no pictures" : ", so nothing could be visited"}.`);
    if (!run.places.some((p) => p.states.length)) out.push("No state was written down.");
  }
  return out;
}
function main() {
  const words = process.argv.slice(2), places = words.filter((w) => !w.startsWith("--")), got = read(places.length ? places : [path.join(__dirname, "..", "atlas-results")]);
  if (words.includes("--missing")) { const out = missing(got), states = got.runs.flatMap((r) => r.places).reduce((n, p) => n + p.states.length, 0); console.log([...out, `${one(states, "state")} of ${one(got.runs.flatMap((r) => r.places).length, "place")} written down.`].join("\n")); process.exit(out.length ? 1 : 0); }
  const text = index(got); console.log(text); if (words.includes("--write") && places[0] && fs.existsSync(places[0])) fs.writeFileSync(path.join(places[0], "index.md"), text);
}
module.exports = { read, index, missing, nameless, doing, tried };
if (require.main === module) main();
