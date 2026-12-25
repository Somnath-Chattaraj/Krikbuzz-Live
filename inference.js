import { fork } from "node:child_process";
import { existsSync } from "node:fs";
export const embedded =
  !!process.env.COMMENTARY_MODEL && existsSync(process.env.COMMENTARY_MODEL);
let worker,
  ready = false,
  busy = false,
  stopped = false;
const queue = [];
function drain() {
  if (!ready || busy || !queue.length) return;
  busy = true;
  const job = queue[0];
  worker.send(job.ball);
  job.timer = setTimeout(() => worker.kill(), 20000);
}
function launch() {
  worker = fork(new URL("./commentator.js", import.meta.url), [], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      COMMENTARY_MODEL: process.env.COMMENTARY_MODEL,
      OMP_NUM_THREADS: "1",
    },
  });
  worker.on("error", () => worker.kill());
  worker.on("message", (message) => {
    if (message.ready) ready = true;
    else if (message.seq === queue[0]?.ball.seq) {
      const job = queue.shift();
      clearTimeout(job.timer);
      job.resolve(message.line);
      busy = false;
    }
    drain();
  });
  worker.once("exit", () => {
    ready = false;
    busy = false;
    for (const job of queue.splice(0)) {
      clearTimeout(job.timer);
      job.resolve(undefined);
    }
    if (!stopped) setTimeout(launch, 30000).unref();
  });
}
export function writeLine(d) {
  if (!embedded || queue.length >= 24) return Promise.resolve();
  if (!worker) launch();
  const {
    seq,
    label,
    outcome,
    batter,
    bowler,
    score,
    wickets,
    complete,
    ended,
    overRuns,
    wicket,
  } = d;
  return new Promise((resolve) => {
    queue.push({
      ball: {
        seq,
        label,
        outcome,
        batter,
        bowler,
        score,
        wickets,
        complete,
        ended,
        overRuns,
        wicket,
      },
      resolve,
    });
    drain();
  });
}
process.once("exit", () => {
  stopped = true;
  worker?.kill();
});
