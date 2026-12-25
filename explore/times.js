"use strict";
/* Makes the times of a page out of what the driver saw. No screen is needed for anything in here.
   The driver gives { before: what stood there, events: [[ms, what, value] ...], changed, stands, look }. What stands there at a moment is the last thing said about each part. */
const round = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
const plain = (url) => String(url ?? "").replace(/#.*$/, "").replace(/\/$/, "");
/** What the tree said at this moment. */
function at(raw, ms) { const now = { ...raw.before }; for (const [t, what, value] of raw.events) { if (t > ms) break; now[what] = value; } return now; }
/** Since when it is as it was at the end, and when it was something new for the first time. */
function since(raw, what, ok = () => true) {
  const all = raw.events.filter((e) => e[1] === what), last = all.at(-1); if (!last || !ok(last[2])) return { first: null, final: null };
  return { first: round(all[0][0]), final: round(last[0]) };
}
/** `is`: { url: the address it should have, title: words of the title }. */
function times(raw, is = {}) {
  const end = at(raw, Infinity), first = (what, ok = () => true) => round(raw.events.find((e) => e[1] === what && ok(e[2]))?.[0]), url = is.url ?? end.url;
  // Another page than the one that was there: its first moment is the first one with its address.
  const here = first("url", (v) => plain(v) === plain(url)), aim = first("aim", (v) => Array.isArray(v)), text = first("text"), title = since(raw, "title", (v) => !is.title || String(v).includes(is.title));
  // "loaded" of the page before says nothing: only what came after the new address counts, and for a page that keeps its address what came at all.
  const loaded = (() => { const from = here ?? 0, all = raw.events.filter((e) => e[1] === "loaded" && e[0] >= from); const last = all.at(-1); return last ? (last[2] === true ? round(last[0]) : null) : here !== null && String(end.loaded) === "true" ? here : null; })();
  const ms = { field: first("field"), url: here, title: title.final, text, aim, aimStill: aim === null ? null : round(raw.events.filter((e) => e[1] === "aim").at(-1)[0]), loaded, still: raw.stands ? round(raw.changed) : null };
  const parts = Number(end.parts) || 0, look = (t) => { if (t === null) return undefined; const now = at(raw, t); return { title: is.title ? String(now.title).includes(is.title) : now.title === end.title, button: now.button ?? null, loaded: now.loaded ?? null, share: parts ? Math.min(1, Math.round((Number(now.parts) || 0) / parts * 100) / 100) : null }; };
  // The names that the window had on the way: what somebody would read who looks too early.
  const names = raw.events.filter((e) => e[1] === "title").map((e) => e[2]);
  return { ms, while: { ...(here !== null && { url: look(here) }), ...(text !== null && { text: look(text) }), ...(aim !== null && { aim: look(aim) }) }, titles: names.length, parts, look: raw.look, ...(raw.silent?.length && { silent: raw.silent }) };
}
/** Who got a click? `log`: what the server heard from the moment of the click on, `at` on the driver's clock. `mine`: the number of the page it was meant for. */
function landed(log, mine, sent, aim = "go") {
  const hits = log.filter((l) => (l.what === "pressed" || l.what === "clicked") && l.at >= sent - 50), one = hits.find((l) => l.what === "clicked") ?? hits[0]; if (!one) return { got: "nobody", did: false };
  const [, id] = /^(.*)-\d{4}$/.exec(one.value ?? "") ?? [, one.value], did = log.some((l) => l.n === mine && ((l.what === "did" && l.value === aim) || (l.what === "asked" && l.value === "arrived")));
  return { got: one.n !== mine ? "the page before" : id === aim ? "the aim" : id === "cover" || id === "no" ? "what lay over it" : id === "other" ? "something else" : "the page beside it", did, ms: Math.max(0, round(one.at - sent)) };
}
const ALPHABET = "abcdefghijklmnopqrstuvwxyz";
/** Where the letters went. `values`: the last value of each field, `field`: what the address field says. */
function letters(sent, values, field = "") {
  const should = ALPHABET.slice(0, sent), got = Object.fromEntries(Object.entries(values).map(([id, v]) => [id.replace(/-\d{4}$/, ""), v]).filter(([, v]) => v)), inPage = new Set(Object.values(got).join("")), run = /[a-l]+$/.exec(field)?.[0] ?? "";
  const lost = [...should].filter((c) => !inPage.has(c)), astray = run.length > 1 && should.includes(run) ? run : "";
  return { sent, arrived: should.length - lost.length, lost: lost.join(""), where: got, ...(astray && { inTheAddress: astray }), whole: Object.values(got).length === 1 && Object.values(got)[0] === should };
}
module.exports = { times, landed, letters, at, plain, round };
