"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { serve } = require("../web/server.js");
test("the page's server tells what arrived", async () => {
  let time = 1000; const server = serve({ now: () => time }); await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const at = "http://127.0.0.1:" + server.address().port, get = async (path) => (await fetch(at + path)).json();
  try {
    assert.match(await (await fetch(at)).text(), /<button id="alpha">Alpha/);
    assert.deepEqual(await get("/events"), { ready: false, clicks: [] });
    for (const path of ["/ready", "/click/alpha", "/click/beta", "/fresh"]) await get(path);
    time = 1040; assert.deepEqual(await get("/events"), { ready: true, clicks: ["alpha", "beta"], freshAgo: 40 });
    await get("/forget"); assert.deepEqual(await get("/events"), { ready: false, clicks: [] }, "an earlier page doesn't count as the new one");
    assert.equal((await fetch(at + "/click/other")).status, 404);
  } finally { server.closeAllConnections(); server.close(); }
});
