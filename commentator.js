// A dedicated process isolates native model loading and decoding from fan-out.
import { getLlama, LlamaCompletion } from "node-llama-cpp";
const llama = await getLlama({
  gpu: process.platform === "darwin" ? "auto" : false,
  build: "never",
  maxThreads: 1,
});
const model = await llama.loadModel({
  modelPath: process.env.COMMENTARY_MODEL,
  gpuLayers: 0,
});
const context = await model.createContext({
  contextSize: 512,
  batchSize: 64,
  threads: 1,
});
const writer = new LlamaCompletion({ contextSequence: context.getSequence() });
const grammars = new Map();
// A and B are slots for verified names. The model composes only clauses
// that can be supported by the outcome, never a shot location or a speed.
const phrases = {
  0: [
    ["Dot ball. ", "No run. ", ""],
    ["B keeps A quiet.", "A gets nothing off B.", "B holds A to a dot."],
  ],
  1: [
    ["A takes", "A picks up", "A collects"],
    [" a single off B.", " one run off B."],
  ],
  2: [
    ["A collects", "A picks up", "A runs"],
    [" two off B.", " a pair of runs off B."],
  ],
  3: [
    ["A collects", "A runs", "A picks up"],
    [" three off B.", " three runs off B."],
  ],
  4: [
    ["Four! ", "To the rope! ", ""],
    ["A finds the boundary off B.", "A hits B for four."],
  ],
  6: [
    ["Six! ", "Maximum! ", ""],
    ["A clears the ropes off B.", "A hits B for six."],
  ],
  W: [
    ["Wicket! ", "Gone! ", "Out! "],
    ["B dismisses A.", "A falls to B.", "B gets the wicket of A."],
  ],
  Wd: [
    ["Wide from B. ", "B bowls a wide. "],
    ["One extra.", "That adds one extra."],
  ],
  Nb: [
    ["No ball from B. ", "B bowls a no-ball. "],
    ["One extra.", "One added to the total."],
  ],
};
function alternatives(xs) {
  return "(" + xs.map((x) => JSON.stringify(x)).join(" | ") + ")";
}
async function compose(d) {
  const [first, last] = phrases[d.outcome];
  if (!grammars.has(d.outcome)) {
    const grammar =
      "root ::= " + alternatives(first) + " " + alternatives(last);
    grammars.set(d.outcome, await llama.createGrammar({ grammar }));
  }
  const input =
    "Write one short cricket commentary line. A bats against B.\nOver " +
    d.label +
    ", result " +
    d.outcome +
    ", score " +
    d.score +
    "/" +
    d.wickets +
    ".\nCommentary: ";
  const call = await writer.generateCompletion(input, {
    grammar: grammars.get(d.outcome),
    maxTokens: 48,
    temperature: 0.95,
    seed: d.seq,
  });
  if (!first.some((x) => last.some((y) => x + y === call)))
    throw Error("Incomplete phrase " + JSON.stringify(call));
  const tail = d.ended
    ? " Innings ends at " + d.score + "/" + d.wickets + "."
    : d.complete
      ? " " + d.overRuns + " from the over."
      : d.wicket
        ? " The score is " + d.score + "/" + d.wickets + "."
        : "";
  return (
    call.replace(/\b[AB]\b/g, (slot) => (slot === "A" ? d.batter : d.bowler)) +
    tail
  );
}
process.on("message", async (ball) => {
  try {
    process.send({ seq: ball.seq, line: await compose(ball) });
  } catch (e) {
    console.warn("Commentary fallback:", e.message);
    process.send({ seq: ball.seq });
  }
});
process.send({ ready: true });
