import express from "express";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomBytes, scrypt, createHash, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { WebSocketServer } from "ws";
import { createClient } from "redis";
import * as push from "web-push";
import { fresh, deliver, buckets, points, windowFor } from "./game.js";
import * as ai from "./ai.js";
import { embedded, writeLine } from "./inference.js";
const env = process.env,
  dir = env.DATA_DIR || "data",
  primary = env.REPLICA !== "1",
  instance = randomBytes(10).toString("hex");
mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(dir + "/live.sqlite");
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,hash TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,json TEXT);
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE IF NOT EXISTS picks(uid INTEGER,game INTEGER,innings INTEGER,over INTEGER,bucket TEXT,points INTEGER,PRIMARY KEY(uid,game,innings,over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,uid INTEGER,text TEXT,at INTEGER);
CREATE INDEX IF NOT EXISTS chat_limit ON chat(uid,at);
CREATE INDEX IF NOT EXISTS over_picks ON picks(game,innings,over);
CREATE TABLE IF NOT EXISTS subscriptions(endpoint TEXT PRIMARY KEY,json TEXT);`);
const get = (q, ...p) => db.prepare(q).get(...p),
  all = (q, ...p) => db.prepare(q).all(...p),
  run = (q, ...p) => db.prepare(q).run(...p);
function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    let result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
const read = (k) =>
    JSON.parse(get("SELECT v FROM kv WHERE k=?", k)?.v || "null"),
  save = (k, v) =>
    run("INSERT OR REPLACE INTO kv VALUES(?,?)", k, JSON.stringify(v));
ai.attachStorage({ read, save, tx });
const vapid = tx(() => {
  let keys = read("keys") || push.generateVAPIDKeys();
  save("keys", keys);
  return keys;
});
push.setVapidDetails(
  env.PUSH_CONTACT || "mailto:admin@example.com",
  vapid.publicKey,
  vapid.privateKey,
);
async function notify(d) {
  for (let sub of all("SELECT * FROM subscriptions"))
    push
      .sendNotification(
        JSON.parse(sub.json),
        JSON.stringify({
          title: "Wicket! " + d.score + "/" + d.wickets,
          body: d.commentary,
        }),
        { TTL: 60 },
      )
      .catch((e) => {
        if ([404, 410].includes(e.statusCode))
          run("DELETE FROM subscriptions WHERE endpoint=?", sub.endpoint);
      });
}
const state = () => read("live") || { seq: 0, ...fresh() },
  decode = (row) => JSON.parse(row.json),
  recent = (n = 30) =>
    all("SELECT json FROM balls ORDER BY seq DESC LIMIT ?", n)
      .reverse()
      .map(decode);
const board = () =>
  all(
    "SELECT users.id,name,sum(coalesce(points,0)) points,count(points) played,sum(case when points=10 then 1 else 0 end) correct FROM picks JOIN users ON users.id=uid GROUP BY uid ORDER BY points DESC,correct DESC,users.id LIMIT 100",
  );
const app = express(),
  server = createServer(app),
  hub = new WebSocketServer({ noServer: true, maxPayload: 1024 });
let pub;
function send(ws, msg) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 2000000) return ws.terminate();
  ws.send(msg);
}
function broadcast(event) {
  let data = JSON.stringify(event);
  for (let ws of hub.clients) {
    if (event.type === "ball") {
      if (ws.replaying) continue;
      if (event.seq <= ws.seq) continue;
      if (event.seq !== ws.seq + 1) {
        ws.close(1012);
        continue;
      }
      ws.seq = event.seq;
    }
    send(ws, data);
  }
}
function emit(event) {
  broadcast(event);
  if (pub?.isReady)
    pub
      .publish("krikbuzz:demo", JSON.stringify({ instance, event }))
      .catch(console.error);
}
if (env.REDIS_URL) {
  pub = createClient({ url: env.REDIS_URL, disableOfflineQueue: true });
  let sub = pub.duplicate();
  for (let c of [pub, sub]) c.on("error", (e) => console.warn(e.message));
  sub.on("reconnecting", () => {
    for (let ws of hub.clients) ws.close(1012);
  });
  await Promise.all([pub.connect(), sub.connect()]);
  await sub.subscribe("krikbuzz:demo", (data) => {
    let m = JSON.parse(data);
    if (m.instance !== instance) broadcast(m.event);
  });
}
const valid = (s) =>
  typeof s === "string" && /^\d+$/.test(s) && Number.isSafeInteger(+s);
server.on("upgrade", (req, socket, head) => {
  let u = new URL(req.url, "http://localhost"),
    since = u.searchParams.get("since");
  if (
    u.pathname != "/ws" ||
    u.searchParams.get("matchId") !== "demo" ||
    (since !== null && !valid(since))
  )
    return socket.destroy();
  hub.handleUpgrade(req, socket, head, (ws) => {
    ws.on("error", () => ws.terminate());
    ws.alive = true;
    ws.on("pong", () => (ws.alive = true));
    ws.seq = since === null ? state().seq : +since;
    // Page replay so a long absence cannot starve live fans. Live events are
    // already committed to the same log, so the cursor catches those too.
    ws.replaying = true;
    function replay() {
      if (ws.readyState !== 1) return;
      if (ws.bufferedAmount > 256000) return setTimeout(replay, 15);
      let rows = all(
        "SELECT seq,json FROM balls WHERE seq>? ORDER BY seq LIMIT 64",
        ws.seq,
      );
      for (let row of rows) {
        send(ws, row.json);
        ws.seq = row.seq;
      }
      if (rows.length === 64) setImmediate(replay);
      else ws.replaying = false;
    }
    replay();
  });
});
setInterval(() => {
  for (let ws of hub.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 15000);
async function enrich(d) {
  const generated = await writeLine(d);
  const line = generated || (ai.enabled && (await ai.commentary(d)));
  if (!line) return;
  d.commentary = line;
  d.ai = true;
  d.source = generated ? "SmolLM2" : "model-selected";
  run("UPDATE balls SET json=? WHERE seq=?", JSON.stringify(d), d.seq);
  emit({ type: "commentary", seq: d.seq, commentary: line, source: d.source });
}
function tick(seed = false) {
  let { d, s } = tx(() => {
    let prev = state(),
      { data: d, state: s } = deliver(prev, prev.seq + 1);
    s.seq = d.seq;
    d.state = s;
    d.commentary = ai.lines(d)[d.seq % ai.lines(d).length];
    if (d.complete || d.ended)
      for (let p of all(
        "SELECT rowid,bucket FROM picks WHERE game=? AND innings=? AND over=?",
        d.game,
        d.innings,
        d.over,
      ))
        run(
          "UPDATE picks SET points=? WHERE rowid=?",
          points(d.overRuns, p.bucket),
          p.rowid,
        );
    if (d.ended && d.innings === 1) save("firstInnings", s);
    save("live", s);
    run("INSERT INTO balls VALUES(?,?)", d.seq, JSON.stringify(d));
    return { d, s };
  });
  if (seed) return;
  emit(d);
  if (d.complete || d.ended)
    emit({ type: "leaderboard", leaderboard: board() });
  if (d.wicket) setImmediate(() => notify(d));
  if (embedded || ai.enabled) enrich(d).catch(console.error);
  if (d.ended)
    ai.highlights(s)
      .then((lines) => {
        let summary = {
          type: "summary",
          game: s.game,
          innings: s.innings,
          lines,
        };
        save("summary", summary);
        emit(summary);
      })
      .catch(console.error);
  return d;
}
if (!primary && !pub) throw Error("REPLICA requires REDIS_URL");
if (primary) {
  if (!state().seq) for (let n = 0; n < 52; n++) tick(true);
  setInterval(
    tick,
    Math.max(100, Math.min(2700, Number(env.INTERVAL_MS) || 2400)),
  );
}
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  );
  res.set("Referrer-Policy", "no-referrer");
  next();
});
app.use(express.json({ limit: "8kb" }));
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  if (req.path.startsWith("/api")) res.set("Cache-Control", "no-store");
  next();
});
const fail = (res, status, error) => res.status(status).json({ error }),
  hash = (t) => createHash("sha256").update(t).digest("hex"),
  derive = promisify(scrypt);
const user = (req) =>
  get(
    "SELECT id,email,name,role FROM users JOIN sessions ON users.id=uid WHERE token=? AND expires>?",
    hash(req.get("authorization")?.match(/^Bearer (.+)$/i)?.[1] || ""),
    Date.now(),
  );
function auth(req, res, next) {
  req.user = user(req);
  if (!req.user) return fail(res, 401, "Sign in to continue");
  next();
}
app.get("/api/health", (_, res) => res.json({ status: "ok" }));
const limits = new Map();
function limit(id, n, ms) {
  let now = Date.now(),
    times = (limits.get(id) || []).filter((t) => t > now - ms);
  if (times.length >= n) return true;
  limits.set(id, [...times, now]);
  return false;
}
setInterval(() => {
  for (let [k, v] of limits)
    if (v.at(-1) < Date.now() - 60000) limits.delete(k);
}, 60000);
app.post(["/api/auth/signup", "/api/auth/login"], async (req, res) => {
  let { email, password, name } = req.body || {},
    signup = req.path.endsWith("signup");
  if (
    typeof email !== "string" ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    email.length > 254 ||
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128 ||
    (signup && (typeof name !== "string" || !name.trim() || name.length > 40))
  )
    return fail(
      res,
      400,
      "Enter valid details and a password of 8–128 characters",
    );
  email = email.toLowerCase();
  if (limit("auth" + email, 15, 60000) || limit("ip" + req.ip, 100, 60000))
    return fail(res, 429, "Try again in a minute");
  let row = get("SELECT * FROM users WHERE email=?", email),
    salt = row?.salt || randomBytes(16).toString("hex"),
    digest = await derive(password, salt, 64);
  if (signup) {
    if (
      !run(
        "INSERT OR IGNORE INTO users(email,name,salt,hash,role) VALUES(?,?,?,?,'fan')",
        email,
        name.trim(),
        salt,
        digest.toString("hex"),
      ).changes
    )
      return fail(res, 409, "Email already registered");
  } else if (!row || !timingSafeEqual(digest, Buffer.from(row.hash, "hex")))
    return fail(res, 401, "Invalid email or password");
  let profile = get(
      "SELECT id,email,name,role FROM users WHERE email=?",
      email,
    ),
    token = randomBytes(32).toString("hex");
  run(
    "INSERT INTO sessions VALUES(?,?,?)",
    hash(token),
    profile.id,
    Date.now() + 604800000,
  );
  res.json({ token, user: profile });
});
app.post("/api/auth/logout", auth, (req, res) => {
  run(
    "DELETE FROM sessions WHERE token=?",
    hash(req.get("authorization").slice(7)),
  );
  res.sendStatus(204);
});
function match() {
  let s = state();
  return {
    id: "demo",
    name: "India vs Australia",
    status: "live",
    ...s,
    next: windowFor(s),
  };
}
app.get("/api/matches", (_, res) => res.json([match()]));
let api = express.Router();
app.use("/api/matches/demo", api);
api.get("/balls", (req, res) => {
  let since = req.query.since ?? "0";
  if (!valid(since)) return fail(res, 400, "Invalid sequence");
  let cursor = +since,
    end = state().seq;
  res.type("json").write('{"balls":[');
  function page() {
    if (res.destroyed) return;
    let rows = all(
      "SELECT seq,json FROM balls WHERE seq>? AND seq<=? ORDER BY seq LIMIT 64",
      cursor,
      end,
    );
    if (!rows.length) return res.end("]}");
    let prefix = cursor === +since ? "" : ",";
    cursor = rows.at(-1).seq;
    if (!res.write(prefix + rows.map((r) => r.json).join(",")))
      res.once("drain", page);
    else setImmediate(page);
  }
  page();
});
api.get("/leaderboard", (_, res) => res.json({ leaderboard: board() }));
const chats = () =>
  all(
    "SELECT chat.id,name,text,at FROM chat JOIN users ON users.id=uid ORDER BY chat.id DESC LIMIT 60",
  ).reverse();
api.get("/snapshot", (req, res) => {
  let u = user(req);
  res.json(
    tx(() => ({
      match: match(),
      balls: recent(),
      chat: chats(),
      leaderboard: board(),
      summary: read("summary"),
      user: u,
      picks: u
        ? all(
            "SELECT * FROM picks WHERE uid=? ORDER BY rowid DESC LIMIT 5",
            u.id,
          )
        : [],
      key: vapid.publicKey,
      ai: ai.enabled || embedded,
    })),
  );
});
api.post("/predictions", auth, (req, res) => {
  let { game, innings, over, bucket } = req.body || {};
  if (
    !buckets.includes(bucket) ||
    !Number.isInteger(innings) ||
    !Number.isInteger(over)
  )
    return fail(res, 400, "Invalid prediction");
  let pick = tx(() => {
    let w = windowFor(state());
    if (
      !w ||
      w.over !== over ||
      w.innings !== innings ||
      (game !== undefined && game !== w.game)
    )
      return null;
    return run(
      "INSERT OR IGNORE INTO picks VALUES(?,?,?,?,?,NULL)",
      req.user.id,
      w.game,
      innings,
      over,
      bucket,
    ).changes
      ? { ...w, bucket }
      : null;
  });
  if (!pick) return fail(res, 409, "Over locked or already predicted");
  res.json(pick);
});
api.post("/chat", auth, async (req, res) => {
  let text = req.body?.text,
    uid = req.user.id;
  if (typeof text !== "string" || !text.trim() || text.length > 280)
    return fail(res, 400, "Write 1–280 characters");
  if (limit("chat" + uid, 12, 10000))
    return fail(res, 429, "Five messages per 10 seconds. Try again shortly.");
  if (!(await ai.allowed(text.trim())))
    return fail(res, 422, "Please keep chat respectful");
  let at = Date.now(),
    id = tx(() => {
      if (
        get("SELECT count(*) n FROM chat WHERE uid=? AND at>?", uid, at - 10000)
          .n >= 5
      )
        return 0;
      return run(
        "INSERT INTO chat(uid,text,at) VALUES(?,?,?)",
        uid,
        text.trim(),
        at,
      ).lastInsertRowid;
    });
  if (!id) return fail(res, 429, "Slow down for a moment");
  let msg = { id, type: "chat", text: text.trim(), at, name: req.user.name };
  emit(msg);
  res.json(msg);
});
api.post("/ask", async (req, res) => {
  let q = req.body?.question;
  if (typeof q !== "string" || !q.trim() || q.length > 300)
    return fail(res, 400, "Ask a short match question");
  if (limit("ask" + (user(req)?.id || req.ip), 30, 60000))
    return fail(res, 429, "Try again in a minute");
  let s = state();
  // Older databases may be mid-chase without the saved innings break.
  let first = s.innings === 2 ? read("firstInnings") : undefined;
  if (s.innings === 2 && first?.game !== s.game) {
    const row = get(
      "SELECT json FROM balls WHERE seq < ? AND json_extract(json, '$.innings') = 1 ORDER BY seq DESC LIMIT 1",
      s.seq,
    );
    first = row && decode(row).state;
  }
  const last = get("SELECT json FROM balls WHERE seq=?", s.seq);
  res.json({
    answer: await ai.ask(q, s, last ? [decode(last)] : [], first),
    seq: s.seq,
  });
});
api.post("/simulate", auth, (req, res) => {
  if (req.user.role !== "admin") return fail(res, 403, "Admin only");
  res.json(tick());
});
api.post("/push", (req, res) => {
  let sub = req.body;
  if (
    typeof sub?.endpoint !== "string" ||
    !/^https:\/\/(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com)\//i.test(
      sub?.endpoint,
    ) ||
    !sub.keys?.auth ||
    !sub.keys?.p256dh
  )
    return fail(res, 400, "Unsupported push provider");
  if (req.query.remove)
    run("DELETE FROM subscriptions WHERE endpoint=?", sub.endpoint);
  else
    run(
      "INSERT OR REPLACE INTO subscriptions VALUES(?,?)",
      sub.endpoint,
      JSON.stringify(sub),
    );
  res.json({ ok: true });
});
app.use("/api", (_, res) => fail(res, 404, "Not found"));
app.use(express.static("dist"));
app.use((e, req, res, next) => {
  if (!e.status) console.error(e);
  fail(res, e.status || 500, "Request failed");
});
server.listen(env.PORT || 3000, "0.0.0.0", () =>
  console.log("Live on", server.address().port),
);
