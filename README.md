# Krikbuzz Live

An always-running India vs Australia T20 simulation with match ID `demo`. Open the web app at the root URL. The squads and all outcomes are simulated. The service owns one match ID, `demo`, across successive games.

## Run

Use Node 24 or later. No external database is needed.

```sh
npm ci
npm run build
npm test
npm start
```

Visit [localhost:3000](http://localhost:3000). Sign up with a name, email and password of 8–128 characters. Fans can read without a login. An account is required for predictions and chat.

**Enable the LLM.** With Ollama running locally, use the following in place of npm start.

```sh
ollama pull qwen2.5:0.5b
npm run demo
```

**Free hosted AI with OpenRouter.** Create an [OpenRouter key](https://openrouter.ai/settings/keys) and store it as AI_KEY in Render's server environment. The Blueprint sets AI_URL to `https://openrouter.ai/api/v1` and AI_MODEL to `openrouter/free`. The adapter pins the free router for that endpoint even if AI_MODEL is misconfigured. There is no paid fallback. For Compose set all three variables and omit the local-ai profile. Keep secrets out of Git and browser code.

The [free model limits](https://openrouter.ai/collections/free-models) are much lower than 36,000 deliveries per day. This app limits attempts to 20 per minute and 50 per rolling day across instances sharing the database. At most 12 daily calls select commentary templates and 3 choose summary highlights. That leaves at least 35 slots for questions and moderation if the provider has capacity. The model picks a phrase per outcome. Only its index is cached, so names and scores always come from the actual delivery. Use local Ollama for a fresh model request per delivery. Hosted requests can send questions, chat text and match data to third-party providers. Missing credentials, exhausted quotas and outages retain local commentary, stat answers and basic word filtering. The filter can miss subtle abuse.

## Docker and Render

Build the app with Redis, a local model and a second WebSocket server on port 3001.

```sh
docker compose --profile local-ai --profile scale up --build
```

The pull job exits after downloading the model. The UI works during warm-up. Omit the scale profile for one server. For a hosted LLM, set AI_URL, AI_KEY and AI_MODEL and omit the local-ai profile. Data and model files persist in named volumes. Use docker compose down without -v to retain them.

For a single container without Redis, run the following.

```sh
docker build -t krikbuzz .
docker run --rm -p 3000:3000 -v krik-live:/app/data -e AI_URL -e AI_KEY -e AI_MODEL krikbuzz
```

**Render deployment**

1. Push this directory as the root of a Git repository. Create a Render Blueprint from the repository and select render.yaml.
2. Review the paid Starter service and 1 GB persistent disk. Supply your OpenRouter key as AI_KEY. For an existing deployment replace the old key before switching endpoints. Set PUSH_CONTACT to a real mailto URI for Web Push.
3. Deploy and check /api/health. Open the service URL in two browser sessions. Run the load script below against the deployed origin.
4. Keep one instance on this Blueprint. The long-lived process runs the simulator, HTTP and WebSockets together. The Redis Compose configuration shares a local SQLite volume on one machine. Multiple Render machines need a shared database first.

See [Render persistent disks](https://render.com/docs/disks), [WebSockets](https://render.com/docs/websocket) and [Blueprint configuration](https://render.com/docs/blueprint-spec). The disk retains every event. Monitor free space, back up SQLite with its online backup mechanism and expand the disk before it fills. At this cadence full score snapshots can consume tens of MB daily.

## Contract

All match routes below use the prefix `/api/matches/demo`. POST bodies are JSON. Send `Authorization: Bearer <token>` for protected routes. Error responses carry an error string.

| Route | Behavior |
| --- | --- |
| GET /api/health | Returns status ok |
| POST /api/auth/signup | email, password, name. Creates a fan and returns token and user |
| POST /api/auth/login | email and password. Returns a fresh token and user |
| POST /api/auth/logout | Revokes the current token |
| GET /api/matches | Array including current game, innings, seq, legal, score, wickets, overs, rate and next |
| GET /snapshot | Score, 30 recent balls, leaderboard, chat, last summary, push key and signed-in fan's picks |
| GET /balls?since=42 | All events with seq greater than 42 in ascending order under balls |
| POST /predictions | Authenticated. Send innings, over, bucket and optionally game. Use next from the match response. A closed or duplicate pick returns 409 |
| GET /leaderboard | Top 100 fans by lifetime points, exact picks and user ID under leaderboard |
| POST /chat | Authenticated. Send text up to 280 characters. Abuse returns 422. More than five accepted in ten seconds returns 429 |
| POST /ask | Send question. Returns answer and the sequence used |
| POST /simulate | Admin only. Advances one delivery and emits it |
| POST /push | Stores a browser subscription. Add ?remove=1 to remove it |

Admin roles are assigned outside public signup. Register the account first, then run the command against the same database from a trusted shell.

```sh
node admin.js operator@example.com
# For Compose
docker compose exec --user node app node admin.js operator@example.com
```

The server rechecks roles on each request. Passwords use individually salted scrypt hashes. Random bearer tokens are stored as SHA-256 digests server-side, expire after seven days and are revocable. The browser keeps the token in local storage. Treat script injection as a credential risk.

## Walkthrough

**Replay and ordering.** Open `/ws?matchId=demo&since=42`. The client saves its latest sequence with the scorecard. One SQLite transaction advances the game, appends a delivery, and grades completed picks. Publication follows commit. During replay, the hub reads ordered chunks of 64 rows, pausing when the socket queue grows. New deliveries enter the same log while the socket is catching up. The hub switches to direct broadcast after reaching the tail, skips duplicate sequences and closes on a gap. The browser reconnects from its last applied sequence. Without since, the socket starts at the live edge. Non-ball types include chat, leaderboard, summary and commentary. A commentary update amends the existing seq.

**Cricket and predictions.** The first launch seeds 52 deliveries, then adds a delivery every 2.4 seconds. Game numbers advance after each chase. The global sequence never resets. Overs and innings in predictions are one-based. Wides and no-balls add one extra without consuming a legal ball. The next legal ball after a no-ball is a free hit. The model simplifies dismissals to bowler wickets and excludes byes, run-outs and rain rules. An over locks on its first delivery, including an extra. A database uniqueness constraint covers user, game, innings and over. Exact picks score 10, adjacent picks 3 and others 0. A shortened final over is graded on its actual runs. Unplayed overs do not score.

**Grounding.** The application derives batting and bowling records from committed deliveries. The LLM ranks verified lines and facts using an integer response. Model-generated numerals never enter the scorecard or answers. A supported intent has an independently computed answer, and unknown entities or unsupported questions receive a refusal. Try “Who is the top scorer?”, “How many sixes?” or “What is the weather?”. General score questions use the current innings. Named player and team questions use both innings of the same game. For example, ask “What are the teams?” or “Total wickets by Jasprit”. Shared names such as Yadav prompt for clarification. Commentary immediately has a factual fallback, followed by an asynchronous selection using only that delivery. The summary contains three recorded highlights. Chat uses a local abuse filter plus model classification. Missing credentials, timeouts and malformed replies leave deterministic rules active. The fallback moderation filter can miss subtle abuse. Chat and Q&A are not a general conversational assistant.

**At 100,000 fans.** A single Node event loop, outbound bandwidth and slow-client queues become fan-out bottlenecks. A 2 KB frame to 100,000 clients is roughly 200 MB every delivery before protocol overhead. Concurrent catch-up reads and per-over grading then compete with the SQLite writer. Move the log and picks to partitioned Postgres, use a single elected simulator with a transactional outbox, precompute leaderboard aggregates, batch grading and shard socket gateways behind a load balancer. Send compact deltas, retain replay cursors, cap queues, add jittered retries and offload push to workers. Use distributed rate limits and measure commit-to-client p99, queue depth and replay lag. Redis pub/sub alone has no history.

## Verification

```sh
npm test
node scripts/load.js http://localhost:3000 http://localhost:3001
# For a single deployed instance, supply its HTTPS origin as the only argument.
```

The tests start a temporary server and storage directory, check contract and role enforcement, 50 sockets, ordered replay, scoring, moderation, limits and persistence across restart. The load script checks real-time delivery over 12.5 seconds. Its latency estimate uses the server event timestamp and the client wall clock, so synchronize clocks for remote runs.

The bell requests notification permission. Web Push requires a supported push provider, HTTPS or localhost, and a service worker. The microphone appears on browsers exposing SpeechRecognition. Offline reload shows the last cached score after one online visit. Chat, predictions and questions require connectivity.

## Docker commentary and live verification

Docker bundles [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) in [Q4_K_M format](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF) under Apache 2.0. The model is downloaded with a pinned revision and SHA-256 during the image build. Run the same worker outside Docker by setting COMMENTARY_MODEL to an absolute path to the GGUF file. Each live ball is broadcast with immediate text. A separate CPU process generates a constrained cricket sentence using the delivery outcome. The server inserts the verified player names, saves the text, then broadcasts an update for the same sequence number. The historical seed and any failed or overloaded requests retain factual instant text. Text is never spoken. Voice input is opt-in for questions only.

When the embedded worker is active, it handles per-ball inference without spending OpenRouter quota. The OpenRouter template cache above applies when the worker is unavailable. Chat, Q&A and summaries still use the configured provider and local guardrails. Use `node scripts/verify-commentary.js https://krikbuzz-live-v7y4.onrender.com` to check five consecutive deliveries, asynchronous model output and stored replay. The existing live free service uses ephemeral SQLite. The Blueprint describes the paid persistent deployment.
