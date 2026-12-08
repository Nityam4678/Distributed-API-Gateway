# Nexus frontend

Nexus reads gateway metrics from Prometheus, component health from gateway and upstream health checks, and recent requests from the gateway's MongoDB log collection.

## Run locally

1. Configure a randomly generated gateway `JWT_SECRET` of at least 32 characters in the repository root environment and restart the gateway. With the base Compose stack, Nginx listens on port 80 and Prometheus is accessible on localhost port 9090. The gateway uses `http://prometheus:9090` internally.
2. From `frontend`, run `npm ci` and `npm run dev`. Vite proxies the observability API to port 3000 by default. For Compose, run `$env:GATEWAY_PROXY_TARGET = "http://127.0.0.1"` in PowerShell before starting Vite. An optional `VITE_GATEWAY_API_PREFIX` must match a non-default gateway `API_PREFIX`.
3. Obtain an access token for an existing active gateway administrator. From a trusted gateway shell, run `npm run observability:token -- admin@example.com`. For Compose, prefix the command with `docker compose exec -T gateway`. Enter the token under **Settings → Monitoring access**. The frontend keeps it in memory until disconnected, expired, or the tab reloads.

For production, route the observability base path to the gateway on the same HTTPS origin as the frontend. Configure the static host to serve `index.html` on frontend routes. `npm run build` writes the static frontend to `frontend/dist`.

## Observability API

The GET endpoints under `/api/v1/observability` require a Bearer access token for an active administrator. They include `overview`, `topology`, `services`, `instances`, `metrics`, `traffic`, `cache`, `rate-limits`, `health`, and `timeseries`. Metrics use a five-minute rate window. Request counts and charts accept `range=1h|6h|24h`. The recent traffic endpoint also accepts `limit=1..100` and returns sanitized gateway request records. The charts leave missing samples blank.

The 3D scene receives nodes, edges, and health from the backend. It animates known links using recent recorded requests. The local gateway profile expects a Prometheus `gateway` job scraping `localhost:3000`. Set `OBSERVABILITY_LOCAL_SCRAPE_TARGET` to the target label if it differs. External service health paths may be overridden per component, for example with `OBSERVABILITY_AUTH_HEALTH_URL`. A non-deployed registry target remains visible in the topology as undeployed until it responds to a health probe or is explicitly configured.

The performance page displays existing historical k6 reports. The public landing diagram and local demo profiles are independent of the authenticated monitoring session.

Run `npm run test:observability` from the repository root for the Phase 3 HTTP integration tests. They use signed JWTs and the Express stack with controlled MongoDB, Prometheus, and health responses.

## Phase 4 live telemetry

Nginx hands WebSocket upgrades on `/telemetry/socket.io/` to the dedicated `telemetry` service. The Compose stack starts it alongside `gateway`, `api1`, and `api2`. Start locally with `docker compose up -d --build`. Use the existing gateway administrator token in **Settings → Monitoring access**, then open **Live requests** or **3D Infrastructure**. For a local Vite frontend against Compose, set `GATEWAY_PROXY_TARGET=http://127.0.0.1`. The Vite WebSocket proxy already targets the local Nginx port. For a standalone relay, use `npm run start:telemetry` in the repository root and point `TELEMETRY_PROXY_TARGET` at its port, 3100 by default.

Set `TELEMETRY_ALLOWED_ORIGINS` to a comma-separated list of exact frontend origins. The token travels in the Socket.IO authentication packet. Admin permissions are checked on connect and periodically thereafter, and access expires with the token. Include the telemetry WebSocket path when configuring a same-origin HTTPS proxy. Keep the Redis telemetry server private. `TELEMETRY_REDIS_URL` can select a separate Redis deployment.

Gateway events use a server-generated request UUID per execution and a sequence number within that execution. These IDs leave the existing HTTP request ID unchanged. Request traffic on registered routes is sampled as a whole, with `TELEMETRY_SAMPLE_RATE` between 0 and 1. The default Compose rate is 1. Set `TELEMETRY_ENABLED=false` to disable gateway publishers. A hit animates the observed Redis result to the gateway. Rejections pulse at the gateway stage. Downstream paths come from proxy hooks. Nginx retries may show separate gateway executions for the same client request.

