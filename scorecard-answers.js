import { squads, teams } from "./game.js";

const players = squads.flatMap((group, team) =>
  group.map((name) => ({
    name,
    team,
    full: name.toLowerCase(),
    parts: name.toLowerCase().split(" "),
  })),
);
const plural = (n, unit) => n + " " + unit + (n === 1 ? "" : "s");
const overs = (b) => Math.floor(b / 6) + "." + (b % 6);

function normalize(input) {
  return input
    .replace(/['’]s\b/g, "")
    .replace(/\bwhos\b/g, "who is")
    .replace(/\bwhats\b/g, "what is")
    .replace(/[?!. ,]+/g, " ")
    .trim()
    .replace(
      /^(?:please )?(?:(?:can you )?(?:tell me|show me|give me) )?(?:the )?/,
      "",
    )
    .replace(/\bthe /g, "")
    .replace(/\b(?:in|for) (?:this |current )?(?:match|game)\b/g, "")
    .replace(/\b(?:today|so far|right now|currently|please)\b/g, "")
    .replace(/ +/g, " ")
    .trim();
}

// Resolve full names before aliases. Both sides have players with shared names.
function resolve(input) {
  const phrase = " " + input + " ";
  const exact = players.filter((p) => phrase.includes(" " + p.full + " "));
  if (exact.length === 1) return { player: exact[0], alias: exact[0].full };
  const matches = players.filter((p) =>
    p.parts.some((part) => phrase.includes(" " + part + " ")),
  );
  if (matches.length > 1) return { ambiguous: matches.map((p) => p.name) };
  if (matches.length === 1)
    return {
      player: matches[0],
      alias: matches[0].parts.find((part) => phrase.includes(" " + part + " ")),
    };
  return {};
}

export function scorecardAnswer(input, s, first) {
  const q = normalize(input);
  const batting = teams[s.innings - 1],
    bowling = teams[2 - s.innings];
  const cards =
    s.innings === 1
      ? [s]
      : [first?.game === s.game && first.innings === 1 ? first : null, s];
  if (
    /^(?:(?:what|who|which)(?: are| is)? )?(?:two )?(?:playing )?teams?(?: are)?(?: playing| competing| involved| names)?$|^who (?:is |are |all are )?playing(?: against (?:whom|who))?$|^team names$/.test(
      q,
    )
  )
    return (
      teams.join(" vs ") +
      ". " +
      (s.done
        ? batting + " finished batting."
        : batting + " are batting and " + bowling + " are bowling.")
    );
  if (/^who (?:is |are )?bowling(?: now)?$/.test(q) && s.bowler)
    return s.bowler + " bowled the last ball for " + bowling + ".";
  if (/^who (?:is |are )?batting(?: now)?$/.test(q) && !s.done)
    return (
      s.bat[s.strike].name +
      " and " +
      s.bat[s.other].name +
      " are batting for " +
      batting +
      "."
    );
  if (/^(?:who|which team) (?:is |are )?(?:batting|bowling)(?: now)?$/.test(q))
    return /batting/.test(q)
      ? batting + (s.done ? " batted last." : " are batting.")
      : bowling + (s.done ? " bowled last." : " are bowling.");
  if (
    /^(?:who (?:has |took |has taken |got )?|who has got )?(?:most wickets|highest wicket taker|top wicket taker)$/.test(
      q,
    )
  ) {
    const figures = cards.flatMap((c) => Object.entries(c?.bowl ?? {}));
    const top = Math.max(0, ...figures.map(([, p]) => p.w));
    if (!top && cards.includes(null)) return;
    if (!top) return "No wickets have fallen in this match.";
    const names = figures.filter(([, p]) => p.w === top).map(([name]) => name);
    return (
      names.join(" and ") +
      (names.length === 1 ? " leads with " : " are tied on ") +
      plural(top, "wicket") +
      (names.length > 1 ? " each." : ".")
    );
  }
  for (const [i, name] of teams.entries()) {
    const alias = [name.toLowerCase(), name.slice(0, 3).toLowerCase()].find(
      (a) => q.split(" ").includes(a),
    );
    if (!alias) continue;
    const teamQuery = q.replace(new RegExp("\\b" + alias + "\\b"), "team");
    if (
      /^(?:team (?:players|squad|playing xi|lineup|team)|(?:players|squad|playing xi|lineup) (?:of|for|in) team|who (?:is|are) playing for team)$/.test(
        teamQuery,
      )
    )
      return name + " lineup: " + squads[i].join(", ") + ".";
    if (
      /^(?:(?:what is )?team (?:score|runs|total|wickets lost)|(?:score|runs) (?:of|for|by) team|how many runs (?:did|has|have) team (?:score|scored))$/.test(
        teamQuery,
      )
    ) {
      const c = cards[i];
      return c
        ? name +
            " " +
            c.score +
            "/" +
            c.wickets +
            " after " +
            c.overs +
            " overs."
        : i === 1
          ? name + " have not batted yet."
          : undefined;
    }
  }
  const { player, alias, ambiguous } = resolve(q);
  if (ambiguous)
    return "Which player do you mean — " + ambiguous.join(" or ") + "?";
  if (!player) return;
  const query = q
    .replace(new RegExp("\\b" + alias + "\\b"), "player")
    .replace(/^(?:what (?:is|are)|how many) /, "")
    .replace(/\b(?:total|number of) /g, "");
  const { name, team } = player;
  if (
    /^(?:which team (?:does |is )?player (?:play for|in|from)|player team|team of player)$/.test(
      query,
    )
  )
    return name + " plays for " + teams[team] + ".";
  const bowlingQuestions = [
    /^wickets? (?:taken |got |bowled )?(?:by|of|for) player$/,
    /^wickets? (?:(?:has|did|does) )?player(?: (?:take|taken|got|get|have|has taken))?$/,
    /^player (?:has |took |got |has taken )?wickets?(?: taken)?$/,
    /^(?:bowling (?:figures|stats)|overs bowled|runs conceded) (?:of|by|for) player$/,
    /^player (?:bowling(?: figures| stats)?|overs(?: bowled)?|runs conceded)$/,
    /^overs (?:has|did) player (?:bowl|bowled)$/,
    /^runs (?:has|did) player (?:concede|conceded)$/,
  ];
  if (bowlingQuestions.some((pattern) => pattern.test(query))) {
    const c = cards[1 - team];
    if (!c && team === 1) return;
    const b = c?.bowl[name];
    if (!b)
      return (
        name +
        (c?.done
          ? " did not bowl in this match (0 wickets)."
          : " has not bowled yet in this match (0 wickets).")
      );
    return (
      name +
      " has taken " +
      plural(b.w, "wicket") +
      " for " +
      plural(b.r, "run") +
      " in " +
      overs(b.b) +
      " overs."
    );
  }
  if (
    /^(?:player (?:runs|score|batting|batting stats|fours|sixes|strike rate)|(?:score|runs|fours|sixes) (?:scored |hit )?(?:by|of|for) player|(?:runs|fours|sixes) (?:did|has) player (?:score|scored|hit|made|make)|how much did player score|how is player doing)$/.test(
      query,
    )
  ) {
    const p = cards[team]?.bat.find((p) => p.name === name);
    if (!p)
      return team === 1
        ? name + " has not batted yet in this match."
        : undefined;
    if (!p.b) return name + " has not faced a legal delivery in this match.";
    if (/fours|sixes/.test(query))
      return (
        name +
        " has hit " +
        plural(p.fours, "four") +
        " and " +
        p.sixes +
        (p.sixes === 1 ? " six." : " sixes.")
      );
    if (/strike rate/.test(query))
      return (
        name + " has a strike rate of " + ((100 * p.r) / p.b).toFixed(2) + "."
      );
    return (
      name +
      " has scored " +
      plural(p.r, "run") +
      " off " +
      plural(p.b, "ball") +
      "."
    );
  }
}
