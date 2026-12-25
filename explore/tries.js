"use strict";
/* Which harmless steps are tried in a state, at which speed, and whether what happened fits the name of the control. No screen is needed for anything in here.

   A try is one step, or a step and the one that follows it. How soon the second one follows, how long a click is held and how fast letters come is its speed:
     fast    0 ms after the first one ended, without waiting to see anything     quick   150 ms after     calm    when everything stands still, or 500 ms after
   So "fast" shows what gets lost when nobody waits, and "calm" what the control does when it is left its time. */
const { find, chain, flat } = require("../atlas/shape.js"), atlas = require("../atlas/tries.js"), { leave, more, item } = require("./names.js");
const SPEEDS = { fast: { pause: 0, hold: 15, letters: 10, parts: 1 }, quick: { pause: 150, hold: 40, letters: 30, parts: 6 }, calm: { pause: 500, hold: 80, letters: 90, parts: 14 } };
// Apps in which words and rows stay on this Mac. In the others a search asks somebody on the net, so there nothing is typed and no row is chosen.
const OFFLINE = new Set(["com.apple.finder", "com.apple.TextEdit", "com.apple.Notes", "com.apple.reminders", "com.apple.iCal", "com.apple.AddressBook", "com.apple.Preview", "com.apple.Stickies", "com.apple.freeform", "com.apple.FontBook", "com.apple.ActivityMonitor", "com.apple.Safari", "com.apple.VoiceMemos", "com.apple.calculator"]);
const WORDS = "pears and plums", LISTS = /^AX(?:Outline|Table|List|Browser)$/, FIELDS = /^AX(?:TextField|TextArea|SearchField)$/, TURN = /^(next|previous)( (?:day|week|month|year))?$/i, DIGITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const digit = (e) => (e.role === "AXButton" ? /^[0-9]$/.test(e.name) ? e.name : DIGITS[e.name.toLowerCase()] !== undefined ? String(DIGITS[e.name.toLowerCase()]) : null : null);
const PRESSED = /^AX(?:Button|Link|CheckBox|RadioButton|MenuButton|PopUpButton|DisclosureTriangle|Switch|TextField)$/;
/** Does something that can be pressed lie in the middle of a row? Then a click on the row would press that. */
const holds = (all, e) => { const x = e.at[0] + e.size[0] / 2, y = e.at[1] + e.size[1] / 2; return all.some((o) => PRESSED.test(o.role) && o.at && o.size && x >= o.at[0] && y >= o.at[1] && x <= o.at[0] + o.size[0] && y <= o.at[1] + o.size[1] && chain(all, o).includes(e)); };
// The keys that the driver knows (atlas/Act.swift). A shortcut with another one, as "cmd++", is left out.
const KEYS = /^(?:(?:ctrl|alt|shift|cmd)\+)+(?:[a-z0-9=[\]\\;',./`-]|return|tab|space|escape|left|right|up|down)$/;
const inside = (all, e, role) => chain(all, e).some((one) => role.test(one.role)), said = (e) => (typeof e?.value === "string" ? e.value : "");

/** Everything that could be tried here. Each: { kind, e, promise, steps(speed): the step and what follows, watch, last: the element that the last step was about, back(all): steps that put it back, two: the second step takes the first one back }.
    Steps name elements (`e`); explore.js puts the driver's numbers in their place. */
function possible(all, menus, { app, own = false } = {}) {
  const out = [], home = OFFLINE.has(app), can = (e) => atlas.reachable(e, all) && !leave(e.name, e.role) && !chain(all, e).some((one) => one.role === "AXMenu"), click = (e, s, after = 0) => ({ do: "click", e, hold: s.hold, after });
  // Controls with two or more places: there, and back again.
  for (const e of all) {
    if (!can(e)) continue; const kind = atlas.HARMLESS.find((k) => (!k.own || own) && k.is(e, all)); if (!kind) continue;
    if (kind.menu) { out.push({ kind: "pop-up menu", e, promise: "a menu opens, and Escape closes it", steps: (s, calm) => [click(e, s), ...(calm ? [{ do: "seek", in: "menus" }] : []), { do: "keys", keys: "escape", after: s.pause }], closes: true }); continue; }
    const back = typeof kind.back === "function" ? kind.back(e, all) : kind.back === "again" ? e : null; if (!back || !can(back) && back !== e) continue; const watch = kind.watch?.(e, all) ?? e;
    out.push({ kind: kind.kind, e, watch, two: true, promise: { tab: "it is chosen", segment: "it is chosen", stepper: "the number grows", "disclosure triangle": "it opens or closes" }[kind.kind] ?? "it changes", steps: (s, calm) => [click(e, s), ...(calm ? [] : [click(back, s, s.pause)])], back: [click(back, SPEEDS.quick)] });
  }
  // Next and previous.
  for (const e of all.filter((e) => home && e.role === "AXButton" && TURN.test(e.name) && can(e))) { const other = e.name.replace(TURN, (_, a, b = "") => (/next/i.test(a) ? "previous" : "next") + b), back = find(all, { role: "AXButton", name: other })[0]; if (back && can(back)) out.push({ kind: "next and previous", e, promise: "something else is shown", two: true, steps: (s, calm) => [click(e, s), ...(calm ? [] : [click(back, s, s.pause)])], back: [click(back, SPEEDS.quick)] }); }
  // Rows: one, or one and then another.
  const rows = home ? all.filter((e) => e.role === "AXRow" && e.name && !e.chosen && inside(all, e, LISTS) && !inside(all, e, /^AXWebArea$/) && can(e) && !holds(all, e)) : [], chosen = all.find((e) => e.role === "AXRow" && e.chosen);
  for (const [i, e] of rows.entries()) { const next = rows[(i + 1) % rows.length]; if (next === e || next.in !== e.in) continue; out.push({ kind: "row", e: next, watch: next, promise: "it is chosen", steps: (s, calm) => (calm ? [click(next, s)] : [click(e, s), click(next, s, s.pause)]), ...(chosen && can(chosen) && !holds(all, chosen) && { back: [click(chosen, SPEEDS.quick)] }) }); }
  // Fields that nobody saves. The address field of Safari and names in lists are none, and in the Finder every field belongs to a file.
  for (const e of all.filter((e) => home && app !== "com.apple.finder" && FIELDS.test(e.role) && e.sub !== "AXSecureTextField" && !/^WEB_BROWSER/.test(e.id ?? "") && !inside(all, e, /^AX(?:Row|Cell|Outline|Table|Browser|Toolbar)$/) && can(e) && (e.letters ?? 0) < 400)) out.push({ kind: "field", e, watch: e, types: WORDS, promise: "the words are in it", steps: (s) => [click(e, s), { do: "type", text: WORDS, every: s.letters, after: s.pause }], undo: true });
  // Scrolling, over whatever is large enough to have more than it shows.
  for (const e of all.filter((e) => /^AX(?:Outline|Table|TextArea|WebArea|List)$/.test(e.role) && e.size?.[0] > 100 && atlas.reachable(e, all))) out.push({ kind: "scrolling", e, promise: "what is in it moves up", steps: (s) => [{ do: "scroll", e, by: 240, parts: s.parts, every: s === SPEEDS.calm ? 40 : 16 }], back: [{ do: "scroll", e, by: -480, parts: 6, every: 16 }] });
  // Two digits of the Calculator, one right after the other.
  const digits = app === "com.apple.calculator" ? all.filter((e) => digit(e) !== null && digit(e) !== "0" && can(e)) : []; for (const [i, a] of digits.entries()) { const b = digits[(i + 4) % digits.length]; if (a !== b) out.push({ kind: "two digits", e: a, shows: digit(a) + digit(b), promise: "both digits are shown", steps: (s) => [click(a, s), click(b, s, s.pause)], back: [{ do: "keys", keys: "escape" }] }); }
  // Menus: opened and closed, and the few items that another item takes back.
  const bar = menus.filter((m) => m.path.length === 1 && m.more && !more(m.path[0]));
  for (const m of bar) out.push({ kind: "menu", e: { role: "AXMenuBarItem", name: m.path[0] }, promise: "a menu opens, and Escape closes it", closes: true, steps: (s, calm) => [{ do: "seek", in: "bar", name: m.path[0] }, { do: "hit", hold: s.hold }, ...(calm ? [{ do: "seek", in: "menus" }] : []), { do: "keys", keys: "escape", after: s.pause }] });
  // The first menu belongs to the app itself. "Hide Preview" in there hides the whole app Preview, and no "Show Preview" brings it back.
  const appMenu = menus.find((m) => m.path.length === 1 && m.path[0] !== "Apple")?.path[0];
  for (const m of menus.filter((m) => m.path.length === 2 && m.path[0] !== appMenu && !m.off && !m.more)) {
    const name = m.path[1], what = !leave(name) && item(name, menus.filter((o) => o.path.length === 2 && o.path[0] === m.path[0])); if (!what) continue;
    const way = (name, s, keys) => (keys ? [{ do: "keys", keys }] : [{ do: "seek", in: "bar", name: m.path[0] }, { do: "hit", hold: s.hold }, { do: "seek", in: "menus", name }, { do: "hit", hold: s.hold, after: s.pause }]), e = { role: "AXMenuItem", name, id: m.path[0] }, base = { kind: "menu item", e, menu: m.path, does: what, promise: { zoom: "something gets larger or smaller", "show or hide": "the menu says the opposite afterwards", ticked: "it is ticked afterwards" }[what.promise], back: way(what.back, SPEEDS.quick) };
    out.push({ ...base, steps: (s) => way(name, s) }); if (KEYS.test(m.keys ?? "")) out.push({ ...base, kind: "shortcut", steps: (s) => way(name, s, m.keys) });
  }
  return out;
}
/** Of each kind about as many: the kinds take turns, and within a kind chance decides. What was tried in this place before comes last. */
function choose(list, rand, done = new Set()) {
  const kinds = new Map(); for (const one of list) { const k = kinds.get(one.kind) ?? kinds.set(one.kind, []).get(one.kind); k.push([done.has(key(one)) ? 1 : 0, rand(), one]); }
  const lines = [...kinds.values()].map((k) => k.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2])), out = []; lines.sort(() => 0).sort((a, b) => a.length - b.length);
  for (let i = 0; lines.some((l) => l.length > i); i++) for (const l of lines) if (l[i]) out.push(l[i]); return out;
}
const key = (one) => `${one.kind}|${one.e.role}|${one.e.name}|${one.e.id ?? ""}`;
/** How many of the letters that were sent are there, in their order. */
function count(sent, got) { let line = new Array(got.length + 1).fill(0); for (const c of sent) { const next = [0]; for (let k = 0; k < got.length; k++) next.push(c === got[k] ? line[k] + 1 : Math.max(line[k + 1], next[k])); line = next; } return line.at(-1); }

