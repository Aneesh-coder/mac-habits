"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { join, mostLost, safeFrom, limits, table } = require("../report.js");
const file = (over) => ({ mac: { os: "27.0.1", arch: "arm64", virtual: true }, load: "quiet", notes: [], times: [{ habit: "late.tree", where: "calculator", all: [30, 10, 20] }],
  counts: [[0, 0], [20, 7], [30, 10], [50, 10]].map(([x, arrived]) => ({ habit: "click.hold", where: "appkit", x, unit: "ms", sent: 10, arrived })), ...over });

test("the limit is where nothing is lost there and above", () => {
  assert.equal(safeFrom(new Map([[0, { sent: 5, arrived: 0 }], [10, { sent: 5, arrived: 5 }], [20, { sent: 5, arrived: 4 }], [30, { sent: 5, arrived: 5 }]])).safe, 30);
  assert.equal(safeFrom(new Map([[0, { sent: 5, arrived: 5 }], [30, { sent: 5, arrived: 4 }]])).safe, null);
});
test("a double click is the other way round: up to a pause, not from one on", () => {
  const pairs = (list) => file({ counts: list.map(([x, arrived]) => ({ habit: "double.gap.counted", where: "raw", x, unit: "ms", sent: 5, arrived })) });
  const text = table(join([pairs([[100, 5], [450, 5], [500, 0], [600, 0]])])); assert.match(text, /double\.gap\.counted \| raw \| up to 450 ms \| 10 \|/);
  assert.match(table(join([pairs([[100, 4], [450, 5]])])), /raw \| at no value \| 0 \| - \|/);
});
test("the values without a try stand in the notes by name, and joined runs fill them up", () => {
  const planned = [{ habit: "click.hold", where: "appkit", unit: "ms", all: [0, 20, 30, 50, 80, 120] }, { habit: "double.far.counted", where: "raw", unit: "px", all: [4, 1] }];
  const got = say(put({ "rights.json": may(), "quiet-1.json": file({ planned }) }), "--write");
  assert.match(got.notes, /Missing, planned but without a try that counts:\n    click\.hold, appkit: 80, 120 ms\n    double\.far\.counted, raw: 1, 4 px \(all of them\)/); assert.match(got.table, /Values without a try that counts: 4\. notes\.txt/);
  const rest = file({ planned, counts: [80, 120].map((x) => ({ habit: "click.hold", where: "appkit", x, unit: "ms", sent: 1, arrived: 1 })) });
  assert.deepEqual(limits(join([file({ planned }), rest]))[0].missing.map((m) => m.habit), ["double.far.counted"]);
  assert.doesNotMatch(say(put({ "rights.json": may(), "quiet-1.json": file() }), "--write").notes, /Missing/);
});
test("few tries promise little", () => {
  assert.ok(mostLost(0, 5) > 0.4); assert.ok(mostLost(0, 20) < 0.17 && mostLost(0, 20) > 0.15); assert.ok(mostLost(0, 1000) < 0.005); assert.equal(mostLost(0, 0), 1);
});
test("the same kind of Mac is joined, another load is not", () => {
  const macs = limits(join([file(), file(), file({ load: "busy" })]));
  assert.equal(macs.length, 2);
  const quiet = macs.find(({ load }) => load === "quiet"), hold = quiet.counts[0];
  assert.deepEqual(hold.line.find(([x]) => x === 20), [20, 14, 20, 20]); assert.equal(hold.safe, 30); assert.equal(hold.tries, 40);
  assert.equal(quiet.times[0].n, 6); assert.equal(quiet.times[0].p50, 20); assert.equal(quiet.times[0].max, 30);
});
test("the table says it, also with nothing measured", () => {
  assert.match(table(join([file({ notes: [{ where: "safari", why: "no window", times: 2 }] })])), /click\.hold \| appkit \| from 30 ms \| 20 \|[^]*Not measured: safari: no window \(2\)/);
  assert.match(table(join([file({ counts: [], times: [] })])), /macOS 27\.0\.1 arm64 virtual quiet/);
});
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const put = (files) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "habits-report-")); for (const [name, what] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), typeof what === "string" ? what : JSON.stringify(what)); return dir; };
const say = (dir, ...more) => { const { stdout, stderr, status } = spawnSync(process.execPath, [path.join(__dirname, "../report.js"), dir, ...more], { encoding: "utf8" }), read = (name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), "utf8") : null); return { stdout, stderr, status, rights: read("rights.txt"), notes: read("notes.txt"), table: read("table.md") }; };
const may = (over) => ({ rights: { accessibility: true, events: true, screen: true, heldBy: "agent", ...over }, mac: file().mac });
test("a missing right is said plainly in the table and in both files, and the table is there all the same", () => {
  const none = file({ counts: [], notes: [{ where: "rights", why: "no right to click", times: 1 }], times: [{ habit: "start.first.window", where: "safari", all: [900] }], scenes: [{ scene: "starts", pass: 0, ms: 4000, cut: false }] });
  const got = say(put({ "rights.json": may({ accessibility: false, events: false }), "run.json": { minutes: 2, notes: [], finished: true }, "quiet-1.json": none }), "--write");
  assert.equal(got.status, 0, got.stderr); assert.match(got.stdout, /Missing: Accessibility, Sending clicks and keys/); assert.match(got.stdout, /start\.first\.window \| safari/); assert.equal(got.table, got.stdout);
  assert.match(got.rights, /Accessibility: MISSING/); assert.match(got.rights, /Screen Recording: allowed/); assert.match(got.rights, /agent/); assert.match(got.notes, /rights: no right to click/); assert.match(got.notes, /starts: 4 s/);
  assert.equal(say(put({ "rights.json": may({ screen: false }), "quiet-1.json": none }), "--missing").status, 1);
  assert.equal(say(put({ "rights.json": may(), "quiet-1.json": none }), "--missing").status, 0);
});
test("what hung stands in the notes and in the table", () => {
  const got = say(put({ "rights.json": may(), "run.json": { minutes: 2, finished: false, notes: [{ load: "quiet", where: "safari", why: "hung and was ended after 50 s" }] }, "quiet-1.json": file({ scenes: [{ scene: "hold", pass: 0, ms: 6100, cut: true }, { scene: "hold", pass: 1, ms: 5900, cut: false }] }), "check.txt": "ok   one\nWRONG two  (3 ms)\n1 wrong.\n" }), "--write");
  assert.match(got.stdout, /All rights are there/); assert.match(got.stdout, /safari hung and was ended after 50 s/); assert.match(got.notes, /quiet: safari hung/); assert.match(got.notes, /WRONG two/); assert.match(got.notes, /not finished/);
  assert.match(got.notes, /hold: 12 s in 2 turns, out of time in 1/);
});
test("nothing at all, or a torn file, is still an answer", () => {
  const got = say(put({}), "--write"); assert.equal(got.status, 0, got.stderr); assert.match(got.stdout, /no numbers/i); assert.match(got.rights, /could not be asked/); assert.match(got.notes, /no numbers/i);
  assert.equal(say(put({}), "--missing").status, 1);
  const torn = say(put({ "quiet-1.json": "{\"mac\":", "rights.json": may() }), "--write"); assert.equal(torn.status, 0, torn.stderr); assert.match(torn.notes, /quiet-1\.json can't be read/);
});
test("the table says how much could still be lost, and tries are tries, not letters", () => {
  const f = file({ counts: [{ habit: "keys.after.window", where: "textedit", x: 400, unit: "ms", sent: 80, arrived: 80, tries: 10 }] }), [mac] = limits(join([f]));
  assert.equal(mac.counts[0].tries, 10); assert.ok(mac.counts[0].most > 0.25); assert.match(table(join([f])), /400 ms \| 10 \| 28 % \|/);
});
