"use strict";
/* Which controls are tried, how, and what came of it. Everything that is not in this list is never tried.
   Each one is clicked as a person does it and then, after it was put back, asked for its own action (AXPress): do both do the same, when is it seen, and is the element found again by its name? */
const { chain, find } = require("./shape.js"), { never } = require("./places.js");
const holder = (all, e, role) => chain(all, e).find((one) => role.test(one.role));
const isOn = (e) => e.value === 1 || e.value === true || e.value === "1" || !!e.chosen;

/* { kind, is, own: only on the tool's own page, menu: a menu should open, watch: whose state should change, back: how it is put back }
   back: "again" the same once more, "before" the one that was chosen before, "escape" the key, or another element.
   A thing for which nobody knows the way back is not tried. */
const HARMLESS = [
  { kind: "tab", is: (e, all) => e.role === "AXRadioButton" && (e.sub === "AXTabButton" || !!holder(all, e, /^AXTabGroup$/)) && !isOn(e), back: (e, all) => find(all, { role: "AXRadioButton" }).find((o) => o !== e && o.in === e.in && isOn(o)) },
  { kind: "disclosure triangle", is: (e) => e.role === "AXDisclosureTriangle", back: "again" },
  { kind: "segment", is: (e, all) => e.role === "AXRadioButton" && e.sub !== "AXTabButton" && !holder(all, e, /^AXTabGroup$/) && !!holder(all, e, /^AXToolbar$/) && !isOn(e), back: (e, all) => find(all, { role: "AXRadioButton" }).find((o) => o !== e && o.in === e.in && isOn(o)) },
  { kind: "stepper", is: (e, all) => e.sub === "AXIncrementArrow" && !!stepped(e, all), watch: (e, all) => stepped(e, all), back: (e, all) => find(all, { sub: "AXDecrementArrow" }).find((o) => o.in === e.in) },
  { kind: "pop-up menu", is: (e) => e.role === "AXPopUpButton" || (e.role === "AXMenuButton" && !!e.name), menu: true, back: "escape" },
  { kind: "switch", own: true, is: (e) => e.role === "AXSwitch" || e.sub === "AXSwitch" || (e.role === "AXCheckBox" && e.sub === "AXToggle"), back: "again" },
  { kind: "check box", own: true, is: (e) => e.role === "AXCheckBox" && !["AXSwitch", "AXToggle"].includes(e.sub), back: "again" },
];
/** The number that a stepper changes: its own value, or the field next to it. */
function stepped(e, all) {
  const up = e.in === null ? null : all[e.in]; if (!up) return null;
  // On a web page the stepper lies in its field and says 0 whatever the number is, so the field comes first.
  const over = up.in === null ? null : all[up.in]; if (FIELD.test(over?.role)) return over;
  if (up.role === "AXIncrementor" && up.value !== undefined) return up;
  const far = (o) => Math.abs(o.at[0] - up.at[0]) + Math.abs(o.at[1] - up.at[1]);
  return up.at ? all.filter((o) => FIELD.test(o.role) && o.in === up.in && o.at).sort((a, b) => far(a) - far(b))[0] ?? null : null;
}
const FIELD = /^AX(?:TextField|ComboBox)$/;

/** Can it be hit? It has a size, lies in its window and isn't gray. */
function reachable(e, all) {
  if (e.off || !e.at || !e.size || e.size[0] < 4 || e.size[1] < 4) return false;
  const win = chain(all, e).findLast((one) => ["AXWindow", "AXSheet"].includes(one.role)); if (!win?.at) return true;
  const x = e.at[0] + e.size[0] / 2, y = e.at[1] + e.size[1] / 2; return x > win.at[0] && y > win.at[1] && x < win.at[0] + win.size[0] && y < win.at[1] + win.size[1];
}
/** What is tried in this state: of each kind at most `each`, together at most `most`, and nothing twice in one place (`done`). */
function choose(all, { own = false, done = new Set(), each = 2, most = 6 } = {}) {
  const out = [], number = {};
  for (const e of all) {
    const kind = HARMLESS.find((k) => (!k.own || own) && k.is(e, all)); if (!kind || !reachable(e, all) || never(e.name, e.role)) continue;
    const key = `${kind.kind}|${e.role}|${e.name}|${e.id ?? ""}`, back = typeof kind.back === "function" ? kind.back(e, all) : kind.back;
    if (done.has(key) || !back || (number[kind.kind] ?? 0) >= each || (typeof back === "object" && !reachable(back, all)) || out.length >= most) continue;
    done.add(key); number[kind.kind] = (number[kind.kind] ?? 0) + 1;
    out.push({ kind: kind.kind, menu: !!kind.menu, e, watch: kind.watch?.(e, all) ?? e, back });
  }
  return out;
}
/** How it is asked for again after the tree was read anew: by what a test would write down. */
const wanted = (e) => ({ role: e.role, ...(e.sub && { sub: e.sub }), ...(e.id ? { id: e.id } : {}), name: e.name });
/** The same control in a newer reading: of those that are called so, the one that is nearest to where it was. */
function nearest(all, e) { const far = (o) => Math.abs((o.at?.[0] ?? 0) - (e.at?.[0] ?? 0)) + Math.abs((o.at?.[1] ?? 0) - (e.at?.[1] ?? 0)); return find(all, wanted(e)).sort((a, b) => far(a) - far(b))[0]; }
/** Found again by role and name alone, as a test would do it: "one", "several" (then the name doesn't say which) or "none". */
function again(all, e) { const got = all.filter((o) => o.role === e.role && o.name === e.name); return !e.name ? "it has no name" : got.length === 1 ? "one" : got.length ? "several" : "none"; }
/** One line for the file. `went`: the driver's answer. */
function line(how, went) {
  if (went.error) return { how, did: "not tried", why: went.error };
  const out = { how, did: went.ms === null || went.ms === undefined ? "nothing seen" : "worked" };
  if (out.did === "worked") out.ms = Math.round(went.ms * 10) / 10;
  if (went.under && went.under !== "itself") out.under = went.under; if (went.code && went.code !== "done") out.answer = went.code;
  if (went.alive === false) out.gone = true; if (went.was !== undefined && went.is !== undefined) out.state = [went.was, went.is];
  return out;
}
module.exports = { HARMLESS, choose, nearest, again, line, stepped, reachable, isOn };