/** Does what happened fit the name? { kept: true, false, or null when nobody can tell, why }.
    went: the driver's answer. before, after: the elements. menus: the menu items afterwards, only for menu items. open: whether a menu is open afterwards. */
function judge(one, speed, went, before, after, { menus = [], open = false } = {}) {
  const yes = (kept, why) => ({ kept, ...(why && { why }) }), calm = speed === "calm", now = one.watch && atlas.nearest(after, one.watch), then = one.watch, states = (went.states ?? []).map((s) => s[1]);
  if (went.wrong) return yes(/did not come/.test(went.wrong) ? false : null, went.wrong);
  if (one.closes) return open ? yes(false, "the menu is still open") : calm || went.menu ? yes(true) : yes(null, "nobody saw whether it opened");
  switch (one.kind) {
    case "row": return !now ? yes(null, "the row is gone") : yes(!!now.chosen, now.chosen ? undefined : after.some((e) => e.role === "AXRow" && e.chosen) ? "another row is chosen" : "no row is chosen");
    case "field": { const got = said(now) || flat(now?.name ?? ""), old = said(then), has = got.includes(one.types), n = has ? one.types.length : got === old ? 0 : count(one.types, got.replace(old, "").slice(0, 400)); return { ...yes(now ? has : null, now ? (has ? undefined : `${one.types.length - n} of ${one.types.length} letters are missing`) : "the field is gone"), letters: { sent: one.types.length, arrived: n } }; }
    case "scrolling": { const moved = before.map((e) => [e, e.name && e.at ? atlas.nearest(after, e) : null]).filter(([e, n]) => n?.at && e.role !== "AXScrollBar" && inside(before, e, new RegExp(`^${one.e.role}$`)) && n.at[0] === e.at[0]).map(([e, n]) => n.at[1] - e.at[1]).filter(Boolean); if (!moved.length) return yes(null, "nothing moved, perhaps there is no more of it"); const up = moved.filter((d) => d < 0).length; return { ...yes(up > moved.length / 2, up > moved.length / 2 ? undefined : "it moved down"), points: Math.abs(moved.sort((a, b) => a - b)[moved.length >> 1]) }; }
    case "two digits": { const got = after.some((e) => e.role !== "AXButton" && [e.name, said(e), String(e.value ?? "")].some((t) => t.replace(/[^\d]/g, "").endsWith(one.shows))); return yes(got, got ? undefined : `${one.shows} is nowhere`); }
    case "menu item": case "shortcut": {
      const all = menus.filter((m) => m.path[0] === one.menu[0]), here = all.find((m) => m.path.at(-1) === one.menu.at(-1)), back = all.find((m) => m.path.at(-1) === one.does.back);
      if (one.does.promise === "ticked") return yes(!!here?.mark, here?.mark ? undefined : "it isn't ticked"); if (one.does.promise === "zoom") return went.first === null ? yes(false, "nothing changed") : yes(true); return yes(!!back && !here, back && !here ? undefined : "the menu says the same as before");
    }
    case "next and previous": return calm ? yes(went.first !== null, went.first === null ? "nothing changed" : undefined) : yes(null, "there and back, only the end was seen");
  }
  // There, and at another speed than calm back again.
  const same = now && JSON.stringify([now.value, now.open, !!now.chosen]) === JSON.stringify([then.value, then.open, !!then.chosen]);
  if (!now) return yes(null, "it is gone"); if (!calm) return !same ? yes(false, "one of the two did not arrive") : states.length ? yes(true) : speed === "fast" ? yes(null, "it is as before, and nobody saw it in between") : yes(false, "neither was seen to arrive"); // there and back in 30 ms can lie between two looks
  if (one.kind === "stepper") return yes(Number(now.value) > Number(then.value), Number(now.value) > Number(then.value) ? undefined : "the number didn't grow"); if (["tab", "segment"].includes(one.kind)) return yes(atlas.isOn(now), atlas.isOn(now) ? undefined : "it isn't chosen"); return yes(!same, same ? "nothing changed" : undefined);
}
module.exports = { SPEEDS, OFFLINE, WORDS, possible, choose, judge, key };
