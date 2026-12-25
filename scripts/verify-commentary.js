import assert from "node:assert/strict";
import { WebSocket } from "ws";
const origin = process.argv[2] || "http://localhost:3000";
const endpoint = origin + "/api/matches/demo/";
const { match } = await (await fetch(endpoint + "snapshot")).json();
const ws = new WebSocket(
  origin.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + match.seq,
);
let next = match.seq + 1;
const got = new Map();
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("Timed out waiting for model output")),
      45000,
    );
    ws.on("error", reject);
    ws.on("message", (raw) => {
      try {
        const d = JSON.parse(raw);
        if (d.type === "ball") {
          assert.equal(d.seq, next++);
          assert.match(d.commentary, /^[^\r\n]+$/);
          if (got.size < 5) got.set(d.seq, null);
        }
        if (d.type === "commentary" && got.has(d.seq)) {
          assert.equal(d.source, "SmolLM2");
          assert.match(d.commentary, /^[^\r\n]+$/);
          got.set(d.seq, d.commentary);
          if (got.size === 5 && [...got.values()].every(Boolean)) {
            clearTimeout(timer);
            resolve();
          }
        }
      } catch (e) {
        clearTimeout(timer);
        reject(e);
      }
    });
  });
  const { balls } = await (
    await fetch(endpoint + "balls?since=" + match.seq)
  ).json();
  for (const [seq, line] of got) {
    const stored = balls.find((b) => b.seq === seq);
    assert.equal(stored.commentary, line);
    assert.equal(stored.ai, true);
    console.log(seq, line);
  }
} finally {
  ws.close();
}
