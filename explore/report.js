"use strict";
/* Puts the lines of one or several runs into readable tables.   node explore/report.js <folder ...> [--write] [--missing]
   It takes every pages.jsonl and tries.jsonl below the folders. --write also writes index.md into the first one; --missing ends with 1 when a right was missing or no line was written. */
const fs = require("node:fs"), path = require("node:path");
const files = (folder, name) => { try { return fs.readdirSync(folder, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (f.name === "screens" || f.name === "states" ? [] : files(path.join(folder, f.name), name)) : f.name === name ? [path.join(folder, f.name)] : [])); } catch { return []; } };
const lines = (file) => fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); // the last line of a run that was ended may be half
function read(folders) { return { lines: folders.flatMap((f) => ["pages.jsonl", "tries.jsonl"].flatMap((name) => files(f, name).flatMap(lines))), runs: folders.flatMap((f) => files(f, "run.json").map((r) => JSON.parse(fs.readFileSync(r, "utf8")))) }; }

const sorted = (list) => list.filter((v) => typeof v === "number").sort((a, b) => a - b), at = (s, p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
/** "340 to 1210 (12)": the middle one, the worst, and how many. A time that never came counts as missing. */
const span = (list) => { const s = sorted(list), none = list.length - s.length; return s.length ? `${at(s, 0.5)} / ${s.at(-1)}${none ? `, ${none} never` : ""}` : list.length ? "never" : ""; };
const group = (list, key) => { const out = new Map(); for (const one of list) { const k = key(one); (out.get(k) ?? out.set(k, []).get(k)).push(one); } return out; };
const cell = (text) => String(text ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " "), table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`), ""];
const tally = (list) => [...group(list, (x) => x)].sort((a, b) => b[1].length - a[1].length).map(([k, v]) => `${k} ${v.length}`).join(", "), mac = (l) => `macOS ${l.os ?? "?"} ${l.arch ?? ""}`.trim();

function index({ lines, runs }) {
  const out = [], pages = lines.filter((l) => l.what === "page"), tries = lines.filter((l) => l.what === "try");
  for (const [name, all] of group(pages, mac)) {
    out.push(`## Pages in Safari, ${name}`, "", "Times in ms from the order: the middle one / the longest. `field`: the address field says something new. `address`: the page itself has its address. `title`: the window has its last title. `text`: the first words are in the tree. `seen`: the link that is aimed at is in the tree and on the screen. `loaded`: Safari says so. `still`: nothing changed any more.", "");
    // A page that was clicked early goes on differently, so the times are those of the visits that only looked.
    out.push(...table(["page", "way", "visits", "server", "field", "address", "title", "text", "seen", "loaded", "still", "of it there at the first words"], [...group(all.filter((l) => !l.act && !l.blind), (l) => `${l.set} ${l.page}|${l.way}`)].map(([k, v]) => { const m = (n) => span(v.map((l) => l.ms[n])); return [...k.split("|"), v.length, span(v.map((l) => l.server?.answered).filter((x) => x !== undefined)), m("field"), m("url"), m("title"), m("text"), m("aim"), m("loaded"), m("still"), span(v.map((l) => l.while.text?.share).filter((x) => x !== undefined && x !== null).map((s) => Math.round(s * 100))) + " %"]; })));
    const blind = all.filter((l) => l.blind); if (blind.length) out.push("### What does the looking cost?", "", "When the page itself said that it was loaded, ms from the order: while the tree was read all the time, and while nobody looked.", "", ...table(["page", "way", "looked at", "nobody looked"], [...group(blind, (l) => `${l.page}|${l.way}`)].map(([k, v]) => { const m = (list) => `${span(list.map((l) => l.server?.loaded ?? null))} (${list.length})`; return [...k.split("|"), m(all.filter((l) => l.set === "own" && !l.act && !l.blind && `${l.page}|${l.way}` === k)), m(v)]; })));
    const clicks = all.filter((l) => l.click); if (clicks.length) out.push("### Clicks: who got them?", "", ...table(["page", "when", "really, ms after it", "clicks", "who got it", "it did what it should", "ms until it arrived"], [...group(clicks, (l) => `${l.set} ${l.page}|${l.act}`)].map(([k, v]) => [...k.split("|"), span(v.map((l) => really(l, l.click.at)).filter((x) => x !== undefined)), v.length, tally(v.map((l) => l.click.got)), v.filter((l) => l.click.did).length, span(v.map((l) => l.click.ms).filter((x) => x !== undefined))])));
    const written = all.filter((l) => l.letters); if (written.length) out.push("### Letters on a fresh page", "", ...table(["page", "when", "really, ms after it", "tries", "all 12 in one field", "arrived in the page", "where they went"], [...group(written, (l) => `${l.page}|${l.act}`)].map(([k, v]) => [...k.split("|"), span(v.map((l) => really(l, l.letters.at)).filter((x) => x !== undefined)), v.length, v.filter((l) => l.letters.whole).length, tally(v.map((l) => `${l.letters.arrived ?? 0} of ${l.letters.sent}:`)), tally(v.map((l) => Object.entries(l.letters.where ?? {}).map(([f, t]) => `${f} "${t}"`).concat(l.letters.inTheAddress ? `address field "${l.letters.inTheAddress}"` : []).join(" + ") || "nowhere"))])));
  }
  for (const [name, all] of group(tries, mac)) {
    const share = (v) => { const known = v.filter((l) => l.kept !== null); return known.length ? `${known.filter((l) => l.kept).length} of ${known.length}${v.length > known.length ? `, ${v.length - known.length} nobody knows` : ""}` : v.length ? "nobody knows" : ""; };
    out.push(`## Tries, ${name}`, "", "How often what happened fits the name of the control, and ms until something changed and until nothing changed any more: the middle one / the longest.", "");
    out.push(...table(["what", "fast", "quick", "calm", "first change", "still", "why not"], [...group(all, (l) => l.kind)].map(([k, v]) => [k, ...["fast", "quick", "calm"].map((s) => share(v.filter((l) => l.speed === s))), span(v.map((l) => l.ms.first).filter((x) => x !== null)), span(v.map((l) => l.ms.still).filter((x) => x !== null)), tally(v.filter((l) => l.kept === false).map((l) => l.why ?? "?")).slice(0, 200)])));
    out.push(...table(["app", "tries", "fast", "quick", "calm"], [...group(all, (l) => l.app)].map(([k, v]) => [k, v.length, ...["fast", "quick", "calm"].map((s) => share(v.filter((l) => l.speed === s)))])));
  }
  const notes = runs.flatMap((r) => [...(r.notes ?? []), ...(r.places ?? []).flatMap((p) => p.notes.map((n) => `${p.name}: ${n}`))].map((n) => `- ${mac(r.mac ?? {})}: ${n}`)); if (notes.length) out.push("## Notes", "", ...notes.slice(0, 300), "");
  return out.join("\n") + "\n";
}
/** The moment that was meant is only the plan: Safari has to answer first, and then the click comes later. So many ms after what it was to follow it really came. */
const really = (l, at) => { const from = { "the order": 0, "its address": l.ms.url, "its first words": l.ms.text, "it was seen": l.ms.aim }[/ ms after (the order|its address|its first words|it was seen)/.exec(l.act)?.[1]]; return typeof at === "number" && typeof from === "number" ? at - from : undefined; };
const missing = ({ lines, runs }) => [...(runs.length ? [] : ["there is no run"]), ...runs.filter((r) => r.rights && !r.rights.accessibility).map(() => "the right to read the tree and to click (Accessibility)"), ...(lines.length ? [] : ["no line was written"])];
module.exports = { read, index, missing, span };
if (require.main === module) {
  const words = process.argv.slice(2), folders = words.filter((w) => !w.startsWith("--")), got = read(folders);
  if (words.includes("--missing")) { const what = missing(got); if (what.length) { console.error("Missing: " + what.join("; ")); process.exit(1); } } else { const text = index(got); if (words.includes("--write") && fs.existsSync(folders[0])) fs.writeFileSync(path.join(folders[0], "index.md"), text); process.stdout.write(text); }
}
