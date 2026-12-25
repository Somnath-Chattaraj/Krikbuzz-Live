# Krikbuzz Live architecture

[Setup and test accounts](README.md#local-setup) · [HTTP and WebSocket contract](README.md#http-and-websocket-contract) · [AI usage log](README.md#ai-usage-log)

The system serves one simulated match channel, `demo`. A **game** is one India innings and one Australia chase. The channel stays open between games. Each new delivery has a unique, increasing `seq` for the lifetime of the SQLite database. A score such as 9.3 overs is a display value and cannot identify a delivery because extras can repeat a ball number.

## System diagram

```mermaid
flowchart TD
    Fan["Fan browser · React and Vite"]
    Cache["Service worker and local storage"]
    subgraph App["Node web service"]
        HTTP["Express · REST and static files"]
        Sim["Primary simulator · 2.4 s"]
        Tx["Score and settle picks"]
        Hub["WebSocket hub · /ws"]
        AI["Answer lookup and AI adapter"]
    end
    DB[("SQLite · live.sqlite")]
    CPU["CPU child process · SmolLM2"]
    Provider["Optional OpenRouter or Ollama"]
    Push["Browser push service"]
    Redis[("Optional Redis pub/sub")]
    Peer["Second API and WebSocket hub"]

    Fan <-->|"HTTPS"| HTTP
    Fan <-->|"WSS · since cursor"| Hub
    Fan <--> Cache
    Sim --> Tx
    HTTP -->|"Admin step"| Tx
    Tx -->|"Single transaction"| DB
    Tx -->|"After commit"| Hub
    HTTP <-->|"Sessions, picks, chat, reads"| DB
    DB -->|"Ordered replay"| Hub
    HTTP -->|"Chat and questions"| AI
    Tx -->|"After broadcast"| AI
    AI <--> CPU
    AI <--> Provider
    AI -->|"Save updated text"| DB
    AI -->|"Commentary and summary"| Hub
    HTTP -->|"Accepted chat"| Hub
    Tx -->|"Wickets"| Push
    Push --> Cache
    Hub <-->|"Live events"| Redis
    Redis <--> Peer
    Peer <-->|"Same host and volume"| DB
```

The public deployment runs one Docker web service. Compose can add a second service and Redis on the same host. Both processes can accept HTTP requests and WebSockets. Only the primary starts the automatic delivery timer. Set `REPLICA=1` on the other process. Admin requests can explicitly advance a delivery through either API.

## Data model

[server.js](server.js) creates the schema at startup using Node's SQLite driver. WAL mode allows readers during a write. A five-second busy timeout accommodates short lock contention. Relationships to users are implemented by ID and joins. The schema does not declare foreign key constraints.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : authenticates
    USERS ||--o{ PICKS : predicts
    USERS ||--o{ CHAT : posts
    USERS {
        integer id PK
        text email UK
        text name
        text salt
        text hash
        text role
    }
    SESSIONS {
        text token PK
        integer uid
        integer expires
    }
    PICKS {
        integer uid PK
        integer game PK
        integer innings PK
        integer over PK
        text bucket
        integer points
    }
    CHAT {
        integer id PK
        integer uid
        text text
        integer at
    }
    BALLS {
        integer seq PK
        text json
    }
    KV {
        text k PK
        text v
    }
    SUBSCRIPTIONS {
        text endpoint PK
        text json
    }
```

| Storage | Meaning and invariants |
| --- | --- |
| `users`, `sessions` | Unique lowercase email. Per-user salted scrypt password hash. Session primary key is a SHA-256 digest of a random bearer token. Expiry is in Unix milliseconds |
| `balls` | One row per delivery, including extras. JSON contains game, innings, over, ball, legal flag, outcome, batter, bowler, score, timestamp, commentary and full post-ball state. Commentary enrichment updates that row without changing its sequence |
| `picks` | One composite primary key across user, game, innings and over. Null points mean unsettled. The over index supports grading. The leaderboard sums points across games with exact hits and user ID as tie-breakers |
| `chat` | Accepted text, author ID and server timestamp. An index on user and timestamp supports the rolling limit. The snapshot returns the latest 60 messages in chronological order |
| `kv` | JSON entries for live state, first-innings result, latest summary, VAPID keys, OpenRouter attempt timestamps and cached phrase indices. Treat this database as sensitive |
| `subscriptions` | Browser push endpoint and subscription JSON. Subscriptions belong to the browser and are independent of user login |

There is no matches table. The route and schema assume one channel. Supporting simultaneous matches would require match-scoped state keys, event cursors, picks, chat, subscriptions and broadcast topics. Game numbers alone only distinguish repeated contests on this channel.

## One delivery from roll to screen

1. The timer or an authorized admin calls `tick()`. The server starts `BEGIN IMMEDIATE`, reads the live state and calls [game.js](game.js) with the next sequence number.
2. The simulator updates score, strike, batting and bowling figures. Wides and no-balls add one run without consuming a legal delivery. The next legal ball after a no-ball is a free hit. Six legal deliveries complete an over. Run rate is runs multiplied by six and divided by legal deliveries, or zero before the first legal ball.
3. The same transaction grades any completed over, records the first-innings state at the break, saves the live state and inserts the delivery with immediate text. A rollback leaves the previous state intact.
4. After commit, the hub emits `ball`. A completed over also emits `leaderboard`. Wicket notifications, model inference and summaries run outside the score transaction.
5. The worker returns a constrained line. The server saves it and emits `commentary` with the original sequence. The browser edits the existing row. No second delivery is counted.

An innings ends after 120 legal balls, ten wickets or a successful chase. The next delivery starts the next innings or game. The simulator omits byes, run-outs, rain rules and some other real-world cricket cases.

### Prediction timing

The API exposes the next open `{game, innings, over}` window. Innings and overs are one-based. The prediction handler takes the same SQLite write lock as the simulator, recalculates the window and inserts the pick only if it matches. The first delivery locks the over even if it is a wide. The composite key rejects a second choice from the same user.

An over worth 8 runs scores 10 points for `6-10` and 3 points for either adjacent bucket. A pick two buckets away scores zero. An innings ending mid-over settles the partial over using the actual runs. A future over that never starts stays unscored. Clients should include the optional game number so stale requests cannot apply to the next game.

## Replay and failure handling

```mermaid
sequenceDiagram
    participant C as Browser
    participant H as WebSocket hub
    participant D as SQLite
    C->>H: Reconnect with matchId=demo and since=105
    H->>D: Read seq greater than 105 in order, up to 64
    D-->>H: Committed rows
    H-->>C: Ball 106, 107, 108 ...
    Note over H,D: New deliveries still enter the same log
    H->>D: Continue from last sent seq if the page was full
    D-->>H: Final short page
    H-->>C: Remaining rows in order
    Note over H: Switch to direct broadcast
    H-->>C: Next live ball
    H-->>C: Commentary update for an existing seq
```

- **Initial load.** [The client](src/main.jsx) fetches a snapshot with 30 recent balls, then opens the socket from the snapshot sequence. A reconnect uses the saved cursor. Omitting `since` starts at the live edge. The REST history endpoint streams ordered pages up to the sequence captured when the request began.
- **Gaps and duplicates.** A replaying socket skips direct live broadcasts while it reads the log. The hub ignores already-sent sequences and closes a live connection on a gap. The client reconnects after 1.2 seconds and applies only the next expected delivery. The client retains up to 60 recent balls. Older events remain available through REST while the database survives.
- **Slow clients.** Replay pauses above 256,000 queued bytes. The send guard terminates a socket above 2,000,000 queued bytes. A 15-second ping loop removes unresponsive clients.
- **Other events.** Only balls have the replay guarantee. Chat, leaderboard and summary refresh from the snapshot. A late commentary update can also be recovered from the stored delivery. This is ordered catch-up with duplicate suppression, not a global exactly-once guarantee.
- **Redis.** Each process publishes its events and suppresses its own echoed messages. Redis retains no history. A subscriber reconnect closes existing sockets so they can resume from SQLite. If the primary goes down, automatic simulation stops until it restarts. There is no leader election.
- **Offline and data loss.** The service worker caches the web shell, and local storage saves the last score, recent balls and summary. A database reset can reuse sequences. No recovery mechanism can reconstruct deleted server history from those browser caches.

## Trust boundaries and AI

The server checks the current user role on each authenticated request. Signup always creates a fan. Logout revokes that token. Local storage holds the browser token, so injected scripts are a credential risk. Use HTTPS and protect database files, VAPID keys and provider secrets.

Chat passes input validation, an in-memory attempt limit, local abuse checks and optional model classification. A transaction then counts the user's accepted messages in the preceding ten seconds and inserts only if fewer than five exist. The accepted-message limit is shared through SQLite. Other in-memory rate limits are per process.

[scorecard-answers.js](scorecard-answers.js) resolves names across both squads. During the chase it checks the saved first innings belongs to the current game. The server distinguishes a bowler with no deliveries from one who has bowled without a wicket. Ambiguous aliases prompt for a full name. [ai.js](ai.js) can ask a provider to select an answer from verified facts. An invalid choice falls back to the expected fact or a refusal. The answer includes the sequence of the state used.

[commentator.js](commentator.js) uses a CPU model with a grammar specific to the ball outcome. [inference.js](inference.js) queues up to 24 jobs including the active one and kills a stalled active job after 20 seconds. It schedules a worker restart after 30 seconds. Unavailable inference leaves factual text usable. The AI update may arrive seconds later. The sub-second target concerns the delivery itself. See the [AI usage log](README.md#ai-usage-log) for provider details and limits.

## Trade-offs and scale

| Decision | Benefit | Cost or next step |
| --- | --- | --- |
| One long-running Node service | A single process hosts the SPA, API, timer and sockets | A blocked event loop delays every fan. Monitor event-loop delay and isolate heavier work |
| SQLite WAL and full snapshots | Transactional scores and picks, straightforward replay and recovery | One writer and growing history. Back up with SQLite-aware tools. Archive old games with a documented replay policy |
| Immediate text and later enrichment | Model latency never gates a ball | The line can change after it appears, and provider exhaustion can reduce moderation quality |
| Redis plus a shared local file | Two local gateways can broadcast one simulation | Redis cannot replace durable storage. Independent hosts need a shared database and a single elected simulator |
| Free demo hosting | Easy public evaluation | Idle sleep and database loss. Use a persistent disk for a single instance, or a shared database for multiple hosts |

**What breaks first at 100,000 fans?** The likely early pressure points are socket queues, outbound bandwidth and reconnect bursts. For illustration, 100,000 clients receiving a 2 KB frame consume about 200 MB per delivery before protocol overhead. At one ball per 2.4 seconds this averages roughly 83 MB/s and bursts higher. This is a capacity estimate. The included load test covers 50 clients.

For that scale, partition durable events and picks by match in PostgreSQL, publish committed events through a transactional outbox, and place multiple WebSocket gateways behind a load balancer. Send compact deltas between periodic snapshots. Precompute ranking totals, move push to a queue, share abuse limits and add jittered reconnects. Track p99 delivery delay, per-socket buffer sizes, replay backlog, transaction duration and inference queue depth.
