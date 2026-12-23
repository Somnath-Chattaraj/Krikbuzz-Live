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
            T20 International <em>•</em> Match {s.game}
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
function Feed({ balls, ai }) {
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
          {ai ? "AI commentary" : "Ball by ball"}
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
          <article>
            <time>{d.label}</time>
            <Ball v={d.outcome} />
            <div>
              <b>
                {d.bowler} to {d.batter}
              </b>
              <p>{d.commentary}</p>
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