Redis Pub/Sub provides best-effort delivery. The publisher holds at most 2,048 events per gateway and sends batches of up to 64. The relay retains up to 512 recent events for two minutes and can send up to 64 on subscription or reconnect. Earlier batches, downtime, dropped events and relay restarts can leave gaps. Live clients deduplicate by event ID, and the inspection panel orders captured stages by sequence. Gateway drops and sampled-out requests are exposed as `gateway_telemetry_dropped_events_total` and `gateway_telemetry_sampled_out_requests_total`. The feed displays relay delivery drops separately.

To verify in a local Compose test stack, generate several requests through Nginx and check for `gateway`, `api1`, and `api2` in the live feed. Request `/catalog` twice with the same fresh query to see a miss followed by a hit. Repeat requests with the same limiter identity beyond the configured limit to see a block. Stop the Catalog test container to see a proxy failure, then restart it. Stop only `telemetry` and check that `/catalog` still serves requests. The WebSocket feed reconnects when the relay returns.

Run `npm run test:telemetry` from the repository root after installing root and frontend dependencies. The tests use real HTTP and Socket.IO sessions with controlled Redis publishing, health and admin data.

## Phase 5 dashboards

The overview displays observed HTTP 2xx success and HTTP 5xx error rates. The rate and latency cards use five-minute samples. Request totals, limiter decisions, and cache hit and miss counts use the selected time range. A missing sample appears as unavailable.

The request and log explorers use bounded MongoDB pages with normalized routes and safe correlation IDs. CSV exports the current filtered request page. New sampled requests retain a bounded copy of observed events in their existing MongoDB log document. Open a request to see observed stages and take the trace into 3D. Older or unsampled requests may have no stored trace. The replay uses recorded event offsets and speeds up traces longer than 20 seconds. The waterfall always shows the recorded timings.

Redis TTL inspection samples up to 20 cache keys across two SCAN calls and displays only aggregate results. The rate limiter simulator uses example inputs separately from Prometheus counters and the gateway's configured thresholds. MongoDB comparisons run on demand using the existing optimization service with a shared filter for both plans. Replica and shard counts come from MongoDB when those commands are available.

Run `npm run test:dashboards` from the repository root after installing both sets of dependencies.

## Phase 6 Traffic Laboratory

Start the lab with the local Compose overlay. It binds Nginx to loopback and places the worker on an internal Docker network. Set `JWT_SECRET` to the same strong secret used to issue your local monitoring administrator token. Generate a separate worker key before starting the stack.

```powershell
$env:TRAFFIC_LAB_KEY = node -p "require('node:crypto').randomBytes(32).toString('hex')"
docker compose -f docker-compose.yml -f docker-compose.traffic-lab.yml up -d --build
```

Set `GATEWAY_PROXY_TARGET=http://127.0.0.1` when running the frontend in Vite. Connect a monitoring administrator token in **Settings**, then open **Operations → Traffic Laboratory**. The playground supports Catalog reads and the overlay's authenticated JSON echo. Open the trace from the response to replay observed steps in 3D. The trace uses live telemetry when available and can also load captured events from request history.

The worker runs one existing k6 script at a time against the approved Catalog read route. Runtime limits default to 100 VUs, 100 req/s and 60 seconds per job. Set `TRAFFIC_LAB_LARGE_TESTS=true` before starting the local overlay to allow up to 5,000 VUs and 300 req/s. Completed, cancelled and failed jobs are kept in the worker's results volume. A job interrupted by a worker restart is marked failed.

Per-job measurements come from k6. Gateway shares describe the final responses it received, while the 3D view shows sampled traffic across the whole gateway. HTTP 429s are counted separately from errors. Cache hit ratio includes recorded hits and misses. The comparisons view labels checked-in reports and newly completed runs separately.

Run `npm run test:traffic-lab` from the repository root to check route and authorization controls, trace correlation, job lifecycle and metric processing.

