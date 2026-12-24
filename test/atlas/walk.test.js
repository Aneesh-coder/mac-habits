"use strict";
// The whole way through made-up apps with a pretended driver. Nothing on the Mac is touched.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { Walk, Driver, menuNews, fileName, text } = require("../../atlas/walk.js"), { veil } = require("../../atlas/shape.js"), { read, index, missing } = require("../../atlas/index.js");
const base = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-test-")); test.after(() => fs.rmSync(base, { recursive: true }));
let n = 0;
async function go(places, { flags = [], ...more } = {}) {
  const folder = path.join(base, String(++n)), log = path.join(base, n + ".log"); fs.writeFileSync(log, ""); process.env.PRETEND_LOG = log;
  const walk = new Walk({ command: [process.execPath, path.join(__dirname, "pretend.js"), ...flags], folder, find: 300, hide: veil([["user", "adalove"]]), words: { page: "http://127.0.0.1:1" }, ...more });
  const went = await walk.all(places), run = JSON.parse(fs.readFileSync(path.join(folder, "run.json"), "utf8"));
  return { went, run, folder, orders: fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)), file: (name) => JSON.parse(fs.readFileSync(path.join(folder, "states", name), "utf8")) };
}
const box = (states, more) => ({ name: "box", app: "example.box", limit: 60, states, ...more });
test("states are written down one after the other, each with what is new", async () => {
  const { went, run, folder, file } = await go([box([
    { name: "first page", do: [], need: { role: "AXWindow" }, tries: false },
    { name: "as list", do: [["menu", /^View$/, /^as List$/]], need: { role: "AXRadioButton", name: "Tab 2", value: "1" }, tries: false },
    { name: "sheet", do: [["press", { role: "AXButton", name: "ask" }], ["wait", 20]], need: { role: "AXSheet" }, tries: false }, { name: "typed", do: [["keys", "escape"], ["type", "$page"]], picture: false, tries: false }])]);
  assert.equal(went, "done"); assert.equal(run.finished, true); assert.deepEqual(run.places[0].states.map((s) => s.file), ["box-01-first-page.json", "box-02-as-list.json", "box-03-sheet.json", "box-04-typed.json"]); assert.deepEqual(run.places[0].notes, []);
  const first = file("box-01-first-page.json"); assert.deepEqual(first.ms.opened, { window: 40, tree: 60, still: 31, look: 2 }); assert.equal(first.reached, true); assert.equal(first.counts.AXGroup, 1); assert.ok(!first.elements.some((e) => e.role === "AXGroup" || "ref" in e));
  assert.equal(first.elements.find((e) => e.role === "AXStaticText").name, "The user of this is (user), page 1"); assert.deepEqual(first.menus.map((m) => m.path.join(">") + (m.keys ? " " + m.keys : "")), ["File", "File>New cmd+n", "File>Delete", "View", "View>as List shift+cmd+2"]);
  assert.deepEqual(first.windows, [{ i: 0, role: "AXWindow", sub: "AXStandardWindow", name: "Box", at: [50, 50], size: [500, 400] }]);
  const second = file("box-02-as-list.json"); assert.deepEqual(second.how, [{ menu: ["View", "as List"] }]); assert.deepEqual(second.changed.filter((c) => "value" in c.is).map((c) => [c.name, c.was.value, c.is.value]), [["Tab 1", 1, 0], ["Tab 2", 0, 1]]); assert.deepEqual(second.menuNews.marks, [["View > as List", "", "✓"]]); assert.equal(second.menus, undefined);
  const third = file("box-03-sheet.json"); assert.deepEqual(third.came.map((c) => c.role), ["AXSheet", "AXButton"]); assert.equal(third.news.came, 2); assert.equal(third.ms.first, 12); assert.deepEqual(third.menuNews.off, ["File > New"]); assert.deepEqual(third.how, [{ press: { role: "AXButton", name: "Ask" } }]);
  const last = file("box-04-typed.json"); assert.equal(last.elements.find((e) => e.role === "AXTextArea").value, "http://127.0.0.1:1"); assert.equal(last.picture, undefined); assert.deepEqual(fs.readdirSync(path.join(folder, "pictures")).length, 3);
  const said = index(read([folder])); assert.match(said, /## macOS 27\.0 arm64, a virtual Mac/); assert.match(said, /window after 40 ms, in the tree after 60 ms/); assert.match(said, /\[sheet\]\(states\/box-03-sheet\.json\) \[picture\]\(pictures\/box-03-sheet\.jpg\) \| presses Ask \|/); assert.deepEqual(missing(read([folder])), []);
});
test("controls are clicked, asked for their action, and put back; what is called Delete is left alone", async () => {
  const page = { told: [] }, { file, orders, folder } = await go([box([{ name: "first page", do: [] }], { own: true })], { page });
  const { tries } = file("box-01-first-page.json"); assert.deepEqual(tries.map((t) => [t.kind, t.name, t.again]), [["tab", "Tab 2", "one"], ["check box", "Tick", "one"], ["pop-up menu", "Size", "one"]]);
  assert.deepEqual(tries[0].tried, [{ how: "click", did: "worked", ms: 21.4, state: ["Value 0", "Value 1"], told: [] }, { how: "AXPress", did: "worked", ms: 21.4, state: ["Value 0", "Value 1"], told: [] }]);
  assert.deepEqual(tries[2].items, ["Small", "Large"]); assert.ok(tries.every((t) => !t.back)); assert.equal(orders.filter((o) => o.do === "try").length, 6);
  assert.match(index(read([folder])), /\| tab \| 1 \| 1 of 1 \| 1 of 1 \| 21\.4 \| 21\.4 \| one: 1 \|/);
});
test("what doesn't go back as it was is said, and nothing more is tried there", async () => {
  const { file } = await go([box([{ name: "first page", do: [] }], { own: true })], { page: { told: [] }, flags: ["--stubborn"] });
  const { tries } = file("box-01-first-page.json"); assert.deepEqual(tries.map((t) => t.kind), ["tab", "check box"]); assert.match(tries[1].back, /did not go back/);
});
test("places that are only looked at are never tried, and nothing in the plan's way can press what is called Delete", async () => {
  const { orders, run, file } = await go([box([{ name: "first page", do: [] }, { name: "no", do: [["press", { name: "Delete all" }]] }, { name: "neither", do: [["menu", "File", "Delete"]] }, { name: "missing", do: [["click", { role: "AXButton", name: "Nowhere" }]] }, { name: "second way", do: [["press", { name: "Nowhere" }]], or: [["press", { name: "Ask" }]], need: { role: "AXSheet" } }], { look: true })]);
  assert.ok(!orders.some((o) => o.do === "try")); assert.deepEqual(run.places[0].notes, ["no: not reached, Delete all is never pressed", "neither: not reached, Delete is never pressed", "missing: not reached, no AXButton called Nowhere"]);
  const second = file("box-02-second-way.json"); assert.equal(second.reached, true); assert.match(second.notes.join(), /second was tried/);
});
test("a page that welcomes is written down and passed, a password is where it ends", async () => {
  const { run, file } = await go([{ name: "greets", app: "example.greets", limit: 60, states: [{ name: "first page", do: [], tries: false }] }, { name: "locked", app: "example.locked", limit: 60, states: [{ name: "first page", do: [] }, { name: "never", do: [["keys", "cmd+n"]] }] }]);
  assert.deepEqual(run.places[0].states.map((s) => s.name), ["welcome 1", "first page"]); assert.deepEqual(run.places[0].notes, ['a page that welcomes was passed with "Continue"']); assert.ok(file("greets-02-first-page.json").elements.some((e) => e.name === "Inside"));
  const locked = file("locked-01-first-page.json"); assert.match(locked.asks, /field for a password/); assert.match(run.places[1].notes[0], /so it was left/); assert.deepEqual(run.places[1].missing, ["never"]);
});
test("a welcome that is an agreement is not passed, and the next place goes on", async () => {
  const { run, orders } = await go([{ name: "terms", app: "example.terms", limit: 60, states: [{ name: "first page", do: [] }] }, box([{ name: "first page", do: [], tries: false }])]);
  assert.match(run.places[0].notes[0], /welcome 1: it wants an agreement/); assert.deepEqual(run.places[0].missing, ["first page"]); assert.ok(!orders.some((o) => ["press", "click", "try"].includes(o.do))); assert.deepEqual(orders.filter((o) => o.do === "keys").map((o) => o.keys), ["escape"]); assert.equal(run.places[1].states.length, 1);
});
test("no key is sent while another program is in front", async () => {
  const { run, orders } = await go([box([{ name: "first page", do: [], tries: false }, { name: "typed", do: [["type", "hello\n"]] }, { name: "keys", do: [["keys", "cmd+w"]] }, { name: "as list", do: [["menu", "View", "as List"]], tries: false }])], { flags: ["--behind"] });
  assert.ok(!orders.some((o) => ["keys", "type"].includes(o.do))); assert.ok(run.places[0].notes.includes("typed: not reached, it was not in front, so no key was sent")); assert.deepEqual(run.places[0].states.map((s) => s.name), ["first page", "as list"]);
});
test("an app that hangs is left, with a new driver for the next one", async (t) => {
  const ask = Driver.prototype.ask; Driver.prototype.ask = function (order) { return ask.call(this, order, order.do === "read" ? -5500 : 3000); }; t.after(() => (Driver.prototype.ask = ask));
  const { went, run } = await go([{ name: "stuck", app: "example.stuck", limit: 60, states: [{ name: "first page", do: [] }] }, { name: "absent", app: "example.absent", limit: 60, states: [{ name: "first page", do: [] }] }, box([{ name: "first page", do: [], tries: false }])]);
  assert.equal(went, "done"); assert.match(run.places[0].notes[0], /left, because .*"read" had no answer/); assert.deepEqual(run.places[0].missing, ["first page"]); assert.deepEqual(run.places[1].notes, ["not on this Mac"]); assert.equal(run.places[2].states.length, 1);
});
test("an app without anything in the tree, and no time", async () => {
  const { run } = await go([{ name: "nothing", app: "example.nothing", limit: 60, states: [{ name: "first page", do: [], need: { role: "AXWindow" } }, { name: "later", do: [["keys", "cmd+n"]] }] }]); assert.match(run.places[0].notes.join(), /nothing of it is in the tree/); assert.deepEqual(run.places[0].missing, ["later"]);
  assert.match((await go([box([{ name: "first page", do: [] }])], { stop: performance.now() + 1000 })).run.notes[0], /not visited/);
  assert.match((await go([box([{ name: "one", do: [] }], { limit: 1 })])).run.places[0].notes.join(), /time was over before "one"/);
});
test("without a right, or on somebody's own Mac, nothing is opened", async () => {
  const blind = await go([box([{ name: "first page", do: [] }])], { flags: ["--blind"] }); assert.equal(blind.went, "rights"); assert.ok(!blind.orders.some((o) => o.do === "open")); assert.match(missing(read([blind.folder])).join(), /Accessibility.*No state was written down/s);
  const own = await go([box([{ name: "first page", do: [] }])], { flags: ["--deny"] }); assert.equal(own.went, "tests"); assert.deepEqual(own.orders.map((o) => o.do), ["hello", "screen"]);
  await assert.rejects(new Driver([path.join(base, "no such driver")]).ask({ do: "hello" }), /did not start \(ENOENT\)/);
});
test("small things", () => {
  assert.equal(fileName("system settings", "03", "Wi-Fi & more"), "system-settings-03-wi-fi-more"); assert.deepEqual(JSON.parse(text({ a: 1, b: undefined, c: [{ x: 1 }, { x: 2 }], d: [] })), { a: 1, c: [{ x: 1 }, { x: 2 }], d: [] });
  assert.deepEqual(menuNews([{ path: ["File", "Old"] }, { path: ["File", "Save"], off: true }], [{ path: ["File", "Save"] }, { path: ["File", "New"] }]), { came: ["File > New"], went: ["File > Old"], on: ["File > Save"], off: [], marks: [] });
});
