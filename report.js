"use strict";
/* Says results in one table:  node report.js <folder or file.json>...
     --write     also puts table.md, rights.txt and notes.txt into the (first) folder
     --limits    prints the limits as JSON instead
     --missing   says only what is missing, and ends with 1 when a right is missing or there are no numbers */
const fs = require("node:fs"), path = require("node:path");
const RIGHTS = [
  ["accessibility", "Accessibility", "to send clicks and keys, and to read what the windows of other apps say"],
  ["events", "Sending clicks and keys", "for everything with a real click or key; macOS gives it together with Accessibility"],
  ["screen", "Screen Recording", "to see how late the picture on the screen is"],
];

/** Everything that a run left in these folders: result files, the rights, what went wrong, the tool's check of itself. A torn file is said and doesn't stop the others. */
function read(places) {
  const out = { files: [], rights: [], runs: [], checks: [], torn: [] };
  const all = places.filter((p) => fs.existsSync(p)).flatMap((p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p, { recursive: true }).sort().map((f) => path.join(p, f)) : [p]));
  for (const file of all) {
    if (path.basename(file) === "check.txt") out.checks.push(fs.readFileSync(file, "utf8"));
    if (!file.endsWith(".json")) continue;
    let what; try { what = JSON.parse(fs.readFileSync(file, "utf8")); } catch { out.torn.push(path.basename(file)); continue; }
    if (what?.counts && what.mac) out.files.push(what); else if (path.basename(file) === "rights.json" && what?.rights) out.rights.push(what.rights); else if (path.basename(file) === "run.json" && what?.notes) out.runs.push(what);
  }
  if (!out.rights.length) out.rights = out.files.flatMap((f) => (f.rights ? [f.rights] : [])).slice(0, 1);
  return out;
}
/** The names of the rights that are missing, or null when nobody could ask. */
const missing = (all) => (all.length ? RIGHTS.filter(([key]) => all.some((r) => r[key] !== true)).map(([, name]) => name) : null);
const numbers = (got) => got.files.some((f) => f.counts.length || f.times.length);
function rightsText(got) {
  if (!got.rights.length) return "The rights could not be asked: the tool was not built or did not start. See notes.txt and the step Build.\n";
  const holder = [...new Set(got.rights.map((r) => r.heldBy).filter(Boolean))].join(", "), gone = missing(got.rights);
  return [...RIGHTS.map(([key, name, why]) => `${name}: ${got.rights.every((r) => r[key] === true) ? "allowed" : "MISSING"}. Needed ${why}.`), "",
    gone.length ? `So this run could not measure everything. Missing: ${gone.join(", ")}.` : "Nothing is missing.", ...(holder ? [`macOS looks at the program that started everything. Here that is ${holder}; it is the one that has to have the rights.`] : [])].join("\n") + "\n";
}
function notesText(got) {
  const out = [];
  if (!numbers(got)) out.push("There are no numbers from this run.", "");
  for (const run of got.runs) { for (const n of run.notes) out.push(`${n.load}: ${n.where} ${n.why}`); if (!run.finished) out.push("The run was not finished."); }
  for (const name of got.torn) out.push(`${name} can't be read.`);
  for (const text of got.checks) { const bad = text.split("\n").filter((l) => /^WRONG /.test(l)), done = /^(?:All right\.|\d+ wrong\.)$/m.test(text); out.push(...(bad.length ? ["The tool's check of itself found faults:", ...bad] : [done ? "The tool's check of itself: all right." : "The tool's check of itself was not finished."])); }
  for (const { name, notes, scenes, missing: gone } of limits(join(got.files))) {
    out.push("", name); for (const [why, n] of Object.entries(notes)) out.push(`  ${why}${n > 1 ? ` (${n} times)` : ""}`);
    if (gone.length) out.push("  Missing, planned but without a try that counts:"); for (const m of gone) out.push(`    ${m.habit}, ${m.where}: ${m.values.join(", ")} ${m.unit}${m.all ? " (all of them)" : ""}`);
    if (scenes.length) out.push("  Time for each scene:"); for (const s of scenes) out.push(`    ${s.scene}: ${Math.round(s.ms / 1000)} s${s.turns > 1 ? ` in ${s.turns} turns` : ""}${s.cut ? `, out of time in ${s.cut}` : ""}`);
  }
  return out.join("\n").trim() + "\n";
}
/** The table with a head that says first what is missing. */
function page(got) {
  const gone = missing(got.rights), out = [gone === null ? "**The rights could not be asked: the tool was not built or did not start.**" : gone.length ? `**Missing: ${gone.join(", ")}.** What needs it was not measured, the rest was.` : "All rights are there."];
  if (got.rights.length) out.push("", "| right | here |", "|---|---|", ...RIGHTS.map(([key, name]) => `| ${name} | ${got.rights.every((r) => r[key] === true) ? "allowed" : "MISSING"} |`));
  if (!numbers(got)) out.push("", "There are no numbers from this run. `notes.txt` says why, as far as it is known.");
  const wrong = [...got.runs.flatMap((r) => r.notes.map((n) => `${n.load}: ${n.where} ${n.why}`)), ...got.checks.flatMap((t) => t.split("\n").filter((l) => /^WRONG /.test(l)).map((l) => "check of the tool itself: " + l))];
  if (wrong.length) out.push("", "What went wrong:", "", ...wrong.map((w) => "- " + w));
  return out.join("\n") + "\n\n" + table(join(got.files));
}

