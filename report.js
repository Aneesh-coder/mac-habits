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
    if ((what?.tries || what?.counts) && what.mac) out.files.push(what); else if (path.basename(file) === "rights.json" && what?.rights) out.rights.push(what.rights); else if (path.basename(file) === "run.json" && what?.notes) out.runs.push(what);
  }
  if (!out.rights.length) out.rights = out.files.flatMap((f) => (f.rights ? [f.rights] : [])).slice(0, 1);
  return out;
}
/** The names of the rights that are missing, or null when nobody could ask. */
const missing = (all) => (all.length ? RIGHTS.filter(([key]) => all.some((r) => r[key] !== true)).map(([, name]) => name) : null);
const numbers = (got) => got.files.some((f) => f.tries?.length || f.counts?.length || f.times.length);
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
  for (const { name, notes, scenes, missing: gone, late, uneven, unknown } of limits(join(got.files))) {
    out.push("", name); for (const [why, n] of Object.entries(notes)) out.push(`  ${why}${n > 1 ? ` (${n} times)` : ""}`);
    const list = (head, all) => { if (Object.keys(all).length) out.push(head, ...Object.entries(all).map(([what, n]) => `    ${what}: ${n}`)); };
    list("  Tries that came later than meant. They count under the largest planned value that their real pause reaches:", late);
    list("  Tries whose real time is not known. They were left out:", unknown);
    if (uneven.length) out.push(`  Tries whose pauses did not all lie near one value: ${uneven.length}. They count for no value:`, ...uneven.slice(0, 60).map(unevenText)); if (uneven.length > 60) out.push(`    and ${uneven.length - 60} more in the result files`);
    if (gone.length) out.push("  Missing, planned but without a try that counts:"); for (const m of gone) out.push(`    ${m.habit}, ${m.where}: ${m.values.join(", ")} ${m.unit}${m.all ? " (all of them)" : ""}`);
    if (scenes.length) out.push("  Time for each scene:"); for (const s of scenes) out.push(`    ${s.scene}: ${Math.round(s.ms / 1000)} s${s.turns > 1 ? ` in ${s.turns} turns` : ""}${s.cut ? `, out of time in ${s.cut}` : ""}`);
  }
  return out.join("\n").trim() + "\n";
}
const ms = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)), span = ([a, b]) => `${ms(a)} to ${ms(b)} ms`;
/** One line for a row that counts nowhere, with the shortest and the longest pause it really had. */
function unevenText(t) {
  const beside = (t.beside ?? []).flatMap((b) => b.real), ends = (all) => [Math.min(...all), Math.max(...all)];
  return `    ${t.habit}, ${t.where}, meant ${t.x} ${t.unit}: pauses ${t.unit === "ms" ? span(t.real) : `beside it`}${beside.length ? `${t.unit === "ms" ? ", the others " : " "}${span(ends(beside))}` : ""}${t.hold ? `, held ${span(t.hold)}` : ""}, ${t.arrived} of ${t.sent} arrived`;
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

/** Does a pause lie near the value it was meant to have? 4 ms more is near, for a long pause a tenth more. */
const near = (real, x) => real - x < Math.max(4, x / 10);
/** The largest planned value that this pause reaches: whoever waited 55 ms waited at least 50, not 80. None: null. */
const reached = (values, real) => values.reduce((best, x) => (x <= real + 0.005 && (best === null || x > best) ? x : best), null);
/** Where one try counts: under the largest planned value that its real pause reaches, whatever was meant. In a row all pauses have to lie near one value, and in the Calculator all holds, too.
    Gives back { habit, x, real: [shortest, longest], hold?, late } or { why, ... } for a try that counts nowhere. */
function settle(t, values) {
  const ends = (all) => [Math.min(...all), Math.max(...all)]; if (!t.real?.length) return { why: "unknown" };
  const real = ends(t.real), row = t.real.length > 1, x = reached(values(t.habit), real[0]), out = { habit: t.habit, x, real, ...(t.hold?.length ? { hold: ends(t.hold) } : {}) };
  if (x === null) return { ...out, why: "uneven" };
  if (out.hold) {
    const [, name, meant] = /^(.*?)(\d+)$/.exec(t.habit), held = reached(values(name, true), out.hold[0]);
    if (held === null || !near(out.hold[1], held)) return { ...out, why: "uneven" };
    out.habit = name + held; out.late = !near(out.hold[1], Number(meant));
  }
  if ((row && !near(real[1], x)) || (t.beside ?? []).some((b) => (b.most === undefined ? !near(Math.max(...b.real), b.meant) : Math.max(...b.real) > b.most))) return { ...out, why: "uneven" };
  return { ...out, late: out.late || out.habit !== t.habit || x !== t.x || !near(real[0], t.x) };
}
/** All tries of one file as counts, with what came late, what counts nowhere, and what has no real time. Older files have only counts. */
function settled(file) {
  if (!file.tries) return { counts: file.counts, late: [], uneven: [], unknown: [] };
  const planned = file.planned ?? [], out = { counts: [], late: [], uneven: [], unknown: [] };
  for (const t of file.tries) {
    const values = (habit, holds) => { const all = holds ? planned.filter((p) => p.where === t.where && p.habit.startsWith(habit)).map((p) => Number(p.habit.slice(habit.length))).filter(Number.isFinite) : planned.filter((p) => p.where === t.where && p.habit === habit).flatMap((p) => p.all); return all.length ? all : [holds ? Number(t.habit.slice(habit.length)) : t.x]; };
    const at = settle(t, values);
    if (at.why) { out[at.why].push({ ...t, ...at, habit: t.habit, x: t.x }); continue; }
    out.counts.push({ habit: at.habit, where: t.where, unit: t.unit, x: at.x, sent: t.sent, arrived: t.arrived, tries: 1, late: at.late ? 1 : 0, shortest: at.real[0], longest: at.real[1] });
    if (at.late) out.late.push(t);
  }
  return out;
}

/** Joins results of the same kind of Mac under the same load. */
function join(files) {
  const macs = new Map();
  for (const file of files) {
    const name = `macOS ${file.mac.os} ${file.mac.arch}${file.mac.virtual ? " virtual" : ""} ${file.load}`;
    const mac = macs.get(name) ?? { name, mac: file.mac, load: file.load, files: 0, counts: new Map(), times: new Map(), notes: new Map(), scenes: new Map(), planned: new Map(), late: new Map(), unknown: new Map(), uneven: [] };
    mac.files += 1;
    const note = (where, why, times) => { const key = `${where}: ${why}`; mac.notes.set(key, (mac.notes.get(key) ?? 0) + times); };
    const { counts, late, uneven, unknown } = settled(file); mac.uneven.push(...uneven);
    for (const [all, to] of [[late, mac.late], [unknown, mac.unknown]]) for (const t of all) { const key = `${t.habit}, ${t.where}`; to.set(key, (to.get(key) ?? 0) + 1); }
    for (const { habit, where, x, unit, sent, arrived, tries = sent, late = 0, shortest = x, longest = x } of counts) {
      const key = `${habit}|${where}|${unit}`, line = mac.counts.get(key) ?? new Map(), at = line.get(x) ?? { sent: 0, arrived: 0, tries: 0, late: 0, shortest: Infinity, longest: 0 };
      line.set(x, { sent: at.sent + sent, arrived: at.arrived + arrived, tries: at.tries + tries, late: at.late + late, shortest: Math.min(at.shortest, shortest), longest: Math.max(at.longest, longest) }); mac.counts.set(key, line);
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
/** The value itself, or the shortest pause that a try under it really had, when none of them came near it: then only that was shown. */
const shown = (x, at) => (at?.shortest !== undefined && !near(at.shortest, x) ? Math.ceil(at.shortest) : x);
const share = (list, p) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
function limits(macs) {
  return macs.map(({ name, mac, load, counts, times, notes, scenes, planned, late, uneven, unknown }) => ({
    name, os: mac.os, arch: mac.arch, virtual: mac.virtual, load,
    counts: [...counts].map(([key, line]) => { const [habit, where, unit] = key.split("|"), down = upTo(habit), at = safeFrom(line, down), all = [...line].sort((a, b) => a[0] - b[0]);
      // For double clicks a longer pause is the harder one, so there the value itself stays.
      return { habit, where, unit, ...at, safe: at.safe === null || down ? at.safe : shown(at.safe, line.get(at.safe)), line: all.map(([x, { sent, arrived, tries }]) => [x, arrived, sent, tries]),
        late: all.filter(([, v]) => v.late).map(([x, v]) => ({ x, n: v.late, shortest: v.shortest, longest: v.longest, shown: down ? x : shown(x, v) })) }; }),
    times: [...times].map(([key, all]) => { const [habit, where] = key.split("|"); return { habit, where, n: all.length, p10: share(all, 0.1), p50: share(all, 0.5), p90: share(all, 0.9), max: share(all, 1) }; }),
    missing: [...planned].map(([key, all]) => { const [habit, where, unit] = key.split("|"), values = [...all].filter((x) => !counts.get(key)?.has(x)).sort((a, b) => a - b); return { habit, where, unit, values, all: values.length === all.size }; }).filter((m) => m.values.length),
    late: Object.fromEntries(late), unknown: Object.fromEntries(unknown), uneven, notes: Object.fromEntries(notes), scenes: [...scenes].map(([scene, s]) => ({ scene, ...s })),
  }));
}
function table(macs) {
  const out = [];
  for (const { name, counts, times, notes, missing: gone, late, uneven, unknown } of limits(macs)) {
    out.push(`## ${name}`, "", "| what | where | nothing lost | tries there | could still be lost | all values: arrived / sent |", "|---|---|---|---|---|---|");
    for (const c of counts) out.push(`| ${c.habit} | ${c.where} | ${c.safe === null ? "at no value" : `${upTo(c.habit) ? "up to" : "from"} ${c.safe} ${c.unit}${c.unit === "click" && c.safe !== 1 ? "s" : ""}`} | ${c.tries} | ${c.safe === null ? "-" : `${Math.ceil(c.most * 100)} %`} | ${c.line.map(([x, a, s]) => { const l = c.late.find((v) => v.x === x); return `${x}: ${a}/${s}${l ? ` (really ${span([l.shortest, l.longest])})` : ""}`; }).join(", ")} |`);
    out.push("", "| how long, ms | where | n | p10 | p50 | p90 | longest |", "|---|---|---|---|---|---|---|");
    for (const t of times) out.push(`| ${t.habit} | ${t.where} | ${t.n} | ${[t.p10, t.p50, t.p90, t.max].map((v) => (v < 10 ? v.toFixed(1) : Math.round(v))).join(" | ")} |`);
    if (gone.length) out.push("", `Values without a try that counts: ${gone.reduce((n, m) => n + m.values.length, 0)}. notes.txt names them.`);
    const sum = (all) => Object.values(all).reduce((n, m) => n + m, 0);
    if (sum(late)) out.push("", `Tries that came later than meant and count under the time they really had: ${sum(late)}.`);
    if (uneven.length || sum(unknown)) out.push("", `Tries that count for no value: ${uneven.length + sum(unknown)}. notes.txt says why.`);
    const said = Object.entries(notes); if (said.length) out.push("", "Not measured: " + said.map(([why, n]) => `${why} (${n})`).join("; "));
    out.push("");
  }
  return out.join("\n");
}
module.exports = { near, reached, settle, settled, read, missing, rightsText, notesText, page, join, mostLost, safeFrom, limits, table };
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
