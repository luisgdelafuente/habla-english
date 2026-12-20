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
    passcode: false,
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

test("passcode is required when HABLA_PASSCODE is set", async (t) => {
  const port = 35000 + (process.pid % 20000);
  const origin = "http://127.0.0.1:" + port;
  const server = spawn(process.execPath, ["server.mjs"], {
    env: { PORT: String(port), HABLA_PASSCODE: "secret", OPENAI_API_KEY: "sk-test-not-real-0000" },
  });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try { await fetch(origin); break; } catch { await delay(50); }
  }
  assert.deepEqual(await (await fetch(origin + "/voice")).json(), { enabled: true, passcode: true });
  const call = (passcode) =>
    fetch(origin + "/voice", {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({ sdp: "v=0", passcode }),
    });
  assert.equal((await call(undefined)).status, 423);
  assert.equal((await call("wrong")).status, 423);
});

test("netlify function guards the voice endpoint", async () => {
  process.env.OPENAI_API_KEY = "sk-test-not-real-0000";
  process.env.HABLA_PASSCODE = "secret";
  const { default: handler } = await import("./netlify/functions/voice.mjs");
  const url = "https://habla.example/voice";
  assert.deepEqual(await (await handler(new Request(url))).json(), { enabled: true, passcode: true });
  const post = (origin, body) =>
    handler(new Request(url, { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  assert.equal((await post("https://evil.example", { sdp: "v=0", passcode: "secret" })).status, 403);
  assert.equal((await post("https://habla.example", { sdp: "v=0", passcode: "nope" })).status, 423);
  assert.equal((await post("https://habla.example", { sdp: "nope", passcode: "secret" })).status, 400);
});

test("simulation endpoints validate requests without spending credits", async (t) => {
  const port = 36000 + (process.pid % 20000);
  const origin = "http://127.0.0.1:" + port;
  const server = spawn(process.execPath, ["server.mjs"], { env: { PORT: String(port) } });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try { await fetch(origin); break; } catch { await delay(50); }
  }
  const post = (path, body, source = origin) =>
    fetch(origin + path, {
      method: "POST",
      headers: { origin: source, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await post("/simulate", { role: "teacher", history: [] }, "https://evil.example")).status, 403);
  assert.equal((await post("/simulate", { role: "teacher", history: [] })).status, 401);
  assert.equal((await post("/speak", { role: "student", text: "Hi" })).status, 401);
  const key = "sk-test-not-real-0000";
  assert.equal((await post("/simulate", { role: "nobody", history: [], apiKey: key })).status, 400);
  assert.equal((await post("/speak", { role: "student", text: "", apiKey: key })).status, 400);
});

test("netlify simulate function guards origin and input", async () => {
  process.env.OPENAI_API_KEY = "sk-test-not-real-0000";
  delete process.env.HABLA_PASSCODE;
  const { default: handler } = await import("./netlify/functions/simulate.mjs");
  const post = (path, origin, body) =>
    handler(new Request("https://habla.example" + path, { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  assert.equal((await post("/simulate", "https://evil.example", { role: "teacher", history: [] })).status, 403);
  assert.equal((await post("/simulate", "https://habla.example", { role: "x", history: [] })).status, 400);
  assert.equal((await post("/speak", "https://habla.example", { role: "teacher", text: "" })).status, 400);
});
