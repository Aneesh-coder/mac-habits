"use strict";
/* What a site allows a program, by its robots.txt (RFC 9309): the rules for this tool's name, or else those for everybody. The longest rule that fits decides, and "allow" when two are as long. */
const NAME = "mac-habits";
function rules(text, name = NAME) {
  const groups = []; let agents = null;
  for (const raw of String(text).split(/\r?\n|\r/)) {
    const [, key, value] = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(raw.replace(/#.*/, "")) ?? []; if (!key) continue; const k = key.toLowerCase();
    if (k === "user-agent") { if (!agents || agents.closed) groups.push((agents = { names: [], rules: [], delay: 0 })); agents.names.push(value.toLowerCase()); continue; }
    if (!agents) continue; if (k === "allow" || k === "disallow") { agents.closed = true; if (value) agents.rules.push({ allow: k === "allow", path: value }); } else if (k === "crawl-delay") { agents.closed = true; agents.delay = Number(value) || 0; }
  }
  const mine = groups.filter((g) => g.names.includes(name)), all = mine.length ? mine : groups.filter((g) => g.names.includes("*"));
  return { rules: all.flatMap((g) => g.rules), delay: Math.max(0, ...all.map((g) => g.delay)) };
}
const pattern = (path) => new RegExp("^" + path.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$(?!$)/g, "\\$"));
function allowed(site, url) {
  const { pathname, search } = new URL(url), at = pathname + search;
  const fits = site.rules.filter((r) => pattern(r.path).test(at)).sort((a, b) => b.path.length - a.path.length || b.allow - a.allow)[0]; return fits ? fits.allow : true;
}
/** Reads the rules of a site. Without an answer nobody knows, and then the site is left alone; "there is none" (404 and the like) means that everything is allowed. Who is refused already here (401, 403, 429) stays away, too. */
async function read(origin, get = fetch) {
  try {
    const got = await get(new URL("/robots.txt", origin), { headers: { "user-agent": NAME }, signal: AbortSignal.timeout(10_000) });
    if (got.status >= 500 || [401, 403, 429].includes(got.status)) return { error: `robots.txt: answer ${got.status}` }; if (got.status >= 400) return { rules: [], delay: 0 }; return rules(await got.text());
  } catch (error) { return { error: `robots.txt: ${error.cause?.code ?? error.name}` }; }
}
module.exports = { rules, allowed, read, NAME };
