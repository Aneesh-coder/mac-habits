"use strict";
// Under which value a try counts: always under the time that it really was, never under one that looks better.
const test = require("node:test"), assert = require("node:assert/strict");
const { near, reached, join, limits, table, notesText } = require("../report.js");
const HOLDS = [0, 1, 3, 5, 10, 15, 20, 30, 50, 80, 120], ROW = [0, 10, 30, 60, 120, 250];
const planned = [{ habit: "click.hold", where: "appkit", unit: "ms", all: HOLDS }, { habit: "double.gap.counted", where: "raw", unit: "ms", all: [30, 100, 450, 500] }, { habit: "double.far.counted", where: "raw", unit: "px", all: [1, 20] },
  { habit: "keys.after.window", where: "appkit", unit: "ms", all: [0, 20, 50] }, { habit: "sheet.click", where: "appkit", unit: "ms", all: [0, 20, 50, 100] }, ...[0, 20, 80].map((h) => ({ habit: `calculator.row.hold${h}`, where: "calculator", unit: "ms", all: ROW }))];
const file = (tries) => ({ form: 3, mac: { os: "26.7.3", arch: "arm64", virtual: true }, load: "quiet", notes: [], times: [], scenes: [], planned, tries });
const hold = (x, real, arrived = 1) => ({ habit: "click.hold", where: "appkit", unit: "ms", x, real: [real], sent: 1, arrived });
const row = (h, x, real, held, arrived = 6) => ({ habit: `calculator.row.hold${h}`, where: "calculator", unit: "ms", x, real, hold: held, sent: 6, arrived });
const say = (tries) => { const files = [file(tries)], [mac] = limits(join(files)); return { mac, of: (habit) => mac.counts.find((c) => c.habit === habit), table: table(join(files)), notes: notesText({ files, runs: [], torn: [], checks: [], rights: [] }) }; };