/** Joins results of the same kind of Mac under the same load. */
function join(files) {
  const macs = new Map();
  for (const file of files) {
    const name = `macOS ${file.mac.os} ${file.mac.arch}${file.mac.virtual ? " virtual" : ""} ${file.load}`;
    const mac = macs.get(name) ?? { name, mac: file.mac, load: file.load, files: 0, counts: new Map(), times: new Map(), notes: new Map(), scenes: new Map(), planned: new Map() };
    mac.files += 1;
    const note = (where, why, times) => { const key = `${where}: ${why}`; mac.notes.set(key, (mac.notes.get(key) ?? 0) + times); };
    for (const { habit, where, x, unit, sent, arrived, tries = sent } of file.counts) {
      const key = `${habit}|${where}|${unit}`, line = mac.counts.get(key) ?? new Map(), at = line.get(x) ?? { sent: 0, arrived: 0, tries: 0 };
      line.set(x, { sent: at.sent + sent, arrived: at.arrived + arrived, tries: at.tries + tries }); mac.counts.set(key, line);
    }
    for (const { habit, where, unit, all } of file.planned ?? []) { const key = `${habit}|${where}|${unit}`; mac.planned.set(key, new Set([...(mac.planned.get(key) ?? []), ...all])); }
    for (const { habit, where, all } of file.times) {
      // Something can't be seen before it happened: such a time only shows that two clocks were read a moment apart.
      const key = `${habit}|${where}`, real = all.filter((ms) => ms >= 0); if (real.length < all.length) note(where, `${habit} came out below 0 and was left out`, all.length - real.length);
      if (real.length) mac.times.set(key, [...(mac.times.get(key) ?? []), ...real]);
    }
    for (const { where, why, times } of file.notes) note(where, why, times);
    for (const { scene, ms, cut } of file.scenes ?? []) { const at = mac.scenes.get(scene) ?? { turns: 0, ms: 0, cut: 0 }; mac.scenes.set(scene, { turns: at.turns + 1, ms: at.ms + ms, cut: at.cut + (cut ? 1 : 0) }); }
    macs.set(name, mac);
  }
  return [...macs.values()].sort((a, b) => a.name.localeCompare(b.name));
}
/** The upper end of what the true share of losses may be when `lost` of `sent` were lost (95 %, Wilson). None lost in 20 tries still allows 16 %. */
function mostLost(lost, sent) {
  if (!sent) return 1;
  const z = 1.96, p = lost / sent, d = 1 + (z * z) / sent;
  return Math.min(1, (p + (z * z) / (2 * sent) + z * Math.sqrt((p * (1 - p)) / sent + (z * z) / (4 * sent * sent))) / d);
}
/** Two clicks far apart are no double click: there the small values are the safe ones, not the large ones. */
const upTo = (habit) => habit.startsWith("double.");
/** The smallest value from which on nothing was lost, there and at every larger value; `null` when even the largest lost something.
    With `down` the largest value up to which nothing was lost, there and at every smaller value. */
