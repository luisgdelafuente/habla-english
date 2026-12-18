import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

test("private local server and voice setup without credentials", async (t) => {
  const port = 34000 + (process.pid % 20000);
  const origin = "http://127.0.0.1:" + port;
  const server = spawn(process.execPath, ["server.mjs"], {
    env: { PORT: String(port) },
  });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(origin);
      break;
    } catch {
      await delay(50);
    }
  }
  assert.match(await (await fetch(origin)).text(), /Habla/);
  assert.deepEqual(await (await fetch(origin + "/voice")).json(), {
    enabled: false,
  });
  for (const path of ["/.env", "/.git/config", "/server.mjs", "/Habla.zip"])
    assert.equal((await fetch(origin + path)).status, 404);
  const call = (source) =>
    fetch(origin + "/voice", {
      method: "POST",
      headers: { origin: source, "Content-Type": "application/json" },
      body: JSON.stringify({ sdp: "v=0", apiKey: "invalid" }),
    });
  assert.equal((await call(origin)).status, 401);
  assert.equal((await call("https://example.org")).status, 403);
});
