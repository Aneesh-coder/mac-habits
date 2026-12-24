"use strict";
/* What the driver reads becomes what is written down: names, what is worth keeping, menus with their shortcuts, what is new since the state before, and nothing that belongs to one person or one Mac. No screen is needed for anything in here. */

const flat = (text) => String(text ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
// Words are compared without large and small letters and with straight signs, because macOS writes Don’t and people write Don't.
const same = (text) => flat(text).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\.\.\./g, "…").toLowerCase();

const TEXTS = new Set(["AXStaticText", "AXHeading"]), FIELDS = new Set(["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"]);
// These only hold others. They are kept when they have a name or can be used, and counted in any case.
const HOLDERS = new Set(["AXGroup", "AXUnknown", "AXSplitGroup", "AXSplitter", "AXScrollArea", "AXLayoutArea", "AXLayoutItem", "AXCell", "AXRow", "AXColumn", "AXMatte", "AXGrowArea", "AXRulerMarker", "AXGenericElement"]);
// What nearly everything offers says nothing about an element.
const EVERYBODY = new Set(["AXShowMenu", "AXScrollToVisible", "AXShowAlternateUI", "AXShowDefaultUI", "AXRaise", "AXCancel"]);
const SUBNAMES = { AXCloseButton: "Close", AXMinimizeButton: "Minimize", AXZoomButton: "Zoom", AXFullScreenButton: "Full screen", AXIncrementArrow: "Up", AXDecrementArrow: "Down", AXIncrementPage: "Page up", AXDecrementPage: "Page down", AXToolbarButton: "Toolbar", AXSortButton: "Sort" };

/** An action of an app's own comes as "Name:Reply\nTarget:0x0\nSelector:(null)". */
const actionName = (text) => /^Name:([^\n]*)/.exec(text)?.[1] ?? text;

/** What a thing is called, and which of its words that is. A text is called what it says; `value` is then not repeated. */
function nameOf(e, childText) {
  const text = TEXTS.has(e.role) && typeof e.value === "string" ? e.value : "";
  for (const [from, words] of [["title", e.title], ["description", e.says], ["value", text], ["label", e.label], ["placeholder", e.hint], ["text inside", childText], ["help", e.help], ["kind", SUBNAMES[e.sub]]]) if (flat(words)) return { name: flat(words), from };
  return { name: "", from: null };
}
/** From the driver's list to the list that is written down. `counts` has all roles, also of what was left out. `ref` is the number the driver knows it by, only until the next reading. */
function shape(raw) {
  const counts = {}, inside = new Map(), keep = [], at = new Map(), below = new Map(); // below: how many children of each were read
  for (const [i, e] of raw.entries()) {
    counts[e.role ?? "none"] = (counts[e.role ?? "none"] ?? 0) + 1; below.set(e.up, (below.get(e.up) ?? 0) + 1);
    // The first words in a row, a cell or a button without a name are what a person would call it.
    const words = TEXTS.has(e.role) ? flat(typeof e.value === "string" ? e.value : e.title || e.says) : FIELDS.has(e.role) && e.role !== "AXTextArea" && !e.does?.includes("AXPress") ? flat(typeof e.value === "string" ? e.value : "") : e.role === "AXImage" ? flat(e.says) : "";
    if (words) for (let up = e.up, n = 0; up >= 0 && n < 6 && !["AXWindow", "AXSheet", "AXOutline", "AXTable", "AXList", "AXToolbar", "AXWebArea", "AXTabGroup"].includes(raw[up].role); up = raw[up].up, n++) if (!inside.has(up)) inside.set(up, words.slice(0, 120));
  }
  for (const [i, e] of raw.entries()) {
    const does = (e.does ?? []).map(actionName), use = does.filter((a) => !EVERYBODY.has(a)), child = ["AXButton", "AXRow", "AXHeading", "AXMenuButton", "AXPopUpButton", "AXRadioButton", "AXCheckBox", "AXLink", "AXDockItem"].includes(e.role) || (HOLDERS.has(e.role) && use.length) ? inside.get(i) : "";
    const { name, from } = nameOf(e, child), value = TEXTS.has(e.role) && from === "value" ? undefined : e.value;
    if (HOLDERS.has(e.role ?? "AXUnknown") && !name && !use.length && (value === undefined || value === "")) continue;
    if (e.role === "AXMenuItem" && !name) continue; // the line between two groups
    let up = e.up; while (up >= 0 && !at.has(up)) up = raw[up].up;
    at.set(i, keep.length);
    const one = { i: keep.length, in: up < 0 ? null : at.get(up), role: e.role ?? "none" }, put = (key, v) => { if (v !== undefined && v !== null && v !== "") one[key] = v; };
    put("sub", e.sub); one.name = name; put("from", from); put("id", e.id || e.dom); put("value", typeof value === "string" ? flat(value) : value); put("letters", e.letters);
    put("at", e.at); put("size", e.size); if (e.on === false) one.off = true; if (e.focus) one.focused = true; if (e.chosen) one.chosen = true;
    const open = e.open ?? e.shows; if (typeof open === "boolean") one.open = open; if (e.modal) one.modal = true;
    if (e.help && flat(e.help) !== name) one.help = flat(e.help);
    if (does.length) one.does = does; if (e.kids > (below.get(i) ?? 0)) one.kids = e.kids; // some were left out: so many there are
    one.ref = i; keep.push(one);
  }
  return { elements: keep, counts };
}