test("a pause reaches the value below it, never the one above it", () => {
  assert.equal(reached(HOLDS, 55.58), 50); assert.equal(reached(HOLDS, 79.99), 50); assert.equal(reached(HOLDS, 80), 80); assert.equal(reached(HOLDS, 900), 120); assert.equal(reached([30, 100], 12), null);
  assert.ok(near(3.9, 0) && !near(4, 0) && near(269, 250) && !near(276, 250));
});
test("a click that was held longer than meant counts under what it was, and is said", () => {
  const { mac, of, table: text, notes } = say([hold(20, 20.01), hold(20, 55.58), hold(5, 13)]), c = of("click.hold");
  assert.deepEqual(c.line, [[10, 1, 1, 1], [20, 1, 1, 1], [50, 1, 1, 1]]); assert.deepEqual(mac.late, { "click.hold, appkit": 2 });
  assert.match(text, /20: 1\/1, 50: 1\/1 \(really 55\.6 to 55\.6 ms\)/); assert.match(text, /came later than meant and count under the time they really had: 2\./); assert.match(notes, /came later than meant[^\n]*\n    click\.hold, appkit: 2\n/);
  assert.ok(mac.missing.find((m) => m.habit === "click.hold").values.includes(5), "nothing was tried with 5 ms");
});
test("the limit doesn't look better than what was tried: only a hold of 79 ms was shown, so it isn't 50", () => {
  assert.equal(say([hold(20, 20, 0), hold(50, 79), hold(80, 80)]).of("click.hold").safe, 79);
  assert.equal(say([hold(20, 20, 0), hold(50, 50.2), hold(50, 79), hold(80, 80)]).of("click.hold").safe, 50);
  assert.equal(say([hold(20, 55, 0), hold(80, 80)]).of("click.hold").safe, 80, "lost with 55 ms is lost with 50, too");
});
test("a pair that came later than meant counts under the shorter pause, which is the easier one", () => {
  const pair = (x, real, arrived) => ({ habit: "double.gap.counted", where: "raw", unit: "ms", x, real: [real], sent: 1, arrived });
  const c = say([pair(30, 30, 1), pair(30, 130, 1), pair(450, 470, 1), pair(450, 590, 0)]).of("double.gap.counted");
  assert.deepEqual(c.line, [[30, 1, 1, 1], [100, 1, 1, 1], [450, 1, 1, 1], [500, 0, 1, 1]]); assert.equal(c.safe, 450);
});
test("a sheet's click counts under a planned value, and the limit is the time it really was", () => {
  const sheet = (x, real, arrived) => ({ habit: "sheet.click", where: "appkit", unit: "ms", x, real: [real], sent: 1, arrived });
  const c = say([sheet(0, 6, 0), sheet(20, 71.2, 1), sheet(100, 100, 1)]).of("sheet.click"); assert.deepEqual(c.line.map(([x]) => x), [0, 50, 100]); assert.equal(c.safe, 72);
});
test("a row of the Calculator counts only when all its pauses and all its holds lie near one value", () => {
  const even = (v) => [v, v + 0.4, v + 1, v, v + 3], six = (v) => [...even(v), v];
  const { mac, of, table: text, notes } = say([row(20, 30, even(30), six(20)), row(20, 30, [30, 31, 96.5, 30, 30], six(20)), row(0, 10, even(61), six(20.5)), row(80, 120, even(120), [80, 80, 80, 80, 80, 131]), row(80, 0, [0.2, 0.2, 0.3, 0.2, 0.2], six(80), 2)]);
  assert.deepEqual(of("calculator.row.hold20").line, [[30, 6, 6, 1], [60, 6, 6, 1]]); assert.deepEqual(of("calculator.row.hold80").line, [[0, 2, 6, 1]]); assert.equal(of("calculator.row.hold0"), undefined);
  assert.equal(mac.uneven.length, 2); assert.deepEqual(mac.uneven[0].real, [30, 96.5]); assert.deepEqual(mac.late, { "calculator.row.hold0, calculator": 1 });
  assert.match(text, /Tries that count for no value: 2\./); assert.match(notes, /calculator\.row\.hold20, calculator, meant 30 ms: pauses 30 to 96\.5 ms, held 20 to 23 ms, 6 of 6 arrived/); assert.match(notes, /held 80 to 131 ms/);
});
test("letters count under the real pause before the first one, if the others came as they should", () => {
  const word = (x, real, others) => ({ habit: "keys.after.window", where: "appkit", unit: "ms", x, real: [real], beside: [{ meant: 12, real: others }], sent: 8, arrived: 8 });
  const { mac, of, notes } = say([word(0, 24, [12, 12.2]), word(50, 50, [12, 61])]); assert.deepEqual(of("keys.after.window").line, [[20, 8, 8, 1]]); assert.equal(mac.uneven.length, 1); assert.match(notes, /meant 50 ms: pauses 50 to 50 ms, the others 12 to 61 ms/);
});
test("for the distance of a double click the time only has to be far from its limit", () => {
  const far = (gap) => ({ habit: "double.far.counted", where: "raw", unit: "px", x: 20, real: [20], beside: [{ meant: 80, real: [gap], most: 300 }], sent: 1, arrived: 1 });
  const { mac, of, notes } = say([far(80), far(180), far(400)]); assert.deepEqual(of("double.far.counted").line, [[20, 2, 2, 2]]); assert.equal(mac.uneven.length, 1); assert.match(notes, /meant 20 px: pauses beside it 400 to 400 ms/);
});
test("only a try without a real time is left out, with a note", () => {
  const { mac, of, table: text, notes } = say([{ ...hold(20, 0), real: [] }, hold(30, 30)]); assert.deepEqual(of("click.hold").line, [[30, 1, 1, 1]]); assert.deepEqual(mac.unknown, { "click.hold, appkit": 1 });
  assert.match(text, /count for no value: 1\./); assert.match(notes, /real time is not known[^\n]*\n    click\.hold, appkit: 1\n/);
});
test("no try gets lost, and an older file with counts is joined with a new one", () => {
  const tries = HOLDS.flatMap((x) => [hold(x, x + 0.1), hold(x, x + 40, x % 2)]), old = { mac: file([]).mac, load: "quiet", notes: [], times: [], counts: [{ habit: "click.hold", where: "appkit", x: 50, unit: "ms", sent: 2, arrived: 1, tries: 2 }] };
  const [mac] = limits(join([file(tries), old])); assert.equal(mac.counts[0].line.reduce((n, [, , , t]) => n + t, 0), tries.length + 2);
});
