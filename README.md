# Krikbuzz Live

[Open the live demo](https://krikbuzz-live-v7y4.onrender.com/) · [Health check](https://krikbuzz-live-v7y4.onrender.com/api/health) · [Architecture](ARCHITECTURE.md) · [Environment template](.env.example)

Krikbuzz Live is a mobile match centre for a **simulated India vs Australia T20**. The server starts with 52 recorded deliveries and bowls every 2.4 seconds by default. It repeats the match under ID `demo`. Scores and player statistics come from the simulator.

**Try it in two tabs.** Watch a ball arrive in both, take one tab offline for a few deliveries, then reconnect. Ask “What are the teams?” or “Total wickets by Jasprit”. Sign up to chat and predict the next over. Commentary is text only. The optional microphone enters questions.

> The live Render demo uses a free instance with ephemeral SQLite. It can sleep when idle, and restarts or deployments can reset accounts, scores and history. Use a local data directory or a persistent volume to test durable storage.

## Local setup

Use Node.js 24 or later and npm. The default path uses built-in SQLite. Redis, Docker and model credentials are optional.

```sh
git clone https://github.com/Somnath-Chattaraj/Krikbuzz-Live.git
cd Krikbuzz-Live
cp .env.example .env
npm ci
npm run build
npm test
node --env-file=.env server.js
```

Open [localhost:3000](http://localhost:3000). In another terminal, `curl http://localhost:3000/api/health` should return `{"status":"ok"}`. Run `npm run build` again after frontend edits. The server serves the compiled `dist/` folder.

### Environment

Only copy the template on first setup. Node loads the file with the explicit flag above. `npm start` uses exported environment variables or defaults. Compose reads `.env` for variable substitution and passes only the settings declared in [compose.yaml](compose.yaml).

| Variable | Default or purpose |
| --- | --- |
| `PORT`, `DATA_DIR` | HTTP and WebSocket port 3000, database at `./data/live.sqlite` |
| `INTERVAL_MS` | 2400 ms. The simulator clamps nonzero numeric settings to 100–2700 ms |
| `AI_URL`, `AI_MODEL`, `AI_KEY` | Optional Chat Completions base URL, model and server-only credential |
| `COMMENTARY_MODEL` | Optional local GGUF file. The Docker image includes `/model/cricket.gguf` |
| `REDIS_URL`, `REPLICA` | Optional Redis connection. Set `REPLICA=1` only on the second process sharing the database |
| `PUSH_CONTACT` | Web Push operator contact, such as a monitored `mailto:` address |

### Test logins

The hosted demo has **no shared admin login**. Use **Sign in → Create an account** for a public fan account. Signup always creates a fan. To test both roles locally, keep the server running and open another terminal in the same checkout. Use a fresh local database with the default settings on a trusted development machine.

```sh
node --env-file=.env --input-type=module <<'NODE'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const base = 'http://127.0.0.1:' + (process.env.PORT || 3000)
for (const role of ['fan', 'admin']) {
  const email = role + '@krikbuzz.test'
  const password = randomBytes(18).toString('base64url')
  const response = await fetch(base + '/api/auth/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name: 'Test ' + role })
  })
  if (!response.ok) throw new Error(email + ': ' + (await response.json()).error)
  if (role === 'admin') execFileSync(process.execPath, ['admin.js', email])
  console.log(email, password)
}
NODE
```

| Login | Password | Expected result |
| --- | --- | --- |
| `fan@krikbuzz.test` | First generated password | Chat and predict. `POST /api/matches/demo/simulate` returns 403 |
| `admin@krikbuzz.test` | Second generated password | Same fan features plus permission to advance one ball through the API |

Save the terminal output privately. Run once per fresh database. Duplicate registration returns 409 and leaves the existing account untouched. The helper [admin.js](admin.js) must run against the same database as the server. In Compose, after creating your own account, use `docker compose exec --user node app node admin.js your-email@example.com` with your actual email.

## Feature status

| Requirement | Status | What to verify |
| --- | --- | --- |
| M1 · Auth and roles | Tested | Signup, login, logout and server-side role checks. Sessions expire in seven days |
| M2 · Scoreboard | Tested | Legal balls, extras, free hits, strike rotation, run rate, scorecard and innings changes |
| M3 · Live delivery | Tested | 50 clients, ordered catch-up and a sub-second latency assertion. See [verification](#verification) |
| M4 · Predictions | Tested | One pick per fan per over. First delivery locks the over. Exact, adjacent and other picks earn 10, 3 and 0 points |
| M5 · Chat | Tested with limits | Per-match broadcast, 422 for detected abuse and 429 after five accepted messages in ten seconds. The fallback filter can miss subtle abuse |
| M6 · Commentary and questions | Tested with fallbacks | Non-blocking text, stored answers, player aliases and ambiguity handling. Unsupported questions get a refusal |
| M7 · Mobile and accessibility | Browser checked | Responsive layouts, loading and error states, keyboard controls, labelled inputs and a live score region. No formal accessibility audit |
| G1 · Redis fan-out | Tested locally | Two same-host processes share SQLite. The public deployment uses one instance |
| G2 · Innings summary | Implemented | Three recorded highlights, with optional model selection of the boundary highlight |
| Bonus · Offline scorecard | Browser checked | Reload after one online visit to see the saved score. Chat and submissions need connectivity |
| Bonus · Voice questions | Browser dependent | Speech recognition fills the question field. The user submits the text |
| Bonus · Wicket notifications | Implemented, device verification pending | Enable the bell in a supported browser on HTTPS or localhost and grant permission |

## AI usage log

### How the application uses AI

| Task | Input and model | Guardrail or fallback |
| --- | --- | --- |
| Live text commentary | The Docker CPU worker runs [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) on each new delivery using the [Q4_K_M model](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF) | The grammar limits phrases to the outcome. Code inserts names and figures. Instant factual text remains if inference fails |
| Commentary without the worker | Ollama or OpenRouter selects a sentence from verified options | OpenRouter caches a phrase index by outcome. Player names are filled from each ball |
| Ask the match | [Scorecard lookup](scorecard-answers.js) handles named players and teams directly. A configured provider can rank known facts for other supported questions | The server checks the intent and returns computed facts. It asks for clarification on ambiguous names and refuses unsupported claims |
| Chat moderation | Local rules inspect normalized text first. The provider can classify remaining messages | Detected abuse returns 422. A provider failure leaves only the local filter |
| Innings summary | The provider can choose between two recorded boundary totals | The final score and leading batter are deterministic. A failed request still yields three facts |

**Provider setup.** For OpenRouter, uncomment its block in `.env` and set a [server-side key](https://openrouter.ai/settings/keys). The adapter pins `openrouter/free` for that endpoint. For Ollama, run `ollama pull qwen2.5:0.5b`, start Ollama and use the alternative block. With neither configured, local rules and recorded facts still work. For native per-ball inference, set `COMMENTARY_MODEL` to the downloaded GGUF path. Docker downloads the pinned model during the build and verifies its checksum. See [model license](MODEL-LICENSE.txt).

**Usage records and privacy.** [ai.js](ai.js) tracks OpenRouter attempt times and task types in SQLite under `router:calls`, including failed attempts. The app caps usage at 20 per minute and 50 per rolling day, with sublimits of 12 commentary and 3 summary requests. These are application limits, not a provider guarantee. The counter resets if the database is lost. It is not a billing ledger or a transcript. Hosted inference can send chat text, questions or match facts to the configured provider. Never commit a real key.

### Development assistance

| Work | How Codex assisted | How the result was checked |
| --- | --- | --- |
| Initial build | Implemented the React UI, simulator, Express API, SQLite persistence and WebSocket hub from the brief | Contract tests, score calculations and 50-client replay checks |
| AI and deployment | Integrated OpenRouter, isolated CPU commentary and configured the Docker service on Render | Browser and WebSocket checks compared live text with stored deliveries. No media playback was detected |
| Q&A correction | Reproduced refusals for team and bowler questions, then added cross-innings lookup and player aliases | Regression tests and a mobile browser check using both reported questions |
| Documentation | Mapped the implementation to this guide, the environment template and architecture diagrams | Checked setup and local fan/admin authorization against a disposable database |

## Docker and Render

For one persistent local container, run the following from the repository root.

```sh
docker build -t krikbuzz .
docker run --rm -p 3000:3000 -v krik-live:/app/data krikbuzz
```

To enable a hosted provider, pass `-e AI_URL -e AI_MODEL -e AI_KEY` before the image name after exporting those variables. Keep the container's internal data directory and model path unchanged.

For two WebSocket processes, Redis and local Ollama, run the following instead.

```sh
docker compose --profile local-ai --profile scale up --build
```

Ports 3000 and 3001 share a data volume. The model pull job exits after downloading Qwen. Omit `scale` for one process. Omit `local-ai` when using a configured hosted endpoint. Use `docker compose --profile local-ai --profile scale down` to stop while retaining volumes.

**Render.** The existing live service was configured directly on the free tier. [render.yaml](render.yaml) describes a separate **paid** deployment with a 1 GB disk at `/app/data`. To reproduce that persistent configuration, connect the repository through a [Render Blueprint](https://render.com/docs/infrastructure-as-code), review the cost, provide `AI_KEY` privately, and check `/api/health`. Keep one instance per disk. Monitor disk growth and back up the database.

## HTTP and WebSocket contract

Use JSON for POST bodies. Sign up or log in to receive `{ "token": "...", "user": {...} }`. Send `Authorization: Bearer <token>` for protected routes. Errors include an `error` string.

| Method and path | Access and behavior |
| --- | --- |
| `GET /api/health` | Public. Returns `{"status":"ok"}` |
| `POST /api/auth/signup` | Public. Send `email`, `password` (8–128 characters) and `name` |
| `POST /api/auth/login` | Public. Send `email` and `password` |
| `POST /api/auth/logout` | Signed in. Revokes the current session |
| `GET /api/matches` | Public. Returns an array with the score, sequence and next prediction window |

Prefix the following routes with `/api/matches/demo`.

| Method and suffix | Access and behavior |
| --- | --- |
| `GET /snapshot` | Public. Score, 30 recent balls, chat, leaderboard, last summary and optional signed-in fan data |
| `GET /balls?since=42` | Public. Returns `balls` ordered by `seq > 42` |
| `POST /predictions` | Signed in. Copy `game`, `innings` and `over` from `next` and add `bucket` (`0-5`, `6-10`, `11+`). A stale or duplicate pick returns 409 |
| `GET /leaderboard` | Public. Top 100 fans across all games in the database |
| `POST /chat` | Signed in. Send `text` up to 280 characters |
| `POST /ask` | Public. Send `question` up to 300 characters. Returns `answer` and `seq` |
| `POST /simulate` | Admin. Advances one delivery |
| `POST /push` | Public. Register a browser push subscription. Append `?remove=1` to remove it |

Connect to `ws://localhost:3000/ws?matchId=demo&since=42`. Use `wss://` over HTTPS. Only `ball` advances the cursor. A `commentary` event updates text for the same sequence. See [replay and failure handling](ARCHITECTURE.md#replay-and-failure-handling).

## Verification

```sh
npm test
# With one running server
node scripts/load.js http://localhost:3000
# With the Compose scale profile
node scripts/load.js http://localhost:3000 http://localhost:3001
# With the embedded model running
node scripts/verify-commentary.js http://localhost:3000
```

The test suite uses temporary storage. The load script checks 50 sockets for 12.5 seconds, rejects sequence gaps and latencies of one second or more, then checks replay. Use synchronized clocks for remote measurements. The commentary script checks five model updates against REST replay. These checks establish behavior under the tested conditions, not a production latency guarantee.
