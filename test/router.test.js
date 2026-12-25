import test from "node:test";
import assert from "node:assert/strict";
import { fresh, deliver } from "../game.js";
test("OpenRouter uses free routing, caches no player data and caps calls", async (t) => {
  process.env.AI_URL = "https://openrouter.ai/api/v1/";
  process.env.AI_MODEL = "unwanted-paid-model";
  process.env.AI_KEY = "dummy";
  const ai = await import("../ai.js?free");
  const data = new Map();
  ai.attachStorage({
    tx: (fn) => fn(),
    read: (k) => data.get(k),
    save: (k, v) => data.set(k, v),
  });
  let requests = [];
  let clock = Date.now();
  t.mock.method(Date, "now", () => clock);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push([url, JSON.parse(options.body)]);
    return Response.json({ choices: [{ message: { content: "0" } }] });
  });
  const { data: ball, state } = deliver(fresh(), 1, 4);
  assert.match(await ai.commentary(ball), /Rohit/);
  assert.match(
    await ai.commentary({ ...ball, batter: "Current player" }),
    /Current player/,
  );
  assert.equal(requests.length, 1);
  assert.equal(requests[0][0], "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(requests[0][1].model, "openrouter/free");
  assert.ok(!JSON.stringify(requests).includes("Rohit"));
  for (let n = 0; n < 6; n++) await ai.highlights(state);
  assert.equal(requests.length, 4);
  for (let n = 0; n < 4; n++) {
    for (let j = 0; j < 22; j++) await ai.allowed("Great match");
    assert.equal(requests.length, Math.min((n + 1) * 20, 50));
    clock += 61000;
  }
  assert.match(await ai.ask("Who is the top scorer?", state, [ball]), /Rohit/);
  assert.equal(await ai.allowed("you idiot"), false);
  assert.equal(requests.length, 50);
  clock += 86400000;
  await ai.allowed("Well played");
  assert.equal(requests.length, 51);
});

test("Empty provider replies preserve the recorded answer and local abuse filter", async (t) => {
  process.env.AI_URL = "https://openrouter.ai/api/v1";
  process.env.AI_KEY = "dummy";
  const ai = await import("../ai.js?empty");
  const data = new Map();
  ai.attachStorage({
    tx: (fn) => fn(),
    read: (k) => data.get(k),
    save: (k, v) => data.set(k, v),
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content: null } }] }),
  );
  const { state, data: ball } = deliver(fresh(), 1, 6);
  assert.match(
    await ai.ask("Who is the top scorer?", state, [ball]),
    /Rohit Sharma.*6/,
  );
  assert.equal(await ai.allowed("you idiot"), false);
  assert.equal(await ai.commentary(ball), undefined);
});