function safeFrom(line, down = false) {
  const all = [...line].sort((a, b) => (down ? b[0] - a[0] : a[0] - b[0]));
  let safe = null;
  for (const [x, { sent, arrived }] of all.toReversed()) { if (arrived < sent) break; safe = x; }
  if (safe === null) return { safe, tries: 0, most: 1 };
  const tries = all.filter(([x]) => (down ? x <= safe : x >= safe)).reduce((n, [, { sent, tries: t = sent }]) => n + t, 0);
  return { safe, tries, most: mostLost(0, tries) };
}
const share = (list, p) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
function limits(macs) {
  return macs.map(({ name, mac, load, counts, times, notes, scenes, planned }) => ({
    name, os: mac.os, arch: mac.arch, virtual: mac.virtual, load,
    counts: [...counts].map(([key, line]) => { const [habit, where, unit] = key.split("|"); return { habit, where, unit, ...safeFrom(line, upTo(habit)), line: [...line].sort((a, b) => a[0] - b[0]).map(([x, { sent, arrived, tries }]) => [x, arrived, sent, tries]) }; }),
    times: [...times].map(([key, all]) => { const [habit, where] = key.split("|"); return { habit, where, n: all.length, p10: share(all, 0.1), p50: share(all, 0.5), p90: share(all, 0.9), max: share(all, 1) }; }),
    missing: [...planned].map(([key, all]) => { const [habit, where, unit] = key.split("|"), values = [...all].filter((x) => !counts.get(key)?.has(x)).sort((a, b) => a - b); return { habit, where, unit, values, all: values.length === all.size }; }).filter((m) => m.values.length),
    notes: Object.fromEntries(notes), scenes: [...scenes].map(([scene, s]) => ({ scene, ...s })),
  }));
}
function table(macs) {
  const out = [];
  for (const { name, counts, times, notes, missing: gone } of limits(macs)) {
    out.push(`## ${name}`, "", "| what | where | nothing lost | tries there | could still be lost | all values: arrived / sent |", "|---|---|---|---|---|---|");
    for (const c of counts) out.push(`| ${c.habit} | ${c.where} | ${c.safe === null ? "at no value" : `${upTo(c.habit) ? "up to" : "from"} ${c.safe} ${c.unit}`} | ${c.tries} | ${c.safe === null ? "-" : `${Math.ceil(c.most * 100)} %`} | ${c.line.map(([x, a, s]) => `${x}: ${a}/${s}`).join(", ")} |`);
    out.push("", "| how long, ms | where | n | p10 | p50 | p90 | longest |", "|---|---|---|---|---|---|---|");
    for (const t of times) out.push(`| ${t.habit} | ${t.where} | ${t.n} | ${[t.p10, t.p50, t.p90, t.max].map((v) => (v < 10 ? v.toFixed(1) : Math.round(v))).join(" | ")} |`);
    if (gone.length) out.push("", `Values without a try that counts: ${gone.reduce((n, m) => n + m.values.length, 0)}. notes.txt names them.`);
    const said = Object.entries(notes); if (said.length) out.push("", "Not measured: " + said.map(([why, n]) => `${why} (${n})`).join("; "));
    out.push("");
  }
  return out.join("\n");
}
module.exports = { read, missing, rightsText, notesText, page, join, mostLost, safeFrom, limits, table };
if (require.main === module) {
  const words = process.argv.slice(2), places = words.filter((w) => !w.startsWith("--")), got = read(places);
  if (words.includes("--limits")) console.log(JSON.stringify(limits(join(got.files))));
  else if (words.includes("--missing")) {
    const gone = missing(got.rights) ?? ["the rights could not be asked"], what = [...gone.map((g) => `Missing: ${g}`), ...(numbers(got) ? [] : ["There are no numbers"])];
    console.log(what.length ? what.join(". ") + "." : "Nothing is missing."); process.exitCode = what.length ? 1 : 0;
  } else {
    const text = page(got) + "\n";
    if (words.includes("--write")) fs.mkdirSync(places[0], { recursive: true });
    if (words.includes("--write")) for (const [name, what] of [["table.md", text], ["rights.txt", rightsText(got)], ["notes.txt", notesText(got)]]) fs.writeFileSync(path.join(places[0], name), what);
    process.stdout.write(text);
  }
}
