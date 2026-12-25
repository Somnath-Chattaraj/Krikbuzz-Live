import test from "node:test";
import assert from "node:assert/strict";
import { fresh, deliver } from "../game.js";
import { ask } from "../ai.js";

const first = deliver(fresh(), 1, "W").state;
const second = deliver(fresh(1, 2, 150), 2, 4).state;
const wicket = deliver(second, 3, "W").state;

test("both screenshot questions resolve before and during the chase", async () => {
  assert.match(
    await ask("what are the teams ?", first, []),
    /India vs Australia.*India are batting/,
  );
  assert.match(
    await ask("which teams are playing in this match?", second, []),
    /Australia are batting/,
  );
  assert.match(await ask("Who is playing?", first, []), /India vs Australia/);
  assert.match(
    await ask("total wickets by jasprit", first, []),
    /Jasprit Bumrah has not bowled yet.*0 wickets/,
  );
  assert.match(
    await ask("total wickets by jasprit", second, []),
    /Jasprit Bumrah has taken 0 wickets for 4 runs/,
  );
  for (const q of [
    "total wickets by jasprit",
    "Jasprit Bumrah wickets",
    "How many wickets has Bumrah taken?",
    "wickets taken by Jasprit Bumrah",
    "Bumrah’s bowling figures",
    "what are jasprit’s total wickets so far?",
  ]) {
    assert.match(
      await ask(q, wicket, []),
      /Jasprit Bumrah has taken 1 wicket for 4 runs in 0.2 overs/,
      q,
    );
  }
});
test("a chase retains first innings figures without leaking the previous game", async () => {
  assert.match(
    await ask("wickets by Starc", wicket, [], first),
    /Mitchell Starc has taken 1 wicket/,
  );
  assert.match(
    await ask("What is India’s score?", wicket, [], first),
    /India 0\/1/,
  );
  assert.match(
    await ask("Travis runs", wicket, [], first),
    /Travis Head has scored 4 runs/,
  );
  assert.match(
    await ask("total wickets by jasprit", fresh(2), [], wicket),
    /not bowled/,
  );
  assert.match(
    await ask("wickets by Starc", fresh(2, 2, 10), [], first),
    /only answer/,
  );
});
test("ambiguous, unknown and unsupported player questions never fabricate figures", async () => {
  for (const q of ["Josh wickets", "Yadav runs", "Mitchell wickets"])
    assert.match(await ask(q, wicket, [], first), /Which player/);
  for (const q of [
    "total wickets by John",
    "Bumrah career wickets",
    "Bumrah wickets in London",
    "what are the teams tomorrow?",
    "Who won the World Cup?",
  ])
    assert.match(await ask(q, wicket, [], first), /only answer/);
});
