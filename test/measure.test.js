"use strict";
// The watcher against a pretended tool, which hangs or breaks where it is told to. Nothing on the Mac is touched.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { loads, play } = require("../measure.js");
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "habits-test-")), tool = path.join(folder, "tool.js"); test.after(() => fs.rmSync(folder, { recursive: true }));
fs.writeFileSync(tool, `
const words = process.argv.slice(2), value = (name) => words[words.indexOf("--" + name) + 1], plan = JSON.parse(value("plan")), say = (line) => console.log(JSON.stringify(line));
const all = ["one", "two", "three"].filter((n) => !value("without").split(",").includes(n)), order = ["one", "two", "three"], pass = +value("pass"), played = [];
if (plan.start) process.exit(plan.start);
for (const name of all.filter((n) => order.indexOf(n) > order.indexOf(value("after")))) {
  say({ scene: name, pass, limit: 300 });
  if (plan[name] === "hang") { setInterval(() => {}, 1000); return; }
  if (plan[name] === "break") process.exit(134);
  played.push(name); require("node:fs").writeFileSync(value("out"), JSON.stringify(played)); say({ done: name });
}
if (plan.end === "hang") { setInterval(() => {}, 1000); return; }
process.exit(plan.code ?? 0);`);
let n = 0;
async function run(plan, more = {}) {
  const out = path.join(folder, String(++n)), notes = []; fs.mkdirSync(out);
  const went = await play({ command: [process.execPath, tool], load: "quiet", minutes: 0.01, folder: out, stop: performance.now() + 20_000, calm: 3000, note: (where, why) => notes.push(`${where} ${why}`), args: ["--plan", JSON.stringify(plan)], ...more });
  return { went, notes, played: fs.readdirSync(out).sort().map((f) => JSON.parse(fs.readFileSync(path.join(out, f), "utf8"))) };
}
test("a scene that hangs is ended, said, and the ones after it are still played", async () => {
  const { went, notes, played } = await run({ two: "hang" });
  assert.equal(went, true); assert.deepEqual(played, [["one"], ["three"]]); assert.equal(notes.length, 1); assert.match(notes[0], /^two hung and was ended after 0\.3 s, and was left out/);
});
test("a scene that breaks the tool costs only itself, also the last one and two of them", async () => {
  const { notes, played } = await run({ one: "break", three: "hang" });
  assert.deepEqual(played, [["two"]]); assert.match(notes[0], /^one ended the tool \(code 134\)/); assert.match(notes[1], /^three hung/);
});
test("a missing right is an end like any other, and a tool that can't begin is not tried for ever", async () => {
  assert.deepEqual((await run({ code: 3 })).notes, []);
  const { notes } = await run({ start: 1 }); assert.equal(notes.length, 3); assert.match(notes.at(-1), /ended twice without a scene/);
  assert.match((await run({ start: 2 })).notes[0], /isn't there for tests/);
  assert.match((await run({}, { command: [path.join(folder, "nothing")] })).notes[0], /did not start \(ENOENT\)/);
});
test("the time for the whole run ends everything", async () => {
  const from = performance.now(), { went, notes } = await run({ end: "hang" }, { stop: performance.now() + 700, calm: 60_000 });
  assert.equal(went, false); assert.match(notes[0], /time for the whole run/); assert.ok(performance.now() - from < 5000);
});
test("a short run is only quiet, a longer one half busy", () => { assert.deepEqual(loads(2), [["quiet", 2]]); assert.deepEqual(loads(6), [["quiet", 6]]); assert.deepEqual(loads(10), [["quiet", 5], ["busy", 5]]); });
test("a whole run on a Mac that allows nothing ends with the table and both files", () => {
  const dir = path.join(folder, "whole"), here = path.join(__dirname, ".."); fs.mkdirSync(path.join(dir, "web"), { recursive: true });
  for (const name of ["run.sh", "measure.js", "report.js", "web/server.js"]) fs.copyFileSync(path.join(here, name), path.join(dir, name));
  // A pretended tool in the place of ./habits: no right to click, and Safari hangs.
  fs.writeFileSync(path.join(dir, "habits"), `#!${process.execPath}
const [what, ...words] = process.argv.slice(2), value = (name) => words[words.indexOf("--" + name) + 1], rights = { accessibility: false, events: false, screen: true, heldBy: "agent" }, mac = { os: "26.1.0", arch: "arm64", virtual: true };
if (what === "rights") { console.log(JSON.stringify({ rights, mac })); process.exit(0); }
const write = () => require("node:fs").writeFileSync(value("out"), JSON.stringify({ mac, load: value("load"), rights, counts: [], times: [{ habit: "start.first.window", where: "calculator", all: [812] }], notes: [{ where: "rights", why: "no right to click or to read the tree", times: 1 }], scenes: [{ scene: "starts", pass: 0, ms: 900, cut: false }] }));
if (!words.includes("safari")) { write(); console.log(JSON.stringify({ scene: "safari", pass: 0, limit: 200 })); setInterval(() => {}, 1000); } else process.exit(3);
`, { mode: 0o755 });
  const { RUNNER_ENVIRONMENT, ...env } = process.env, sh = (...words) => require("node:child_process").spawnSync("/bin/bash", ["run.sh", ...words], { cwd: dir, encoding: "utf8", env, timeout: 20_000 });
  const ran = sh("measure", "0.001"); assert.equal(ran.status, 0, ran.stderr);
  const { stdout } = sh("report"), text = (name) => fs.readFileSync(path.join(dir, "results", name), "utf8");
  assert.match(stdout, /\*\*Missing: Accessibility, Sending clicks and keys\.\*\*/); assert.match(stdout, /start\.first\.window \| calculator \| 1 \| 812/); assert.match(stdout, /quiet: safari hung and was ended after 0\.2 s/);
  assert.match(text("rights.txt"), /Accessibility: MISSING[^]*Screen Recording: allowed/); assert.match(text("notes.txt"), /safari hung/); assert.equal(JSON.parse(text("run.json")).finished, true);
});
