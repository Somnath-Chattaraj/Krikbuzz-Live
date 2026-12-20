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