/* Finding. */
const fits = (want, text) => (want instanceof RegExp ? want.test(flat(text).replace(/’/g, "'")) || want.test(flat(text)) : [want].flat().some((one) => (one instanceof RegExp ? fits(one, text) : same(one) === same(text))));
const chain = (all, e) => { const out = []; for (let up = e.in; up !== null && up !== undefined; up = all[up].in) out.push(all[up]); return out; };
const isIt = (all, e, want) => ["role", "sub", "name", "id"].every((key) => want[key] === undefined || (e[key] !== undefined && fits(want[key], e[key]))) && (want.value === undefined || (e.value !== undefined && fits(want.value, String(e.value)))) && (want.text === undefined || fits(want.text, e.name) || (typeof e.value === "string" && fits(want.text, e.value))) && (!want.in || chain(all, e).some((one) => isIt(all, one, want.in)));
/** Everything that is what was asked for, what can be seen and used first. */
function find(all, want) {
  const seen = (e) => (e.size && e.size[0] > 0 && e.size[1] > 0 ? 0 : 2) + (e.off ? 1 : 0);
  return all.filter((e) => isIt(all, e, want)).map((e, i) => [seen(e), i, e]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , e]) => e);
}

/* Menus. */
const KEYS = { 36: "return", 48: "tab", 49: "space", 51: "delete", 53: "escape", 76: "enter", 115: "home", 116: "pageup", 117: "forward delete", 119: "end", 121: "pagedown", 123: "left", 124: "right", 125: "down", 126: "up", 122: "f1", 120: "f2", 99: "f3", 118: "f4", 96: "f5", 97: "f6", 98: "f7", 100: "f8", 101: "f9", 109: "f10", 103: "f11", 111: "f12" };
const SIGNS = { "\b": "delete", "\t": "tab", "\r": "return", "\u001b": "escape", " ": "space", "\u007f": "forward delete", "\u0003": "enter", "\u001c": "left", "\u001d": "right", "\u001e": "up", "\u001f": "down", "\uf700": "up", "\uf701": "down", "\uf702": "left", "\uf703": "right" };
/** "cmd+shift+n", as a step writes it. macOS says which keys are held as a number: 1 Shift, 2 Option, 4 Control, 8 no Command. */
function shortcut({ char, with: held = 0, code }) {
  const key = char ? SIGNS[char] ?? (char.charCodeAt(0) < 32 ? KEYS[code] : char.toLowerCase()) : KEYS[code]; if (!key) return undefined;
  return [held & 4 && "ctrl", held & 2 && "alt", held & 1 && "shift", !(held & 8) && "cmd", held & 16 && "globe", key].filter(Boolean).join("+");
}
/** Lines between groups of items have no name and are left out. */
const menuList = (raw) => raw.filter((m) => flat(m.path.at(-1))).map((m) => { const out = { path: m.path.map(flat).filter(Boolean) }, keys = shortcut(m); if (keys) out.keys = keys; if (m.on === false) out.off = true; if (flat(m.mark)) out.mark = flat(m.mark); if (m.more) out.more = true; out.ref = m.ref; return out; });
/** The item for ["menu", /^View$/, /^as List$/]. Steps in between may be left out: a menu inside a menu counts, too. */
const findItem = (menus, path) => menus.find((m) => m.path.length >= path.length && fits(path[0], m.path[0]) && fits(path.at(-1), m.path.at(-1)) && path.slice(1, -1).every((one) => m.path.slice(1, -1).some((p) => fits(one, p))));

