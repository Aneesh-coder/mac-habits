"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib");
const { PLACES, PARTS, MOST, never, WAYS_ON, split, chosen } = require("../../atlas/places.js"), { shape, find, shortcut, menuList, findItem, difference, veil, asks } = require("../../atlas/shape.js"), tries = require("../../atlas/tries.js"), { png, pdf } = require("../../atlas/examples.js"), { index, nameless, doing } = require("../../atlas/index.js"), { serve } = require("../../web/atlas.js");
const raw = (list) => list.map(([up, role, more = {}]) => ({ up, role, level: 0, at: [10, 10], size: [50, 20], on: true, ...more }));

/* The plan. */
test("every place is in one part, and no part is longer than a runner has time for", () => {
  const parts = split(); assert.equal(parts.length, PARTS); assert.deepEqual(parts.flatMap((p) => p.places.map((x) => x.name)).sort(), PLACES.map((p) => p.name).sort()); assert.equal(new Set(PLACES.map((p) => p.name)).size, PLACES.length);
  for (const p of parts) assert.ok(p.seconds <= MOST && p.seconds > MOST / 2, String(p.seconds)); assert.throws(() => split(PLACES, 2), /more parts/);
  assert.deepEqual(chosen("finder, safari").map((p) => p.name), ["finder", "safari"]); assert.equal(chosen("all").length, PLACES.length); assert.deepEqual(chosen("2"), parts[1].places); assert.throws(() => chosen("99"), /parts/); assert.throws(() => chosen("netscape"), /no place is called/);
});
test("the workflow offers exactly these parts, starts by hand only, and its steps fit", () => {
  const yml = fs.readFileSync(path.join(__dirname, "../../.github/workflows/atlas.yml"), "utf8"), numbers = Array.from({ length: PARTS }, (_, i) => String(i + 1));
  assert.ok(yml.includes(`options: [${numbers.map((n) => `'${n}'`).join(", ")}, all]`)); assert.ok(yml.includes(`'[${numbers.map((n) => `"${n}"`).join(",")}]'`)); assert.doesNotMatch(yml, /schedule|push:|pull_request|secrets\./);
  const visit = +/name: Visit the apps[^]*?timeout-minutes: (\d+)/.exec(yml)[1]; assert.ok(visit * 60 >= MOST + 60 + 30, "the visit ends by itself before the step is ended");
  const used = (file) => [...fs.readFileSync(path.join(__dirname, "../../.github/workflows", file), "utf8").matchAll(/uses: (\S+)/g)].map((m) => m[1]); assert.deepEqual(used("atlas.yml"), used("measure.yml"));
});
test("every step can be done, and none presses what could do harm", () => {
  const kinds = { keys: "string", type: "string", menu: null, press: "object", click: "object", right: "object", twice: "object", open: "string", url: "string", wait: "number", front: null };
  for (const place of PLACES) {
    assert.ok(place.limit > 0 && (place.app || place.bars) && place.states.length, place.name); assert.equal(new Set(place.states.map((s) => s.name)).size, place.states.length, place.name);
    for (const state of place.states) for (const [what, ...more] of [...state.do, ...(state.or ?? []), ...(place.after ?? [])]) {
      const at = `${place.name}/${state.name}: ${what}`; assert.ok(what in kinds, at); if (kinds[what]) assert.equal(typeof more[0], kinds[what], at);
      const word = (one) => String(one instanceof RegExp ? one.source : one ?? "").replace(/[\\^$?:()]/g, " ");
      if (what === "menu") { assert.ok(more.length >= 2, at); assert.ok(!never(word(more.at(-1)), "AXMenuItem"), at); }
      if (kinds[what] === "object") { assert.ok(more[0].name || more[0].id || more[0].text, at); for (const name of [more[0].name].flat()) assert.ok(!never(word(name), more[0].role), at); }
      if (what === "keys") { const known = /^(?:(?:ctrl|alt|shift|cmd)\+)*(?:[a-z0-9]|[-=[\]\\;',./`]|return|tab|space|delete|escape|left|right|down|up|home|end|pageup|pagedown)$/; assert.match(more[0], known, at); assert.doesNotMatch(more[0], /cmd\+(?:shift\+)?(?:delete|q)$|cmd\+shift\+q/, at); }
    }
  }
  for (const word of ["Delete", "Erase…", "Sign In", "Allow", "Turn Off", "Empty Trash", "Restart…"]) assert.ok(never(word), word); for (const word of [...WAYS_ON, "Format"]) assert.ok(!never(word, "AXMenuBarItem"), word); for (const word of WAYS_ON) assert.ok(!never(word, "AXButton"), word);
  for (const name of ["system settings", "settings 1", "settings 2", "disk utility", "mail", "messages"]) { const p = PLACES.find((x) => x.name === name); if (p) assert.equal(p.look, true, name); }
  assert.equal(PLACES.filter((p) => p.own).length, 1); for (const s of PLACES.filter((p) => p.name.startsWith("settings")).flatMap((p) => p.states)) assert.ok(s.do.every(([what]) => what === "url"), s.name);
});

/* What is written down. */
test("names come from where they are, and it is said from where", () => {
  const { elements, counts } = shape(raw([[-1, "AXWindow", { title: "Box" }], [0, "AXGroup"], [1, "AXButton", { says: "Share" }], [1, "AXButton"], [3, "AXStaticText", { value: "Inner words" }], [1, "AXTextField", { hint: "Search", value: "" }], [1, "AXStaticText", { value: "Hello\n there" }], [1, "AXButton", { sub: "AXCloseButton" }], [1, "AXGroup", { does: ["AXPress"] }], [8, "AXImage", { says: "A cat" }], [1, "AXPopUpButton", { label: "Size", value: "Large", does: ["Name:Pick\nTarget:0x0\nSelector:(null)", "AXShowMenu"] }], [1, "AXCheckBox", { title: "On", value: 1, on: false, focus: true, id: "tick" }], [0, "AXMenuItem"]]));
  assert.deepEqual(elements.map((e) => [e.role, e.name, e.from ?? null, e.in]), [["AXWindow", "Box", "title", null], ["AXButton", "Share", "description", 0], ["AXButton", "Inner words", "text inside", 0], ["AXStaticText", "Inner words", "value", 2], ["AXTextField", "Search", "placeholder", 0], ["AXStaticText", "Hello there", "value", 0], ["AXButton", "Close", "kind", 0], ["AXGroup", "A cat", "text inside", 0], ["AXImage", "A cat", "description", 7], ["AXPopUpButton", "Size", "label", 0], ["AXCheckBox", "On", "title", 0]]);
  assert.deepEqual(elements[9].does, ["Pick", "AXShowMenu"]); assert.deepEqual([elements[10].off, elements[10].focused, elements[10].id, elements[10].value], [true, true, "tick", 1]); assert.equal(elements[5].value, undefined); assert.equal(counts.AXGroup, 2); assert.deepEqual(nameless({ elements }), [0, 0, 6]);
});
test("a long list says how long it really is", () => { const { elements } = shape(raw([[-1, "AXList", { kids: 400 }], [0, "AXStaticText", { value: "1" }], [0, "AXStaticText", { value: "2" }]])); assert.equal(elements[0].kids, 400); assert.equal(shape(raw([[-1, "AXList", { kids: 1 }], [0, "AXStaticText", { value: "1" }]])).elements[0].kids, undefined); });
test("elements are found by role, name, value and what holds them, the visible ones first", () => {
  const { elements } = shape(raw([[-1, "AXWindow", { title: "W" }], [0, "AXToolbar"], [1, "AXButton", { title: "Tabs", size: [0, 0] }], [1, "AXButton", { title: "tabs" }], [0, "AXButton", { title: "Tabs" }], [0, "AXTextField", { value: "letter.txt" }], [0, "AXButton", { says: "Don’t Allow" }], [0, "AXButton", { title: "Export..." }]]));
  assert.deepEqual(find(elements, { role: "AXButton", name: "Tabs" }).map((e) => e.i), [3, 4, 2]); assert.deepEqual(find(elements, { name: "Tabs", in: { role: "AXToolbar" } }).map((e) => e.i), [3, 2]); assert.equal(find(elements, { name: /^letter/ }).length, 0); assert.equal(find(elements, { text: /^letter/ })[0].i, 5); assert.equal(find(elements, { value: "letter.txt" }).length, 1);
  assert.equal(find(elements, { name: "Don't Allow" }).length, 1); assert.equal(find(elements, { name: /^Don't/ }).length, 1); assert.equal(find(elements, { name: "Export…" }).length, 1); assert.equal(find(elements, { id: /x/ }).length, 0);
});
test("shortcuts are said as a step writes them", () => {
  for (const [item, keys] of [[{ char: "N", with: 0 }, "cmd+n"], [{ char: "F", with: 2 }, "alt+cmd+f"], [{ char: "N", with: 1 }, "shift+cmd+n"], [{ code: 124, with: 4 }, "ctrl+cmd+right"], [{ char: "\b", with: 0 }, "cmd+delete"], [{ code: 122, with: 8 }, "f1"], [{ with: 0 }, undefined], [{ char: "" }, undefined]]) assert.equal(shortcut(item), keys);
  const menus = menuList([{ path: ["View"], on: true, more: true, ref: 0 }, { path: ["View", "as List"], char: "2", with: 0, on: false, mark: "✓", ref: 1 }, { path: ["View", ""], ref: 2 }, { path: ["Edit", "Find", "Find…"], ref: 3 }]);
  assert.deepEqual(menus.map((m) => m.path.join(">")), ["View", "View>as List", "Edit>Find>Find…"]); assert.deepEqual([menus[1].off, menus[1].mark, menus[1].keys], [true, "✓", "cmd+2"]); assert.equal(findItem(menus, [/^View$/, /^as List$/]).ref, 1); assert.equal(findItem(menus, ["Edit", "Find..."]).ref, 3); assert.equal(findItem(menus, ["Edit", "Find", "Find…"]).ref, 3); assert.equal(findItem(menus, ["View", "as Icons"]), undefined);
});
test("the difference names what came, went and changed, also when several are alike", () => {
  const at = (x) => ({ at: [x, 0] }), one = shape(raw([[-1, "AXWindow", { title: "W" }], [0, "AXButton", { title: "A", ...at(0) }], [0, "AXButton", { title: "A", ...at(50) }], [0, "AXStaticText", { value: "total 0", ...at(90) }], [0, "AXCheckBox", { title: "T", value: 0, ...at(5) }]])).elements, two = shape(raw([[-1, "AXWindow", { title: "W" }], [0, "AXButton", { title: "A", ...at(20) }], [0, "AXStaticText", { value: "total 1", ...at(90) }], [0, "AXCheckBox", { title: "T", value: 1, focus: true, ...at(5) }], [0, "AXSheet", at(7)]])).elements;
  const d = difference(one, two); assert.deepEqual(d.came.map((e) => e.role), ["AXSheet"]); assert.deepEqual(d.went.map((e) => [e.role, e.name]), [["AXButton", "A"]]); assert.deepEqual(d.changed, [{ i: 2, role: "AXStaticText", name: "total 1", was: { name: "total 0" }, is: { name: "total 1" } }, { i: 3, role: "AXCheckBox", name: "T", was: { value: 0, focused: null }, is: { value: 1, focused: true } }]); assert.deepEqual(d.numbers, { came: 1, went: 1, changed: 2, moved: 1 });
  assert.deepEqual(difference(one, one).numbers, { came: 0, went: 0, changed: 0, moved: 0 });
});
test("nothing of a person or of one Mac is written down", () => {
  const hide = veil([["home", "/home/ada"], ["user", ["ada", "Ada Example"]], ["this Mac", ["Adas-Mac", ""]], ["serial number", "C02XYZ123"]]);
  assert.equal(hide("Ada Example on Adas-Mac"), "(user) on (this Mac)"); assert.equal(hide("/home/ada/Desktop"), "(home)/Desktop"); assert.equal(hide("Canada, ada, Adam"), "Canada, (user), Adam"); assert.equal(hide("Serial C02XYZ123"), "Serial (serial number)");
  assert.equal(hide("192.168.1.20 and 127.0.0.1:8124, 26.7.3, 3c:22:fb:01:02:03, fe80::1c2b:3d4e:5f60:7a8b, at 12:30:45"), "(address) and 127.0.0.1:8124, 26.7.3, (network card), (address), at 12:30:45"); assert.equal(hide("someone@mail.org, ada@example.com"), "(mail address), (user)@example.com");
  assert.deepEqual(hide({ a: ["ada", 3, null, true], b: { c: "ada" } }), { a: ["(user)", 3, null, true], b: { c: "(user)" } });
});
test("a password or an account is recognized only when somebody asks for it", () => {
  const of = (list) => shape(raw(list)).elements;
  assert.match(asks(of([[-1, "AXWindow"], [0, "AXTextField", { sub: "AXSecureTextField" }]])), /password/); assert.equal(asks(of([[-1, "AXWindow"], [0, "AXTextField", { sub: "AXSecureTextField" }]]), [], { own: true }), null);
  assert.match(asks(of([[-1, "AXWindow", { title: "W" }], [0, "AXSheet"], [1, "AXStaticText", { value: "Sign in with your Apple Account" }]])), /Sign in/); assert.equal(asks(of([[-1, "AXWindow", { title: "W" }], [0, "AXStaticText", { value: "Sign in with your Apple Account" }]])), null); assert.match(asks([], [{ owner: "SecurityAgent" }]), /SecurityAgent/); assert.equal(asks([], [{ owner: "Dock" }]), null);
  const terms = [0, "AXStaticText", { value: "By continuing you agree to this." }], win = [-1, "AXWindow", { title: "W" }]; assert.match(asks(of([win, [0, "AXSheet"], [1, "AXStaticText", { value: "Terms of Use" }]])), /agreement/); assert.match(asks(of([win, [0, "AXStaticText", { value: "Welcome to Fruit" }], terms])), /agreement/);
  assert.equal(asks(of([win, [0, "AXLink", { title: "Terms and Conditions" }]])), null, "a line at the foot of an ordinary window asks nothing");
});

/* Tries. */
test("only harmless controls are chosen, each once, and only with a way back", () => {
  const { elements } = shape(raw([[-1, "AXWindow", { title: "W", at: [0, 0], size: [500, 500] }], [0, "AXTabGroup"], [1, "AXRadioButton", { title: "One", value: 1 }], [1, "AXRadioButton", { title: "Two", value: 0 }], [0, "AXRadioGroup"], [4, "AXRadioButton", { title: "Not in a toolbar", value: 0 }], [0, "AXCheckBox", { title: "Tick", value: 0 }], [0, "AXDisclosureTriangle", { title: "More", value: 0 }], [0, "AXDisclosureTriangle", { title: "Gray", value: 0, on: false }], [0, "AXPopUpButton", { title: "Delete" }], [0, "AXPopUpButton", { title: "Size", at: [900, 10] }], [0, "AXPopUpButton", { title: "Kind" }],
    [0, "AXTextField", { label: "Copies", value: "2", at: [10, 100] }], [0, "AXTextField", { label: "Far", value: "9", at: [10, 400] }], [0, "AXIncrementor", { at: [60, 100] }], [14, "AXButton", { sub: "AXIncrementArrow", at: [60, 100] }], [14, "AXButton", { sub: "AXDecrementArrow", at: [60, 120] }], [0, "AXButton", { title: "Buy" }]]));
  const done = new Set(), got = tries.choose(elements, { done, most: 20 }); assert.deepEqual(got.map((t) => [t.kind, t.e.name]), [["tab", "Two"], ["disclosure triangle", "More"], ["pop-up menu", "Kind"], ["stepper", "Up"]]);
  assert.equal(got[0].back.name, "One"); assert.equal(got[3].watch.name, "Copies"); assert.equal(got[3].back.name, "Down"); assert.deepEqual(tries.choose(elements, { done, most: 20 }), []); assert.deepEqual(tries.choose(elements, { own: true, most: 20 }).map((t) => t.kind).filter((k) => k === "check box"), ["check box"]);
  const twin = [{ role: "AXButton", name: "A", in: null, at: [0, 0], size: [9, 9] }, { role: "AXButton", name: "A", in: null, at: [90, 0], size: [9, 9] }]; assert.equal(tries.nearest(twin, { role: "AXButton", name: "A", at: [80, 0] }), twin[1]); assert.equal(tries.nearest(twin, { role: "AXLink", name: "A" }), undefined);
  assert.equal(tries.again(elements, elements[7]), "one"); assert.equal(tries.again([], elements[7]), "none"); assert.equal(tries.again([...elements, elements[7]], elements[7]), "several"); assert.equal(tries.again(elements, { role: "AXButton", name: "" }), "it has no name");
});
test("the number of a web page's stepper is read from its field, because the stepper itself always says 0", () => {
  const web = [{ i: 0, in: null, role: "AXTextField", name: "Copies", value: "2", at: [88, 377] }, { i: 1, in: 0, role: "AXIncrementor", name: "", value: 0, at: [100, 378] }, { i: 2, in: 1, role: "AXIncrementorArrow", sub: "AXIncrementArrow", name: "Up" }]; assert.equal(tries.stepped(web[2], web), web[0]);
  const own = [{ i: 0, in: null, role: "AXGroup", name: "" }, { i: 1, in: 0, role: "AXIncrementor", name: "", value: 4, at: [100, 378] }, { i: 2, in: 1, role: "AXButton", sub: "AXIncrementArrow", name: "" }]; assert.equal(tries.stepped(own[2], own), own[1]);
});
test("what came of a try, in one line", () => {
  assert.deepEqual(tries.line("click", { ms: 31.26, under: "itself", was: "Value 0", is: "Value 1", alive: true }), { how: "click", did: "worked", ms: 31.3, state: ["Value 0", "Value 1"] });
  assert.deepEqual(tries.line("AXPress", { ms: null, code: "no answer in time", alive: false }), { how: "AXPress", did: "nothing seen", answer: "no answer in time", gone: true }); assert.deepEqual(tries.line("click", { error: "not on the screen" }), { how: "click", did: "not tried", why: "not on the screen" });
});

/* Files, page, index. */
test("the picture and the paper are whole", () => {
  const p = png(8, 4); assert.equal(p.readUInt32BE(16), 8); let at = 8, names = []; while (at < p.length) { const n = p.readUInt32BE(at); names.push(p.toString("latin1", at + 4, at + 8)); if (names.at(-1) === "IDAT") assert.equal(zlib.inflateSync(p.subarray(at + 8, at + 8 + n)).length, (8 * 3 + 1) * 4); if (zlib.crc32) assert.equal(p.readUInt32BE(at + 8 + n), zlib.crc32(p.subarray(at + 4, at + 8 + n))); at += n + 12; } assert.deepEqual(names, ["IHDR", "IDAT", "IEND"]);
  const text = pdf(["A (b)", "C"]).toString("latin1"), table = +/startxref\n(\d+)/.exec(text)[1]; assert.ok(text.startsWith("xref", table)); for (const [i, line] of text.slice(table).split("\n").slice(3, 10).entries()) assert.ok(text.startsWith(`${i + 1} 0 obj`, +line.slice(0, 10)), line); assert.match(text, /\(A \\\(b\\\)\) Tj/);
});
test("the own page has one of everything and remembers what arrived", async () => {
  const server = serve(); await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const at = "http://127.0.0.1:" + server.address().port;
  try {
    const page = await (await fetch(at)).text(); for (const what of ['role="switch"', 'role="tab"', "<details", 'type="number"', "<select", 'type="password"', "<dialog", "<table>", "Row 400 of 400", 'id="bare"']) assert.ok(page.includes(what), what); assert.doesNotMatch(page, /https?:\/\//); new Function(/<script>([^]*)<\/script>/.exec(page)[1]);
    for (const step of PLACES.find((p) => p.own).states.flatMap((s) => s.do)) if (["press", "click"].includes(step[0]) && typeof step[1].name === "string" && !step[1].in) assert.ok(page.includes(step[1].name), `the page has "${step[1].name}"`);
    await fetch(at + "/told", { method: "POST", body: '["news",true]' }); await fetch(at + "/told", { method: "POST", body: "no" }); assert.deepEqual(server.told, [["news", true]]); assert.match((await fetch(at + "/small.txt")).headers.get("content-disposition"), /attachment/); assert.match(await (await fetch(at + "/second")).text(), /Second page/); assert.equal((await fetch(at + "/other")).status, 404);
  } finally { server.closeAllConnections(); server.close(); }
});
test("the index says what is missing without breaking", () => {
  assert.match(index({ runs: [] }), /Nothing was written down/); assert.equal(doing([{ menu: ["View", "as List"] }, { type: "a\n" }, { right: { role: "AXRow", name: "x" } }]), 'View > as List, then types "a⏎", then right-clicks x');
  const text = index({ runs: [{ mac: { os: "26.1" }, part: "1", folder: "a b", places: [{ name: "x", states: [{ name: "torn", file: "x.json" }, { name: "s|t", file: "y.json", reached: false, elements: [{ role: "AXButton", name: "" }, { role: "AXButton", name: "b" }], notes: ["odd"] }], missing: ["z"], notes: [] }] }], torn: ["q.json"] });
  assert.match(text, /a%20b\/states\/x\.json/); assert.match(text, /s\\\|t.*\*\*not reached\*\*.*1 of 2/); assert.match(text, /not visited: z/); assert.match(text, /ended before it was through/); assert.match(text, /Files that could not be read: q\.json/); assert.match(text, /x \| AXButton \| 1/);
});
