export const teams = ["India", "Australia"];
export const squads = [
  [
    "Rohit Sharma",
    "Shubman Gill",
    "Virat Kohli",
    "Suryakumar Yadav",
    "Hardik Pandya",
    "Rishabh Pant",
    "Ravindra Jadeja",
    "Axar Patel",
    "Jasprit Bumrah",
    "Kuldeep Yadav",
    "Arshdeep Singh",
  ],
  [
    "Travis Head",
    "Mitchell Marsh",
    "Steve Smith",
    "Glenn Maxwell",
    "Josh Inglis",
    "Tim David",
    "Marcus Stoinis",
    "Pat Cummins",
    "Mitchell Starc",
    "Adam Zampa",
    "Josh Hazlewood",
  ],
];
export const buckets = ["0-5", "6-10", "11+"];
export function points(r, b) {
  return [10, 3, 0][
    Math.abs(buckets.indexOf(b) - (r < 6 ? 0 : r < 11 ? 1 : 2))
  ];
}
export function fresh(game = 1, innings = 1, target = 0) {
  return {
    game,
    innings,
    target,
    score: 0,
    wickets: 0,
    legal: 0,
    overRuns: 0,
    started: false,
    strike: 0,
    other: 1,
    bat: squads[innings - 1].map((name) => ({
      name,
      r: 0,
      b: 0,
      out: false,
      fours: 0,
      sixes: 0,
    })),
    bowl: {},
    recent: [],
    rate: "0.00",
    overs: "0.0",
  };
}
export function next(s) {
  return s.done
    ? s.innings === 1
      ? fresh(s.game, 2, s.score + 1)
      : fresh(s.game + 1)
    : s;
}
export function windowFor(state) {
  let s = next(state),
    over = Math.floor(s.legal / 6) + 1 + (s.started ? 1 : 0);
  return over > 20 ? null : { game: s.game, innings: s.innings, over };
}
export function roll() {
  let n = Math.random();
  return n < 0.032
    ? "Wd"
    : n < 0.044
      ? "Nb"
      : n < 0.089
        ? "W"
        : n < 0.38
          ? 0
          : n < 0.716
            ? 1
            : n < 0.824
              ? 2
              : n < 0.833
                ? 3
                : n < 0.95
                  ? 4
                  : 6;
}
export function deliver(state, seq, outcome = roll()) {
  let s = next(structuredClone(state));
  if (s.freeHit && outcome === "W") outcome = 0;
  if (outcome === "Nb") s.freeHit = true;
  else if (outcome !== "Wd") s.freeHit = false;
  let { game, innings } = s,
    over = Math.floor(s.legal / 6) + 1,
    ball = (s.legal % 6) + 1,
    bowler = squads[2 - innings][[8, 10, 7, 9, 6][(over - 1) % 5]],
    a = s.bat[s.strike],
    b = (s.bowl[bowler] ??= { r: 0, b: 0, w: 0 }),
    legal = !["Wd", "Nb"].includes(outcome),
    wicket = outcome === "W",
    runs = legal ? Number(outcome) || 0 : 1;
  s.score += runs;
  s.overRuns += runs;
  b.r += runs;
  if (!s.started) s.recent = [];
  s.recent.push(outcome);
  if (legal) {
    s.legal++;
    b.b++;
    a.b++;
    a.r += runs;
    if (runs === 4) a.fours++;
    if (runs === 6) a.sixes++;
    if (wicket) {
      a.out = true;
      b.w++;
      s.wickets++;
      if (s.wickets < 10) s.strike = s.wickets + 1;
    }
    if (runs % 2) [s.strike, s.other] = [s.other, s.strike];
  }
  let complete = legal && ball === 6;
  if (complete) [s.strike, s.other] = [s.other, s.strike];
  s.started = !complete;
  s.done =
    s.legal === 120 || s.wickets === 10 || (!!s.target && s.score >= s.target);
  s.rate = s.legal ? ((6 * s.score) / s.legal).toFixed(2) : "0.00";
  s.overs = Math.floor(s.legal / 6) + "." + (s.legal % 6);
  s.bowler = bowler;
  let data = {
    type: "ball",
    seq,
    game,
    innings,
    over,
    ball,
    label: over - 1 + "." + ball,
    batter: a.name,
    bowler,
    outcome,
    runs,
    wicket,
    legal,
    score: s.score,
    wickets: s.wickets,
    overs: s.overs,
    runRate: s.rate,
    overRuns: s.overRuns,
    complete,
    ended: s.done,
    at: Date.now(),
  };
  if (complete) s.overRuns = 0;
  return { data, state: s };
}
