"use strict";
// The whole way of the pages with a pretended browser that really asks the page server, and the rules without any. Nothing on the Mac is touched, and nobody on the net is asked.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { Pages } = require("../../explore/pages.js"), { serve, page, KINDS } = require("../../web/pages.js"), { OWN, PUBLIC, VISITS, chance, mixed, label, link } = require("../../explore/plan.js"), { times, landed, letters } = require("../../explore/times.js"), robots = require("../../explore/robots.js"), { index, missing, read } = require("../../explore/report.js");
const base = fs.mkdtempSync(path.join(os.tmpdir(), "pages-test-")); test.after(() => fs.rmSync(base, { recursive: true })); let count = 0;
async function go(what, { flags = [], ...more } = {}) {
  const server = serve(); await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const folder = path.join(base, String(++count));
  const pages = new Pages({ command: [process.execPath, path.join(__dirname, "pretend.js"), ...flags], folder, server, home: `http://127.0.0.1:${server.address().port}`, seed: 3, pause: 0.01, ...more }); Object.assign(pages, { rounds: 1 }, more);
  const went = await pages.all(what); server.closeAllConnections(); server.close(); return { went, pages, folder, run: JSON.parse(fs.readFileSync(path.join(folder, "run.json"), "utf8")), lines: read([folder]).lines };
}
test("the own pages: each way and each act gives a line, with times on one clock and who got the click", async () => {
  const { went, run, lines, folder } = await go("own"); assert.equal(went, "done"); assert.deepEqual(run.notes, []); assert.equal(lines.length, OWN.length); assert.equal(run.lines, OWN.length); assert.ok(run.clock.within < 50);
  for (const l of lines) { assert.equal(l.app, "com.apple.Safari"); assert.equal(l.os, "27.0"); assert.equal(l.seed, 3); assert.equal(l.set, "own"); assert.ok(l.ms.text !== null, JSON.stringify(l)); }
  const of = (page, way, act = "") => lines.find((l) => l.page === page && l.way === way && l.act === act), slow = of("light wait 300", "address"); assert.ok(slow.ms.url >= 295, "it waits for the server"); assert.ok(slow.server.asked >= 0 && slow.server.asked < 200, "the server's clock is brought to the driver's: " + slow.server.asked); assert.ok(slow.server.answered - slow.server.asked >= 295);
  assert.equal(of("never", "address").ms.loaded, null); assert.ok(of("light", "address").ms.loaded !== null); assert.equal(of("changes late 250", "inside").ms.url, null); for (const way of ["link", "tab", "open", "back"]) assert.ok(of("light", way), way);
  const click = of("light", "address", "click 0 ms after it was seen"); assert.deepEqual([click.click.got, click.click.did, click.click.under], ["the aim", true, "itself"]);
  const early = lines.filter((l) => l.page === "light wait 700" && l.click); for (const l of early) assert.equal(l.click.got, "the page before");
  const typed = of("form focus at once", "address", "letters 0 ms after its first words"); assert.deepEqual([typed.letters.whole, typed.letters.lost, typed.letters.where], [true, "", { first: "abcdefghijkl" }]);
  const before = of("form focus at once", "address", "letters 100 ms after the order"); if (before.letters.inTheAddress) assert.equal(before.letters.arrived, 0);
  const text = index(read([folder])); assert.match(text, /## Pages in Safari, macOS 27\.0 arm64/); assert.match(text, /### Clicks: who got them\?/); assert.match(text, /own light wait 300 \| address \| 1 \|/); assert.match(text, /own light \| address \| 1 \|/); assert.match(text, /### What does the looking cost\?/); const blind = lines.filter((l) => l.blind); assert.equal(blind.length, 3); for (const l of blind) { assert.deepEqual(l.ms, {}); assert.ok(l.server.loaded >= 0); } assert.match(text, /### Letters on a fresh page/); assert.deepEqual(missing(read([folder])), []);
});
test("letters that get lost are counted, and a Mac that isn't there for tests is left alone", async () => {
  const { lines } = await go("own", { flags: ["--slips"] }); const l = lines.find((l) => l.act === "letters 0 ms after its first words"); assert.deepEqual([l.letters.lost, l.letters.arrived, l.letters.whole], ["abc", 9, false]);
  const no = await go("own", { flags: ["--deny"] }); assert.equal(no.went, "tests"); assert.equal(no.lines.length, 0);
});
test("public pages: robots.txt is read first, the first visit looks, the later ones click one link that only leads to reading", async () => {
  const at = "https://site.example/", asked = [], get = async (url) => { asked.push(String(url)); return { status: 200, text: async () => "User-agent: *\nDisallow: /private\nCrawl-delay: 1" }; };
  const { lines, run } = await go("public", { list: [at], get }); assert.deepEqual(asked, [at + "robots.txt"]); assert.deepEqual(run.notes, []); assert.deepEqual(lines.map((l) => [l.set, l.page, l.visit, l.act, l.link]), [["public", "site.example", 1, "", "About us"], ["public", "site.example", 2, "click 0 ms after it was seen", "About us"], ["public", "site.example", 3, "click 1500 ms after it was seen", "About us"]]);
  assert.equal(lines[0].question, true); assert.equal(lines[0].click, undefined); assert.deepEqual([lines[1].click.got, lines[1].click.did, lines[1].click.under], ["the aim", true, "itself"]); assert.ok(lines[2].click.at >= 1500); assert.ok(lines.every((l) => l.ms.text !== null)); assert.equal(lines[1].ms.still, null);
  const covered = await go("public", { list: [at], get, flags: ["--covered"] }); assert.deepEqual(covered.lines[1].click, { got: "not clicked, something lay over it", under: "something else (AXGroup)" });
  const never = await go("public", { list: ["https://closed.example/"], get: async () => ({ status: 200, text: async () => "User-agent: *\nDisallow: /" }) }); assert.equal(never.lines.length, 0); assert.match(never.run.notes.join(), /robots\.txt doesn't allow it/);
  const silent = await go("public", { list: ["https://silent.example/"], get: async () => { throw new TypeError("no"); } }); assert.equal(silent.lines.length, 0); assert.match(silent.run.notes.join(), /left out, robots\.txt/);
  for (const status of [401, 403, 429, 503]) assert.match((await robots.read(at, async () => ({ status }))).error, new RegExp(status)); assert.deepEqual(await robots.read(at, async () => ({ status: 404 })), { rules: [], delay: 0 });
});
test("which link may be clicked", () => {
  const rules = robots.rules("User-agent: *\nDisallow: /private"), may = { allowed: (to) => robots.allowed(rules, to), never: (w) => /donate|sign in/i.test(w) }, l = (name, url) => ({ name, url });
  const list = [l("Top", "https://a.example/#top"), l("Donate", "https://a.example/give"), l("Give", "https://a.example/donate-now"), l("Else", "https://b.example/x"), l("Private", "https://a.example/private/x"), l("Paper", "https://a.example/paper.pdf"), l("Search", "https://a.example/s?q=1"), l("Mail", "mailto:x@example.com"), l("", "https://a.example/none"), l("About us", "https://a.example/about.html")];
  assert.equal(link(list, "https://a.example/", may).name, "About us"); assert.equal(link(list.slice(0, 9), "https://a.example/", may), null); for (const [name, to] of [["Edit", "x"], ["Go", "shop/goto"], ["Contact us", "x"], ["Get Started", "x"], ["Random article", "x"]]) assert.equal(link([l(name, "https://a.example/" + to)], "https://a.example/", may), null, name);
  for (const url of PUBLIC) assert.equal(new URL(url).protocol, "https:"); assert.equal(new Set(PUBLIC).size, PUBLIC.length); assert.equal(PUBLIC.length, 15);
});
test("robots.txt: the group for this tool or for everybody, the longest rule decides", () => {
  const r = robots.rules("# hello\nUser-agent: other\nDisallow: /\n\nUser-agent: a\nUser-agent: *\nDisallow: /x\nAllow: /x/open\nDisallow: /*.pdf$\nCrawl-delay: 5\nSitemap: https://a.example/s.xml"), may = (p) => robots.allowed(r, "https://a.example" + p);
  assert.deepEqual([may("/"), may("/x"), may("/x/shut"), may("/x/open/1"), may("/a.pdf"), may("/a.pdf?x")], [true, false, false, true, false, true]); assert.equal(r.delay, 5);
  assert.equal(robots.allowed(robots.rules("User-agent: *\nDisallow: /\nUser-agent: mac-habits\nDisallow:"), "https://a.example/"), true); assert.equal(robots.allowed(robots.rules(""), "https://a.example/x"), true);
});
test("times: the last title counts, the page before is not taken for the new one, and a page that never stands still has no such time", () => {
  const raw = { before: { url: "https://a.example/", title: "Before", loaded: "true", parts: "40", button: "reload" }, stands: true, changed: 1400.4, look: {}, events: [[5, "field", "b.example"], [300, "url", "https://b.example/"], [301, "loaded", false], [302, "title", "b.example"], [303, "button", "stop"], [350, "parts", 10], [360, "text", "Hello"], [420, "title", "The B page"], [600, "aim", [1, 2, 3, 4]], [700, "parts", 50], [900, "aim", [1, 60, 3, 4]], [1200, "loaded", true], [1201, "button", "reload"], [1400.4, "parts", 100]] };
  const t = times(raw, { url: "https://b.example" }); assert.deepEqual(t.ms, { field: 5, url: 300, title: 420, text: 360, aim: 600, aimStill: 900, loaded: 1200, still: 1400 }); assert.deepEqual(t.while.text, { title: false, button: "stop", loaded: false, share: 0.1 }); assert.equal(t.titles, 2);
  assert.equal(times({ ...raw, stands: false }).ms.still, null); const same = times({ ...raw, events: [[80, "text", "Now part two"]] }); assert.deepEqual([same.ms.url, same.ms.loaded, same.ms.text], [null, null, 80]);
});
test("who got a click, and where letters went", () => {
  const l = (n, what, value, at) => ({ n, what, value, at }); assert.deepEqual(landed([l("0002", "clicked", "go-0002", 1012), l("0002", "did", "go", 1013)], "0002", 1000), { got: "the aim", did: true, ms: 12 }); assert.equal(landed([l("0001", "clicked", "go-0001", 1012)], "0002", 1000).got, "the page before");
  assert.equal(landed([l("0002", "clicked", "cover-0002", 1012)], "0002", 1000).got, "what lay over it"); assert.equal(landed([l("0002", "clicked", "other-0002", 1012)], "0002", 1000).got, "something else"); assert.equal(landed([l("0002", "clicked", "BODY", 1012)], "0002", 1000).got, "the page beside it"); assert.deepEqual(landed([l("0002", "clicked", "go-0002", 900)], "0002", 1000), { got: "nobody", did: false });
  assert.deepEqual(landed([l("0002", "clicked", "go-0002", 1012)], "0002", 1000).did, false, "a button that slept got the click and did nothing");
  assert.deepEqual(letters(12, { "first-0003": "ghijkl", "second-0003": "" }, "127.0.0.1:80/abcdef"), { sent: 12, arrived: 6, lost: "abcdef", where: { first: "ghijkl" }, inTheAddress: "abcdef", whole: false }); assert.equal(letters(12, {}, "abcdefghijkl").inTheAddress, "abcdefghijkl"); assert.equal(letters(12, { "first-0003": "abcdef", "second-0003": "ghijkl" }).arrived, 12);
});
test("the page server: every kind says its number, an unknown one isn't there, and the plan is the same for the same seed", async () => {
  for (const kind of KINDS) { const [first, rest] = page(kind, "0042", { to: "/0043/light?wait=3" }); assert.match(first, /<title>[^<]*0042<\/title>/); assert.match(first, /This is page 0042/); assert.equal(rest === null, kind === "endless"); for (const s of first.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(s[1]); }
  assert.ok(!page("leads", "0042", { to: `"><script>` })[0].includes(`"><script>"`)); for (const one of OWN) { assert.ok(KINDS.includes(one.page)); assert.ok(label(one).page.startsWith(one.page)); }
  assert.deepEqual(mixed([1, 2, 3, 4, 5, 6], chance(9)), mixed([1, 2, 3, 4, 5, 6], chance(9))); const server = serve(); await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const home = `http://127.0.0.1:${server.address().port}`;
  const t = performance.now(), got = await fetch(home + "/0007/light?wait=120"); assert.match(await got.text(), /page 0007/); assert.ok(performance.now() - t >= 118); assert.equal((await fetch(home + "/0007/nothing-like-it")).status, 404); await fetch(home + "/told", { method: "POST", body: JSON.stringify(["0007", "clicked", "go-0007"]) }); assert.deepEqual(server.log.map((l) => [l.n, l.what, l.value]), [["0007", "asked", "light"], ["0007", "answered", null], ["0007", "clicked", "go-0007"]]); server.forget(); assert.equal(server.log.length, 0); server.closeAllConnections(); server.close();
});
test("the tables say how late a click or a letter really came after what it was to follow", () => {
  const line = (act, ms, more) => ({ what: "page", set: "own", page: "light", way: "address", act, ms, while: {}, ...more }), of = (act, ms, more) => index({ lines: [line(act, ms, more)], runs: [] });
  assert.match(of("click 0 ms after it was seen", { url: 100, aim: 300 }, { click: { at: 345, got: "the aim", did: true, ms: 50 } }), /\| 45 \/ 45 \| 1 \| the aim 1 \|/);
  assert.match(of("letters 100 ms after its address", { url: 100 }, { letters: { sent: 12, arrived: 12, whole: true, at: 260, where: { first: "abcdefghijkl" } } }), /\| 160 \/ 160 \| 1 \| 1 \|/);
  assert.match(of("click 0 ms after it was seen", { url: 100, aim: null }, { click: { got: "not clicked, it was never seen" } }), /it was seen \|  \| 1 \| not clicked/);
});
