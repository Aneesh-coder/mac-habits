"use strict";
/* Lets ./habits measure, first on a quiet Mac, then with all cores busy, and watches it: a scene that hangs is ended and left out, and the rest goes on.
   node measure.js [minutes] [--this-mac-is-only-for-tests]
   Writes into results/ and overwrites the last run there: rights.json (what the tool may do), run.json (what went wrong), quiet-1.json, busy-1.json ... (the numbers). */
const { spawn } = require("node:child_process"), fs = require("node:fs"), path = require("node:path"), readline = require("node:readline");
const MINUTE = 60_000;
/** In a short run every minute is for the quiet Mac: one round through all scenes takes three to five. */
const loads = (minutes) => (minutes < 8 ? [["quiet", minutes]] : [["quiet", minutes / 2], ["busy", minutes / 2]]);
const children = new Set();
function start(command, args, stdio) { const child = spawn(command[0], [...command.slice(1), ...args], { stdio }); children.add(child); child.on("exit", () => children.delete(child)); child.on("error", () => children.delete(child)); return child; }

/** One start of the tool. It says each scene and how long it may take, and has `calm` ms from one line to the next. Too long, and it is ended.
    Gives back how it ended, and in which scene. */
function watch(command, args, { calm, stop, lines = () => {} }) {
  return new Promise((ok) => {
    const child = start(command, args, ["ignore", "pipe", "inherit"]); let timer, scene = null, limit = calm, pass = 0, hung = null;
    const allow = (ms) => { clearTimeout(timer); limit = ms; timer = setTimeout(() => { hung = limit; child.kill("SIGKILL"); }, ms); };
    const last = setTimeout(() => { hung = "all"; child.kill("SIGKILL"); }, Math.max(0, stop));
    const end = (how) => { clearTimeout(timer); clearTimeout(last); ok({ scene, pass, hung, ...how }); };
    allow(calm);
    readline.createInterface({ input: child.stdout }).on("line", (text) => {
      let line; try { line = JSON.parse(text); } catch { return; }
      lines(line);
      if (line.scene) { scene = line.scene; pass = line.pass ?? pass; allow(line.limit ?? calm); } else if (line.done) { scene = null; allow(calm); }
    });
    child.on("error", (error) => end({ code: null, error: error.code ?? "error" }));
    // What the tool said last is read before it counts as ended; a child of it that holds the pipe open is not waited for.
    child.on("exit", (code, signal) => { const late = setTimeout(() => end({ code, signal }), 500); child.on("close", () => { clearTimeout(late); end({ code, signal }); }); });
  });
}
/** Measures under one load for so many minutes. `note(where, why)` hears what went wrong. Gives back false when the time for everything is over. */
async function play({ command, load, minutes, folder, stop, note, args = [], calm = 60_000, now = () => performance.now(), lines }) {
  const end = now() + minutes * MINUTE, without = []; let pass = 0, after = "", idle = 0;
  for (let part = 1; ; part++) {
    const got = await watch(command, ["measure", "--minutes", String(Math.max(0, (end - now()) / MINUTE)), "--load", load, "--pass", String(pass), "--after", after, "--without", without.join(","), "--out", path.join(folder, `${load}-${part}.json`), ...args], { calm, stop: stop - now(), lines });
    if (got.hung === "all") { note(got.scene ?? "tool", "was ended because the time for the whole run was over"); return false; }
    // 0: everything played. 3: a right or the pictures are missing, and what needs none was played.
    if (got.code === 0 || got.code === 3) return true;
    if (got.code === 2) { note("tool", "this Mac isn't there for tests"); return false; }
    if (got.error) { note("tool", `did not start (${got.error})`); return false; }
    const why = got.hung ? `hung and was ended after ${Math.round(got.hung / 100) / 10} s` : `ended the tool (${got.signal ?? "code " + got.code})`;
    note(got.scene ?? "tool", got.scene ? why + ", and was left out from then on" : why);
    if (got.scene) { without.push(got.scene); after = got.scene; pass = got.pass; } else if (++idle > 1) { note("tool", "ended twice without a scene, so nothing more was tried"); return true; }
    if (pass > 0 && now() >= end) return true;
  }
}
async function main() {
  const words = process.argv.slice(2), minutes = Number(words.find((w) => /^\d+(\.\d+)?$/.test(w)) ?? 7), args = words.filter((w) => w === "--this-mac-is-only-for-tests");
  const folder = path.join(__dirname, "results"), command = [path.join(__dirname, "habits")], // Also a short run has the time to end several scenes that hang and to go through the rest. 10 minutes stay below the step's limit in measure.yml.
    stop = performance.now() + Math.max(minutes + 1.5, 8) * MINUTE;
  fs.mkdirSync(folder, { recursive: true }); for (const name of fs.readdirSync(folder)) if (/^(?:(?:quiet|busy)-\d+|rights|run)\.json$/.test(name)) fs.rmSync(path.join(folder, name));
  const run = { minutes, played: [], notes: [], finished: false }, save = () => fs.writeFileSync(path.join(folder, "run.json"), JSON.stringify(run, null, 1));
  const note = (load) => (where, why) => { console.error(`${load}: ${where} ${why}`); run.notes.push({ load, where, why }); save(); };
  save(); for (const type of ["SIGINT", "SIGTERM"]) process.on(type, () => { note("run")("run", "was ended from outside"); process.exit(130); });
  process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });
  const may = await watch(command, ["rights"], { calm: 15_000, stop: 15_000, lines: (line) => { if (line.rights) fs.writeFileSync(path.join(folder, "rights.json"), JSON.stringify(line, null, 1)); } });
  if (may.code !== 0) note("rights")("rights", `could not be asked (${may.error ?? may.signal ?? "code " + may.code})`);
  const server = require("./web/server.js").serve(); await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  for (const [load, part] of loads(minutes)) {
    const busy = load === "busy" ? start(command, ["busy"], "ignore") : null;
    const more = await play({ command, load, minutes: part, folder, stop, note: note(load), args: ["--web", `http://127.0.0.1:${server.address().port}`, ...(run.played.length ? ["--warm"] : []), ...args] });
    busy?.kill("SIGKILL"); run.played.push(load); save(); if (!more) break;
  }
  run.finished = true; save(); server.closeAllConnections(); server.close(); process.exit(0);
}
module.exports = { loads, watch, play };
if (require.main === module) main();
