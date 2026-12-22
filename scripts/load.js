import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { once } from "node:events";
let urls = process.argv.slice(2);
if (!urls.length) urls.push("http://localhost:3000");
const seq = (await (await fetch(urls[0] + "/api/matches")).json())[0].seq;
let sockets = [],
  seen = [],
  latency = [];
async function open(i, since) {
  let socket = new WebSocket(
    urls[i % urls.length].replace(/^http/, "ws") +
      "/ws?matchId=demo&since=" +
      since,
  );
  sockets.push(socket);
  let list = (seen[i] = []);
  socket.on("message", (raw) => {
    let d = JSON.parse(raw);
    if (d.type !== "ball") return;
    assert.equal(d.seq, since + list.length + 1);
    list.push(d.seq);
    if (i < 50) latency.push(Date.now() - d.at);
  });
  await once(socket, "open");
}
try {
  await Promise.all(Array.from({ length: 50 }, (_, i) => open(i, seq)));
  await new Promise((r) => setTimeout(r, 12500));
  let min = Math.min(...seen.map((l) => l.length));
  assert.ok(min >= 4);
  assert.ok(Math.max(...latency) < 1000);
  console.log(
    "50 clients, %d deliveries each minimum, %d total receipts, worst %d ms",
    min,
    latency.length,
    Math.max(...latency),
  );
  await open(51, seq);
  await new Promise((r) => setTimeout(r, 750));
  assert.deepEqual(seen[51].slice(0, min), seen[0].slice(0, min));
  console.log("Ordered replay passed");
} finally {
  sockets.forEach((s) => s.terminate());
}
