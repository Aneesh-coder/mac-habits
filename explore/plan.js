"use strict";
/* What is opened, how, and what is done meanwhile. Nothing here needs a screen.

   One of the own pages: { page: kind (see web/pages.js), q: { wait, late, focus ... }, way, aim: identifier of what is aimed at, act }
     way   "address": typed into the address field, Return. "link": a click on a link that leads there. "tab": the same, and it opens a tab of its own. "open": macOS is asked to open it. "back": back to it from another page. "inside": a click on the page changes it.
     act   { do: "click", after, ms }: a click so many ms after "start" (the order itself), "url" (the page's address is there), "text" or "aim" (seen). After "start" and "url" it goes to where the thing was the last time.
           { do: "letters", after, ms, focus }: 12 letters, one every 40 ms. `focus`: first a click into the field, so many ms before the letters. */
const page = (page, q = {}, more = {}) => ({ page, q, way: "address", aim: "go", ...more }), click = (after, ms) => ({ act: { do: "click", after, ms } }), write = (after, ms, focus) => ({ aim: "first", act: { do: "letters", after, ms, ...(focus !== undefined && { focus }) } });
const OWN = [
  // How late?
  page("light"), page("light", { wait: 300 }), page("light", { wait: 1500 }), page("heavy"), page("heavy", { wait: 300 }), page("late"), page("list"),
  // The same without looking for the first 2.5 s: only the page itself says when it was loaded. So it can be seen what the looking costs.
  page("light", {}, { blind: 2500 }), page("heavy", {}, { blind: 2500 }), page("list", {}, { blind: 2500 }), page("form", {}, { aim: "first" }), page("never"), page("endless"), page("cover"),
  page("light", {}, { way: "link" }), page("light", { wait: 300 }, { way: "link" }), page("light", {}, { way: "tab" }), page("light", {}, { way: "open" }), page("light", {}, { way: "back" }), page("heavy", {}, { way: "back" }),
  page("changes", { late: 250 }, { way: "inside", aim: "next" }), page("changes", { late: 250, push: 1 }, { way: "inside", aim: "next" }),
  // A click as soon as it is seen: does it arrive?
  ...["light", "heavy", "late", "list", "cover", "asleep", "endless"].map((kind) => page(kind, {}, click("aim", 0))),
  // A click that comes too early: before the page is there, when only its address is there, before the late part came, before the question lies over it.
  page("light", { wait: 700 }, click("start", 150)), page("light", { wait: 700 }, click("start", 500)), page("light", { wait: 300 }, click("url", 0)), page("heavy", {}, click("url", 0)), page("heavy", {}, click("url", 200)),
  page("late", {}, click("aim", 700)), page("late", {}, click("aim", 900)), page("cover", {}, click("aim", 900)), page("asleep", {}, click("aim", 300)), page("asleep", {}, click("aim", 900)),
  // Letters on a fresh page: into a field that the page itself chooses, at once or late, and into one that was clicked just before.
  page("form", { focus: "at once" }, write("start", 100)), page("form", { focus: "at once" }, write("url", 0)), page("form", { focus: "at once" }, write("text", 0)), page("form", { focus: "at once" }, write("text", 300)),
  page("form", {}, write("aim", 0, 0)), page("form", {}, write("aim", 0, 100)), page("form", { focus: "late", late: 500 }, write("aim", 0, 50)), page("form", { wait: 700, focus: "at once" }, write("start", 300)),
];

/* Pages that everybody may read without an account. Each is opened a few times, at least 45 seconds between two visits to one site; its robots.txt is read first, and what it doesn't allow is left out.
   Nothing is filled in and nothing is agreed to: a question about cookies stays where it is. The first visit only looks; the later ones click one link of the page that leads to another page of the same site. */
const PUBLIC = ["https://example.com/", "https://www.wikipedia.org/", "https://en.wikipedia.org/wiki/Macintosh", "https://www.apple.com/", "https://developer.mozilla.org/en-US/", "https://www.nasa.gov/", "https://www.gov.uk/", "https://www.python.org/",
  "https://www.w3.org/", "https://archive.org/", "https://www.openstreetmap.org/", "https://www.weather.gov/", "https://www.nps.gov/index.htm", "https://european-union.europa.eu/index_en", "https://nodejs.org/en"];
const VISITS = [{}, { act: { do: "click", after: "aim", ms: 0 } }, { act: { do: "click", after: "aim", ms: 1500 } }];

/** Numbers that look like chance but are the same for the same seed. */
function chance(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mixed = (list, rand) => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [out[i], out[k]] = [out[k], out[i]]; } return out; };
/** One word for how something was opened and what was done, the same for the same kind of try. */
const label = ({ page, q = {}, way, act }) => ({ page: page + ["wait", "late", "busy", "focus", "push"].filter((k) => q[k] !== undefined).map((k) => ` ${k} ${q[k]}`).join(""), way, act: !act ? "" : `${act.do} ${act.ms} ms after ${{ start: "the order", url: "its address", text: "its first words", aim: "it was seen" }[act.after]}${act.focus === undefined ? "" : `, a click into the field ${act.focus} ms before`}` });
// Links that begin something, even if opening them alone does nothing yet.
const BEGINS = /\b(?:edit|create|submit|start\w*|try|shop\w*|store|bag|tickets?|book|contact|feedback|newsletters?|alerts?|random)\b/i;
/** Which link of a public page may be clicked: one that can be seen, that leads to another page of the same site, that robots.txt allows, and whose name promises nothing but reading. */
function link(links, url, { allowed, never }) {
  const here = new URL(url), clean = (u) => u.origin + u.pathname.replace(/\/$/, "");
  return links.find(({ name, url: to }) => { let u; try { u = new URL(to); } catch { return false; } return u.protocol === "https:" && u.host === here.host && clean(u) !== clean(here) && !u.search && !/\.(?!html?$|php$)[a-z0-9]{2,5}$/i.test(u.pathname) && name && name.length < 80 && !BEGINS.test(name) && !BEGINS.test(u.pathname.replace(/[-_/]/g, " ")) && !never(name) && !never(u.pathname.replace(/[-_/]/g, " ")) && allowed(to); }) ?? null;
}
module.exports = { OWN, PUBLIC, VISITS, chance, mixed, label, link };