/* What is new since the state before. */
const short = (e) => ({ i: e.i, role: e.role, name: (e.name || (typeof e.value === "string" ? e.value : "")).slice(0, 80) });
/** Which is which: by role, kind, identifier and name and by the names of what holds it, and the first with the first when several are alike. What is left is then matched by role and place: the same thing with another name. */
function difference(before, after, most = 150) {
  const key = (all, e) => [e.role, e.sub, e.id, e.name, ...chain(all, e).slice(0, 3).map((one) => `${one.role} ${one.id ?? ""}`)].join("|"), old = new Map();
  for (const e of before) { const k = key(before, e); old.has(k) ? old.get(k).push(e) : old.set(k, [e]); }
  const pairs = [], fresh = [];
  for (const e of after) { const was = old.get(key(after, e))?.shift(); was ? pairs.push([was, e]) : fresh.push(e); }
  const left = new Map(); for (const e of [...old.values()].flat()) { const k = `${e.role}|${e.sub}|${e.at}`; if (!left.has(k)) left.set(k, []); left.get(k).push(e); }
  const came = []; for (const e of fresh) { const was = left.get(`${e.role}|${e.sub}|${e.at}`)?.shift(); was ? pairs.push([was, e]) : came.push(e); }
  const went = [...left.values()].flat(), changed = []; let moved = 0;
  for (const [was, is] of pairs) {
    const old = {}, now = {}; for (const k of ["name", "value", "off", "focused", "chosen", "open"]) if (JSON.stringify(was[k]) !== JSON.stringify(is[k])) { old[k] = was[k] ?? null; now[k] = is[k] ?? null; }
    if (String(was.at) !== String(is.at) || String(was.size) !== String(is.size)) moved++;
    if (Object.keys(now).length) changed.push({ ...short(is), was: old, is: now });
  }
  const cut = (list) => list.sort((a, b) => a.i - b.i).slice(0, most);
  return { came: cut(came).map(short), went: cut(went).map(short), changed: cut(changed), moved, numbers: { came: came.length, went: went.length, changed: changed.length, moved } };
}

/* Nothing of one person or one Mac: a run's files can be read by everybody who can see the project. */
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** `own`: [what stands there instead, words] ... Gives back a function for any text or object. Addresses of a network, a card or a person go in any case, but not 127.0.0.1. */
function veil(own = []) {
  const words = own.flatMap(([as, list]) => [list].flat().filter((w) => typeof w === "string" && w.trim().length >= 3).map((w) => [as, w.trim()])).sort((a, b) => b[1].length - a[1].length);
  const rules = [...words.map(([as, w]) => [new RegExp(`(?<![\\p{L}\\p{N}])${escaped(w)}(?![\\p{L}\\p{N}])`, "giu"), `(${as})`]),
    [/(?<![\w.])[\w.+-]+@(?!example\.)[\w-]+(?:\.[\w-]+)+/g, "(mail address)"], [/(?<![\w:])(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}(?![\w:])/gi, "(network card)"],
    [/(?<![\w:])(?=(?:[0-9a-f]*:){3})(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{1,4}(?:%\w+)?(?![\w:])/gi, "(address)"], [/(?<![\d.])(?!127\.0\.0\.1(?!\d))(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g, "(address)"], [/\b[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}\b/gi, "(number)"]];
  const text = (t) => rules.reduce((s, [what, as]) => s.replace(what, as), t);
  const all = (v) => (typeof v === "string" ? text(v) : Array.isArray(v) ? v.map(all) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, one]) => [k, all(one)])) : v);
  return all;
}

/* Does it want an account, a password or an agreement? Then it is written down and left. Only what lies on top asks: a menu item called "Sign In…" doesn't. */
const GUARDS = /^(?:SecurityAgent|coreauthd|coreautha|AuthorizationPromptService|LocalAuthenticationRemoteService|akd|AppleIDSettings|FollowUpUI|loginwindow|ScreenSaverEngine)$/;
const ASKS = /\b(?:sign|log) in (?:to|with|using)\b|\bapple (?:id|account)\b.{0,60}\b(?:password|sign|enter)\b|\b(?:enter|type) (?:the |your |a |an )?(?:\w+ ){0,3}password\b|\bpassword (?:is )?required\b|\bto (?:unlock|make changes)\b/i;
// Who goes on from a page like this agrees to it, also when the button is only called "Continue". The first page of an app is one even when it lies in an ordinary window.
const TERMS = /\bterms (?:and|&) conditions\b|\bterms of (?:use|service)\b|\b(?:licen[sc]e|user) agreement\b|\b(?:you|i) (?:agree|accept)\b/i, GREETS = /^(?:welcome to|what['’]s new)\b/i;
function asks(elements, screen = [], { own = false } = {}) {
  const guard = screen.find((w) => GUARDS.test(w.owner)); if (guard) return `${guard.owner} asks for a password or an account`;
  if (own) return null;
  if (elements.some((e) => e.sub === "AXSecureTextField" && e.size?.[1] > 0)) return "there is a field for a password";
  const over = new Set(elements.filter((e) => e.role === "AXSheet" || e.modal || ["AXDialog", "AXSystemDialog"].includes(e.sub)).map((e) => e.i));
  const onTop = (e) => over.size > 0 && (over.has(e.i) || chain(elements, e).some((one) => over.has(one.i))), says = (e, what) => what.test(`${e.name} ${typeof e.value === "string" ? e.value : ""}`);
  const words = elements.find((e) => onTop(e) && says(e, ASKS)); if (words) return `a question says: ${words.name.slice(0, 120)}`;
  const greets = elements.some((e) => GREETS.test(e.name)), terms = elements.find((e) => (greets || onTop(e)) && says(e, TERMS)); return terms ? `it wants an agreement: ${terms.name.slice(0, 120)}` : null;
}
module.exports = { flat, fits, shape, find, chain, shortcut, menuList, findItem, difference, veil, asks, GREETS };
