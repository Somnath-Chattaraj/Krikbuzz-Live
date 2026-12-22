import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { WebSocket } from "ws";
import { points } from "../game.js";
import { DatabaseSync } from "node:sqlite";
test(
  "API, fan-out latency, replay, chat, scoring, restart",
  { timeout: 25000 },
  async (t) => {
    let dir = mkdtempSync(tmpdir() + "/krik-"),
      proc,
      base,
      clients = [];
    async function start() {
      proc = spawn(process.execPath, ["server.js"], {
        env: {
          ...process.env,
          AI_URL: "",
          REDIS_URL: "",
          PORT: "0",
          DATA_DIR: dir,
          INTERVAL_MS: "240",
          REPLICA: "0",
        },
        stdio: ["ignore", "pipe", "inherit"],
      });
      base =
        "http://127.0.0.1:" +
        String((await once(proc.stdout, "data"))[0])
          .trim()
          .split(" ")
          .at(-1);
    }
    t.after(() => {
      clients.forEach((c) => c.terminate());
      proc.kill();
      rmSync(dir, { recursive: true, force: true });
    });
    await start();
    let token = "",
      path = "/api/matches/demo/";
    async function req(p, body, status = 200) {
      let r = await fetch(base + (p.startsWith("/") ? p : path + p), {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: body && JSON.stringify(body),
      });
      let d = await r.json();
      assert.equal(r.status, status, JSON.stringify(d).slice(0, 140));
      return d;
    }
    assert.deepEqual(await req("/api/health"), { status: "ok" });
    let cred = {
      email: "test@example.org",
      password: "my-pass-123",
      name: "Tester",
      role: "admin",
    };
    await req("simulate", {}, 401);
    assert.equal((await req("/api/auth/signup", cred)).user.role, "fan");
    await req("/api/auth/login", { ...cred, password: "wrongpass" }, 401);
    token = (await req("/api/auth/login", cred)).token;
    await req("simulate", {}, 403);
    await req("chat", { text: "you idiot" }, 422);
    let seen = [],
      latency = [],
      chat = [];
    async function connect(since, i) {
      let ws = new WebSocket(
        base.replace("http", "ws") + "/ws?matchId=demo&since=" + since,
      );
      clients.push(ws);
      seen[i] = [];
      ws.on("message", (raw) => {
        let d = JSON.parse(raw);
        if (d.type === "ball") {
          seen[i].push(d.seq);
          if (i < 50) latency.push(Date.now() - d.at);
        }
        if (d.type === "chat") chat.push(d.id);
      });
      await once(ws, "open");
    }
    let initial = (await req("/api/matches"))[0].seq;
    await Promise.all(
      Array.from({ length: 50 }, (_, i) => connect(initial, i)),
    );
    let wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 5; i++) await req("chat", { text: "great game" });
    await req("chat", { text: "sixth" }, 429);
    let w;
    do {
      w = (await req("/api/matches"))[0].next;
      if (!w) await wait(100);
    } while (!w);
    let pick = { ...w, bucket: "6-10" };
    await req("predictions", pick);
    await req("predictions", pick, 409);
    await wait(1400);
    assert.equal(chat.length, 250);
    for (let list of seen) {
      assert.ok(list.length >= 5);
      assert.deepEqual(
        list.slice(0, 5),
        [1, 2, 3, 4, 5].map((x) => x + initial),
      );
    }
    assert.ok(Math.max(...latency) < 1000);
    t.diagnostic(
      "50 sockets, " +
        latency.length +
        " receipts, max " +
        Math.max(...latency) +
        " ms",
    );
    await connect(initial, 50);
    await wait(300);
    let rest = (await req("balls?since=" + initial)).balls;
    assert.deepEqual(
      seen[50].slice(0, 5),
      rest.slice(0, 5).map((d) => d.seq),
    );
    for (let i = 0; i < seen[50].length; i++)
      assert.equal(seen[50][i], initial + i + 1);
    await req("predictions", pick, 409);
    let b;
    for (let i = 0; i < 40 && !b; i++) {
      await wait(125);
      b = (await req("balls?since=" + initial)).balls.find(
        (d) =>
          d.over === w.over &&
          d.innings === w.innings &&
          (d.complete || d.ended),
      );
    }
    if (b)
      assert.equal(
        (await req("leaderboard")).leaderboard[0].points,
        points(b.overRuns, pick.bucket),
      );
    else assert.ok(rest.some((d) => d.ended));
    assert.ok(
      (await req("ask", { question: "who is the top scorer?" })).answer,
    );
    clients.forEach((c) => c.terminate());
    proc.kill();
    await once(proc, "exit");
    let db = new DatabaseSync(dir + "/live.sqlite");
    db.exec("UPDATE users SET role='admin'");
    db.close();
    await start();
    assert.ok((await req("simulate", {})).seq > initial);
    assert.equal((await req("snapshot")).chat.length, 5);
  },
);
