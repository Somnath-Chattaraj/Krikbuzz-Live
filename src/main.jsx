import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  BellRing,
  Radio,
  MessageCircle,
  ChartNoAxesColumn,
  Trophy,
  Target,
  Sparkles,
  SendHorizontal,
  Mic,
  X,
  LogOut,
  LockKeyhole,
  Check,
  Activity,
  MessagesSquare,
} from "lucide-react";
import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "./style.css";
import Stadium from "./Stadium";
import { windowFor, teams, buckets, points } from "../game";
const base = "/api/matches/demo/";
async function api(path, body) {
  let r = await fetch(path.startsWith("/") ? path : base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + (localStorage.token || ""),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return;
  let d = await r.json();
  if (!r.ok) throw Error(d.error || "Unable to connect");
  return d;
}
const short = ["IND", "AUS"];
function Flag({ i }) {
  return i ? (
    <svg viewBox="0 0 60 40" className="flag">
      <rect width="60" height="40" fill="#093497" />
      <path stroke="white" strokeWidth="5" d="M0 0L30 20M30 0L0 20" />
      <path stroke="#e43d54" strokeWidth="2" d="M0 0L30 20M30 0L0 20" />
      <path stroke="white" strokeWidth="7" d="M15 0V20M0 10H30" />
      <path stroke="#e43d54" strokeWidth="4" d="M15 0V20M0 10H30" />
      {[
        [15, 31, 7],
        [44, 7],
        [37, 18],
        [52, 16],
        [45, 32],
        [48, 23, 2],
      ].map(([x, y, r = 4]) => (
        <path
          key={x}
          fill="white"
          transform={`translate(${x} ${y}) scale(${r / 5})`}
          d="M0 -5L1 -2 4 -3 2 0 5 1 2 2 2 5 0 3 -2 5 -2 2 -5 1 -2 0 -4 -3 -1 -2Z"
        />
      ))}
    </svg>
  ) : (
    <svg viewBox="0 0 60 40" className="flag">
      <rect width="60" height="40" fill="white" />
      <path fill="#ff963a" d="M0 0H60V13H0Z" />
      <path fill="#099352" d="M0 27H60V40H0Z" />
      <circle cx="30" cy="20" r="5.5" stroke="#182b9e" fill="none" />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          transform={"rotate(" + 15 * i + " 30 20)"}
          stroke="#182b9e"
          strokeWidth=".45"
          d="M30 14V26"
        />
      ))}
    </svg>
  );
}
function Ball({ v }) {
  return <span className={"ball v" + v}>{v === 0 ? "•" : v}</span>;
}
function Score({ s, online }) {
  let i = s.innings - 1,
    b = s.bowl[s.bowler],
    a = s.bat[s.strike],
    c = s.bat[s.other];
  return (
    <section className="hero">
      <div className="sky">
        <Stadium />
        <div className="scrim" />
        <div className="details">
          <div className="meta">
            <span className={online ? "live" : "live off"}>
              <i />
              {online ? "LIVE" : "OFFLINE"}
            </span>{" "}
            T20 simulation <em>•</em> Match {s.game}
          </div>
          <div className="teams">
            <Flag i={i} />
            {teams[i]} <small>vs</small>
            <Flag i={1 - i} />
            {teams[1 - i]}
          </div>
          <div className="score" aria-live="polite" aria-atomic="true">
            {s.score}
            <span>/</span>
            {s.wickets}{" "}
            <small>
              {s.overs} <span>ov</span>
            </small>
          </div>
          <div className="rates">
            CRR <b>{s.rate}</b>
            <em /> {i ? "Target" : "Projected"}{" "}
            <b>{s.target || Math.round(+s.rate * 20)}</b>
            <em />
            {i
              ? s.done
                ? s.score >= s.target
                  ? "Australia won"
                  : s.score === s.target - 1
                    ? "Match tied"
                    : "India won"
                : s.target - s.score + " needed off " + (120 - s.legal)
              : "1st innings"}
          </div>
        </div>
        <div className="recent">
          <div>
            <strong>
              Over{" "}
              {Math.ceil((s.legal || 1) / 6) +
                (s.legal && s.legal % 6 === 0 && s.started ? 1 : 0)}
            </strong>
            <span>
              {s.recent.reduce(
                (n, o) => n + (o === "W" ? 0 : typeof o === "number" ? o : 1),
                0,
              )}{" "}
              runs
            </span>
          </div>
          <div>
            {s.recent.map((v, i) => (
              <Ball key={i} v={v} />
            ))}
            {Array.from(
              { length: s.started ? 6 - (s.legal % 6) : 0 },
              (_, i) => (
                <span className="emptyball" key={"e" + i} />
              ),
            )}
          </div>
        </div>
      </div>
      <div className="players">
        {[a, c].map((p, n) => (
          <div key={n}>
            <span>
              {n === 0 && !s.done && <span className="bat">🏏</span>}
              {p.name}
            </span>
            <strong>
              {p.r} <small>({p.b})</small>
            </strong>
          </div>
        ))}
        <div>
          <span>
            <img src="/ball.svg" width="18" />
            {s.bowler}
          </span>
          <strong>
            {b.w}/{b.r}{" "}
            <small>
              ({Math.floor(b.b / 6)}.{b.b % 6})
            </small>
          </strong>
        </div>
      </div>
    </section>
  );
}
function Feed({ balls }) {
  let [filter, set] = useState("All balls");
  let list = balls
    .filter(
      (d) =>
        filter === "All balls" ||
        (filter === "Wickets" ? d.wicket : d.runs >= 4),
    )
    .reverse();
  return (
    <>
      <div className="filters">
        {["All balls", "Boundaries", "Wickets"].map((f) => (
          <button
            key={f}
            className={filter === f ? "sel" : ""}
            onClick={() => set(f)}
          >
            {f}
          </button>
        ))}
        <span>
          <Sparkles size={15} />
          {list.some((b) => b.ai) ? "AI-assisted text" : "Text commentary"}
        </span>
      </div>
      {!list.length && <p>No {filter.toLowerCase()} in the recent feed.</p>}
      {list.map((d, i) => (
        <div key={d.seq}>
          {d.ended && (
            <div className="end">
              Innings complete · {d.score}/{d.wickets}
            </div>
          )}
          {d.complete && (
            <div className="end">
              End of over {d.over}{" "}
              <span>
                {d.overRuns} runs · {short[d.innings - 1]} {d.score}/{d.wickets}
              </span>
            </div>
          )}
          <article data-seq={d.seq}>
            <time>{d.label}</time>
            <Ball v={d.outcome} />
            <div>
              <b>
                {d.bowler} to {d.batter}
              </b>
              <p>
                {d.commentary}{" "}
                {d.ai && (
                  <span
                    className="model-credit"
                    title={
                      d.source === "SmolLM2"
                        ? "Generated by SmolLM2"
                        : "Model-selected line"
                    }
                  >
                    AI
                  </span>
                )}
              </p>
            </div>
          </article>
        </div>
      ))}
    </>
  );
}
function Card({ s, summary }) {
  return (
    <div className="pad">
      <h3>
        {teams[s.innings - 1]} · {s.score}/{s.wickets} ({s.overs})
      </h3>
      <table>
        <thead>
          <tr>
            <th>Batting</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {s.bat.map((p, i) => (
            <tr key={i}>
              <td>
                {p.name}
                {p.out ? " · out" : i === s.strike ? " *" : ""}
              </td>
              <td>{p.r}</td>
              <td>{p.b}</td>
              <td>{p.fours}</td>
              <td>{p.sixes}</td>
              <td>{p.b ? ((100 * p.r) / p.b).toFixed(1) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Extras · {s.score - s.bat.reduce((n, p) => n + p.r, 0)}</p>
      <table>
        <thead>
          <tr>
            <th>Bowling</th>
            <th>O</th>
            <th>R</th>
            <th>W</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(s.bowl).map(([n, b]) => (
            <tr key={n}>
              <td>{n}</td>
              <td>
                {Math.floor(b.b / 6)}.{b.b % 6}
              </td>
              <td>{b.r}</td>
              <td>{b.w}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {summary && (
        <>
          <h3>Last innings · Match {summary.game}</h3>
          {summary.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </>
      )}
    </div>
  );
}
function Board({ rows, user }) {
  return (
    <div className="pad">
      <h3>All-time leaderboard</h3>
      <p>10 points for an exact pick, 3 for a neighbouring bucket.</p>
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th>Fan</th>
              <th>Scored</th>
              <th>Exact</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id}>
                <td>
                  {i + 1}. {r.name}
                  {user?.id === r.id ? " (you)" : ""}
                </td>
                <td>{r.played}</td>
                <td>{r.correct}</td>
                <td>{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>No scores yet. Predict an over to join.</p>
      )}
    </div>
  );
}
function Predict({ w, picks, submit, user }) {
  let [bucket, set] = useState(""),
    pick = picks.find(
      (p) =>
        w && w.game === p.game && w.over === p.over && w.innings === p.innings,
    ),
    prev = picks.find((p) => p.points != null);
  return (
    <section className="panel pad predict">
      <h3>
        <Target /> Predict the over <small>+10 pts</small>
      </h3>
      {w ? (
        <>
          <p>
            How many runs in <b>over {w.over}</b>?
          </p>
          <div className="opts">
            {buckets.map((b) => (
              <button
                disabled={!!pick}
                key={b}
                className={(pick?.bucket || bucket) === b ? "chosen" : ""}
                onClick={() => set(b)}
              >
                {b.replace("-", "–")}
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={!!pick || (!!user && !bucket)}
            onClick={() => submit({ ...w, bucket })}
          >
            {pick ? (
              <>
                <Check />
                Prediction locked
              </>
            ) : (
              <>
                <LockKeyhole />
                Lock prediction
              </>
            )}
          </button>
        </>
      ) : (
        <p>Predictions reopen at the end of this innings.</p>
      )}
      {prev && (
        <small>
          Last pick · Over {prev.over} · {prev.bucket} runs · +{prev.points} pts
        </small>
      )}
    </section>
  );
}
function Social({ chat, ask, setAsk, user, login }) {
  let [q, set] = useState(""),
    [history, update] = useState([]),
    [busy, wait] = useState(false),
    [error, err] = useState(""),
    end = useRef();
  useEffect(() => {
    let el = end.current;
    el.scrollTop = el.scrollHeight;
  }, [chat, history, ask]);
  async function submit(text) {
    if (busy) return;
    if (!ask && !user) return login();
    if (!text.trim()) return;
    wait(true);
    err("");
    try {
      let r = await api(
        ask ? "ask" : "chat",
        ask ? { question: text } : { text },
      );
      if (ask) update((h) => [...h, { text, answer: r.answer }]);
      set("");
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  let Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  function speak() {
    let mic = new Speech();
    mic.lang = "en-IN";
    mic.onresult = (e) => set(e.results[0][0].transcript);
    mic.onerror = () =>
      err("Microphone unavailable. Type your question below.");
    mic.start();
  }
  return (
    <section className="panel social" id="social">
      <div className="tabs">
        {["Fan chat", "Ask the match"].map((x, i) => (
          <button
            key={i}
            className={+ask === i ? "active" : ""}
            onClick={() => {
              setAsk(!!i);
              set("");
              err("");
            }}
          >
            {i ? <Sparkles /> : <MessageCircle />}
            {x}
          </button>
        ))}
      </div>
      <div className="scroll" ref={end}>
        {ask ? (
          <>
            {!history.length && (
              <>
                <p>Ask about the teams, players or score</p>
                {[
                  "Who is the top scorer?",
                  "Which teams are playing?",
                  "How many wickets has Bumrah taken?",
                ].map((x) => (
                  <button key={x} onClick={() => submit(x)}>
                    {x}
                  </button>
                ))}
              </>
            )}
            {history.map((h, i) => (
              <div key={i}>
                <b>{h.text}</b>
                <p>{h.answer}</p>
              </div>
            ))}
          </>
        ) : chat.length ? (
          chat.map((m) => (
            <div key={m.id} className="msg">
              <strong>{m.name}</strong> {m.text}
            </div>
          ))
        ) : (
          <p>No messages yet. Start the conversation.</p>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(q);
        }}
      >
        <input
          aria-label={ask ? "Question" : "Message"}
          maxLength={280}
          placeholder={
            busy ? "Sending…" : ask ? "Ask a question…" : "Say something…"
          }
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        {ask && Speech && (
          <button type="button" aria-label="Voice input" onClick={speak}>
            <Mic />
          </button>
        )}
        <button disabled={busy} className="send" aria-label="Send">
          <SendHorizontal />
        </button>
      </form>
    </section>
  );
}
function Login({ close, success }) {
  let [signup, mode] = useState(false),
    [error, err] = useState(""),
    ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  async function submit(e) {
    e.preventDefault();
    try {
      let r = await api(
        "/api/auth/" + (signup ? "signup" : "login"),
        Object.fromEntries(new FormData(e.target)),
      );
      localStorage.token = r.token;
      success();
    } catch (e) {
      err(e.message);
    }
  }
  return (
    <dialog ref={ref} onCancel={close}>
      <button aria-label="Close" onClick={close}>
        <X />
      </button>
      <h2>{signup ? "Join Krikbuzz" : "Sign in"}</h2>
      <form onSubmit={submit}>
        {signup && (
          <label>
            Name
            <input name="name" required maxLength="40" />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" required />
        </label>
        <label>
          Password
          <input type="password" name="password" required minLength="8" />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary">
          {signup ? "Create account" : "Sign in"}
        </button>
      </form>
      <button
        onClick={() => {
          mode(!signup);
          err("");
        }}
      >
        {signup ? "Already a fan? Sign in" : "New here? Create an account"}
      </button>
    </dialog>
  );
}
function App() {
  let [failed, setFailed] = useState(false);
  let [data, set] = useState(() => JSON.parse(localStorage.last || "null")),
    [online, live] = useState(false),
    [tab, change] = useState(0),
    [login, show] = useState(false),
    [ask, setAsk] = useState(false),
    [notice, note] = useState(""),
    [alerts, ring] = useState(false),
    [version, reload] = useState(0);
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js")
        .then(async () =>
          ring(
            !!(await (
              await navigator.serviceWorker.ready
            ).pushManager?.getSubscription()),
          ),
        )
        .catch(() => {});
  }, []);
  useEffect(() => {
    if (!notice) return;
    let id = setTimeout(() => note(""), 4200);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (data) {
      let { match, balls, summary } = data;
      localStorage.last = JSON.stringify({
        match,
        balls,
        summary,
        picks: [],
        chat: [],
        leaderboard: [],
      });
    }
  }, [data]);
  useEffect(() => {
    let stop = false,
      ws,
      timer,
      seq = data?.match.seq || 0;
    function retry() {
      if (!stop) {
        setFailed(true);
        live(false);
        timer = setTimeout(connect, 1200);
      }
    }
    async function connect() {
      try {
        let d = await api("snapshot");
        if (stop) return;
        if (!seq || seq >= d.match.seq) {
          seq = d.match.seq;
          set(d);
        } else
          set((old) => ({
            ...d,
            match: old.match,
            balls: old.balls.map(
              (b) => d.balls.find((fresh) => fresh.seq === b.seq) ?? b,
            ),
          }));
        ws = new WebSocket(
          (location.protocol === "https:" ? "wss://" : "ws://") +
            location.host +
            "/ws?matchId=demo&since=" +
            seq,
        );
        ws.onopen = () => {
          setFailed(false);
          live(true);
        };
        ws.onclose = retry;
        ws.onmessage = (e) => {
          let m = JSON.parse(e.data);
          if (m.type === "ball") {
            if (m.seq !== seq + 1) return ws.close();
            seq = m.seq;
          }
          set((prev) => {
            if (m.type === "ball")
              return {
                ...prev,
                match: m.state,
                balls: [...prev.balls, m].slice(-60),
                picks: prev.picks.map((p) =>
                  (m.complete || m.ended) &&
                  m.game === p.game &&
                  m.innings === p.innings &&
                  m.over === p.over
                    ? { ...p, points: points(m.overRuns, p.bucket) }
                    : p,
                ),
              };
            if (m.type === "chat")
              return { ...prev, chat: [...prev.chat, m].slice(-60) };
            if (m.type === "commentary")
              return {
                ...prev,
                balls: prev.balls.map((b) =>
                  b.seq === m.seq
                    ? {
                        ...b,
                        ai: true,
                        source: m.source,
                        commentary: m.commentary,
                      }
                    : b,
                ),
              };
            return {
              ...prev,
              [m.type]: m.type === "summary" ? m : m.leaderboard,
            };
          });
        };
      } catch {
        retry();
      }
    }
    connect();
    return () => {
      stop = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [version]);
  async function toggle() {
    try {
      if (!window.PushManager || !navigator.serviceWorker) throw Error();
      let reg = await navigator.serviceWorker.ready,
        sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api("push?remove=1", sub);
        await sub.unsubscribe();
        ring(false);
        note("Wicket alerts off");
      } else {
        let s = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: data.key,
        });
        await api("push", s);
        ring(true);
        note("Wicket alerts enabled");
      }
    } catch {
      note(
        "Wicket alerts need notification permission and a supported HTTPS browser.",
      );
    }
  }
  async function predict(p) {
    if (!data.user) return show(true);
    try {
      let pick = await api("predictions", p);
      set((d) => ({ ...d, picks: [pick, ...d.picks].slice(0, 5) }));
    } catch (e) {
      note(e.message);
    }
  }
  function jump(i) {
    change(i);
    document.querySelector("#centre")?.scrollIntoView({ behavior: "smooth" });
  }
  const s = data?.match,
    w = s && windowFor(s);
  return (
    <>
      <header>
        <nav>
          <a href="/" className="brand">
            <img src="/ball.svg" width="36" />
            Krikbuzz <span>Live</span>
          </a>
          <div className="navlinks">
            <button
              className={tab !== 2 ? "here" : ""}
              onClick={() => {
                change(0);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <Radio />
              Match centre
            </button>
            <button className={tab === 2 ? "here" : ""} onClick={() => jump(2)}>
              <Trophy />
              Leaderboard
            </button>
          </div>
          <button
            className="bell"
            aria-label="Toggle wicket notifications"
            title="Wicket notifications"
            onClick={toggle}
          >
            {alerts ? <BellRing /> : <Bell />}
          </button>
          {data?.user ? (
            <button
              className="account"
              title="Sign out"
              onClick={async () => {
                try {
                  await api("/api/auth/logout", {});
                } finally {
                  delete localStorage.token;
                  reload((x) => x + 1);
                }
              }}
            >
              {data.user.name.slice(0, 12)}
              <LogOut />
            </button>
          ) : (
            <button className="account" onClick={() => show(true)}>
              Sign in
            </button>
          )}
        </nav>
      </header>
      {!s ? (
        <main role="status">
          {failed
            ? "Unable to reach the match. Retrying…"
            : "Connecting to the match…"}
        </main>
      ) : (
        <main>
          <div className="title">
            <h1>Match centre</h1>
            <span>
              <Activity />{" "}
              {online ? "Live updates" : "Reconnecting · saved score"}
            </span>
          </div>
          <Score s={s} online={online} />
          <div className="grid">
            <section className="panel" id="centre">
              <div className="tabs">
                {[<MessagesSquare />, <ChartNoAxesColumn />, <Trophy />].map(
                  (icon, i) => (
                    <button
                      key={i}
                      className={tab === i ? "active" : ""}
                      onClick={() => change(i)}
                    >
                      {icon}
                      {["Commentary", "Scorecard", "Leaderboard"][i]}
                    </button>
                  ),
                )}
              </div>
              {tab === 0 ? (
                <Feed balls={data.balls} />
              ) : tab === 1 ? (
                <Card s={s} summary={data.summary} />
              ) : (
                <Board rows={data.leaderboard} user={data.user} />
              )}
            </section>
            <aside>
              <Predict
                w={w}
                key={JSON.stringify(w)}
                picks={data.picks}
                submit={predict}
                user={data.user}
              />
              <Social
                chat={data.chat}
                ask={ask}
                setAsk={setAsk}
                user={data.user}
                login={() => show(true)}
              />
            </aside>
          </div>
          <div className="mobile">
            <button onClick={() => jump(0)}>
              <Radio />
              Feed
            </button>
            <button
              onClick={() =>
                document.querySelector(".predict").scrollIntoView()
              }
            >
              <Target />
              Predict
            </button>
            <button
              onClick={() => {
                setAsk(false);
                document.querySelector("#social").scrollIntoView();
              }}
            >
              <MessageCircle />
              Chat
            </button>
            <button
              onClick={() => {
                setAsk(true);
                document.querySelector("#social").scrollIntoView();
              }}
            >
              <Sparkles />
              Ask
            </button>
          </div>
        </main>
      )}
      {login && (
        <Login
          close={() => show(false)}
          success={() => {
            show(false);
            reload((x) => x + 1);
          }}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
