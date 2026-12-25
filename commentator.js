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
    ["Dot ball. ", ""],
    ["B keeps A quiet.", "No run off B.", "A can't score."],
  ],
  1: [
    ["A takes", "A adds", "A collects"],
    [" one.", " a single."],
  ],
  2: [
    ["A runs", "A takes", "A adds"],
    [" two.", " two more."],
  ],
  3: [
    ["A adds", "A takes", "A collects"],
    [" three.", " three runs."],
  ],
  4: [
    ["Four! ", ""],
    ["A finds the rope.", "A hits a boundary."],
  ],
  6: [
    ["Six! ", ""],
    ["A clears the rope.", "A hits a maximum."],
  ],
  W: [
    ["Gone! ", "Out! ", ""],
    ["B dismisses A.", "A falls to B."],
  ],
  Wd: [
    ["Wide", "One wide"],
    [" from B.", " by B."],
  ],
  Nb: [
    ["No ball", "One no-ball"],
    [" from B.", " by B."],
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
  // Keep the instruction prefix constant for KV reuse on low-CPU hosts.
  const input = "Cricket call. A bats, B bowls. Result: " + d.outcome + "\n";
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
