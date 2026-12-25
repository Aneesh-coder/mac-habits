"use strict";
/* What a name promises, and which names are left alone. No screen is needed for anything in here. */
const { never } = require("../atlas/places.js"), { flat } = require("../atlas/shape.js");
// More than the atlas leaves alone, because here much more is tried: whatever deletes, sends, buys, signs in, allows, shares, publishes, or can't be taken back.
const MORE = /\b(?:delet\w*|eras\w*|remov\w*|send\w*|buy\w*|purchas\w*|orders?|checkout|pay\w*|donat\w*|sign|log ?(?:in|out)|accounts?|register|join|allow\w*|agree\w*|accept\w*|shar(?:e|ed|ing)|publish\w*|post|upload|airdrop|mail|messages?|call|facetime|reply|forward|invite|(?:un)?subscrib\w*|download\w*|install\w*|updat\w*|upgrad\w*|discard\w*|overwrite|empty|clear|trash|bin|replace|record\w*|connect\w*|import|export|print\w*|stop|force|(?:un)?lock\w*|quit|eject|merge|reset|revert|cart|basket|icloud|network)\b/i;
const more = (name) => MORE.test(flat(name));
/** Is a thing with this name left alone? */
const leave = (name, role) => never(name, role) || more(name);

/* Items of the menu bar that harm nobody and that another item takes back. A menu that isn't in here is only opened and closed again. */
const PARTS = "(?:Sidebar|Toolbar|Status Bar|Path Bar|Tab Bar|Preview|Ruler|Favorites Bar|Markup Toolbar|Calendar List|Mini Map|Scale|Folders|Line Numbers|Tags|Attachments Browser)";
const GROUPS = [["as Icons", "as List", "as Columns", "as Gallery"], ["By Day", "By Week", "By Month", "By Year"], ["Day", "Week", "Month", "Year"], ["Basic", "Scientific", "Programmer"], ["Thumbnails", "Table of Contents", "Contact Sheet"], ["as Attachments", "as List"]];
const PAIRS = [[/^Zoom In$/, "Zoom Out"], [/^Zoom Out$/, "Zoom In"], [new RegExp(`^Show ${PARTS}$`), (n) => n.replace("Show", "Hide")], [new RegExp(`^Hide ${PARTS}$`), (n) => n.replace("Hide", "Show")]];
/** What an item of a menu promises, and which item takes it back: { promise, back } or null when it is left alone. `all`: the items of the same menu. */
function item(name, all) {
  const others = all.map((m) => m.path.at(-1)), pair = PAIRS.find(([what]) => what.test(name));
  if (pair) { const back = typeof pair[1] === "function" ? pair[1](name) : pair[1]; return { promise: /^Zoom/.test(name) ? "zoom" : "show or hide", back }; }
  const group = GROUPS.find((g) => g.includes(name) && g.filter((o) => others.includes(o)).length > 1), was = group && all.find((m) => m.mark && group.includes(m.path.at(-1)))?.path.at(-1);
  return was && was !== name ? { promise: "ticked", back: was } : null;
}
module.exports = { more, leave, item };