## Phase 7 Chaos Laboratory

Open **Operations → Chaos Laboratory** for the browser-only simulation. The virtual topology, timer, and events stay in memory and never enter the gateway telemetry stream.

For controlled faults, start the explicitly enabled overlay on an isolated local Compose stack. Use a valid local monitoring administrator token. The overlay binds Nginx to loopback and keeps the coordinator on an internal network with no published port. Only the coordinator can write fault leases. The gateway and Catalog mount the lease volume read-only.

```powershell
$env:NEXUS_CHAOS_KEY = node -p "require('node:crypto').randomBytes(32).toString('hex')"
docker compose -f docker-compose.yml -f docker-compose.chaos.yml up -d --build
```

Select **Controlled experiments** to run one fault at a time for 5–60 seconds. Cancellation clears the lease. Readers also enforce the expiry independently of the coordinator. Gateway unavailability returns HTTP 503 from the selected data plane. The Catalog scenarios return HTTP 503, add 1,800 ms, or return HTTP 500 on every third request that reaches the upstream. The Redis and MongoDB faults drop TCP connections from API1 only. Set `NEXUS_CHAOS_MONGO=true` before starting the overlay to enable the MongoDB fault on the standalone MongoDB stack. Keep replica and sharding overlays separate from that experiment.

The coordinator records bounded Catalog GET probes through Nginx and direct target health checks before, during, and after the fault. Error rate counts HTTP 5xx and transport failures. Latency covers received HTTP responses. Recovery duration ends at the second consecutive successful check, and unavailable measurements remain empty. Reports and audit history persist in the chaos volume. The live scene reflects the existing health and telemetry feeds. Final-response gateway counts cannot identify intermediate retry paths.

The overlay exercises a 2.5-second Catalog proxy deadline and a circuit breaker. Three sequential upstream failures open the circuit. After a three-second cooldown, a single read can probe recovery. Cache hits still use the existing path, and injected upstream errors are skipped on cache writes. The gateway adds no retries. Existing Nginx failover remains bounded to three attempts and leaves retrying non-idempotent requests after forwarding disabled. Redis-dependent rate limiting fails closed while API1 is disconnected. MongoDB reads and writes on API1 may fail during its fault, while the other gateways keep their normal connections.

Run `npm run test:chaos` from the repository root to test authorization, rollback, reports, TCP recovery, and Catalog resilience.

## Phase 8 Observability assistant

Open the message icon in the Nexus workspace header and connect a monitoring administrator token in Settings. The panel keeps the current conversation in browser memory for that monitoring session. A selected infrastructure node becomes the suggested service context. The assistant response can link back to the corresponding node, dashboard, or cited document section.

Configure `NEXUS_AI_BASE_URL`, `NEXUS_AI_MODEL`, `NEXUS_AI_EMBEDDING_MODEL`, and `NEXUS_AI_API_KEY` in the backend environment. The provided adapter uses `/embeddings` and `/chat/completions` relative to that base. The base must use HTTPS or loopback HTTP. Provider configurations and keys are server-side. Pick a provider approved to receive sanitized project excerpts, questions, and observability summaries. Keep private information out of questions and place only provider-approved incident reports in `docs/incidents/`. The backend can return evidence without a provider, using keyword retrieval and reporting when semantic retrieval or model selection is unavailable.

The index stores a bounded set of chunks and vectors in each gateway process. It refreshes project Markdown, typed service registry entries, benchmark reports and optional operator reports in `docs/incidents/`, and rebuilds embeddings when the corpus changes. The assistant streams health and metric readings, request-history summaries, and a model-composed answer with citations. The gateway renders only validated passages and keeps hypotheses in a separate section. For HTTP 429 questions it checks up to eight stored request traces and distinguishes confirmed gateway quota rejections from recorded upstream HTTP 429 responses. A personal benchmark comparison uses only completed Traffic Laboratory jobs owned by the monitoring account and flags changes in run settings.

Run `npm run test:assistant` in the repository root for retrieval, authorization, streaming, and evidence checks.
