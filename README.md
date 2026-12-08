# Nexus · Distributed API Gateway

Nexus combines a three-instance API gateway with a browser workspace for inspecting service health, traffic, latency, rate limits, caching, and request traces. Its 3D topology uses observed state. The read-only assistant brings together live evidence and indexed project documentation.

## Architecture

```mermaid
flowchart TD
    Browser[Browser and API clients] --> Edge[Nginx edge]
    Edge --> UI[React frontend]
    Edge --> Pool["Gateway, api1, api2"]
    Edge --> Relay[Socket.IO relay]
    Pool --> Catalog[Catalog and configured upstreams]
    Pool --> Redis[Redis cache, quotas and Pub/Sub]
    Pool --> Mongo[MongoDB request history and operator accounts]
    Pool --> AI[Optional model provider]
    Redis --> Relay
    Mongo --> Relay
    Pool --> Metrics[Prometheus scrape targets]
    Metrics --> Grafana[Grafana]
```

- **Gateway.** JWT validation for protected registry routes, Redis-backed fixed window, sliding window and token bucket policies, cached GET responses and write invalidation. Nginx distributes requests across three instances.
- **Observability.** Health probes, latency and traffic dashboards, database inspection, request and log search, and bounded telemetry with trace replay.
- **Assistant.** Semantic and keyword retrieval, timestamped citations, read-only observability tools, a backend-only model provider and topology navigation.
- **Local labs.** An opt-in Catalog-only k6 worker and opt-in, expiring chaos experiments for a disposable local deployment.

| Layer | Stack |
|---|---|
| Workspace | React, TypeScript, Vite, TanStack Query, Zustand, Three.js and React Three Fiber |
| Data plane | Node.js, Express, Nginx, MongoDB, Redis and JWT |
| Observability | Prometheus, Grafana, Redis Pub/Sub and Socket.IO |
| Verification | Node test runner, React component rendering, Playwright, Docker Compose and k6 |

| Path | Contents |
|---|---|
| `src/gateway/` | Registry, proxy, authentication, quotas and cache |
| `src/modules/` | Telemetry, observability, assistant, traffic and chaos labs |
| `frontend/` | Workspace, static container, component tests and browser tests |
| `docker/` and `docker-compose*.yml` | Base deployment, TLS and optional overlays |
| `performance/` | k6 workloads, comparison scripts and recorded legacy reports |
| `test/` | Backend unit tests and integration regressions |
| `docs/` | Observability architecture, deployment notes and verification |

## Local setup

Use Docker Compose v2.24.4 or newer. Node.js 22.12 or newer is required for local development and browser tests. Copy `.env.example` to `.env` and generate an independent random value for each of `JWT_SECRET`, `MONGO_ADMIN_PASSWORD`, `MONGO_APP_PASSWORD`, `REDIS_PASSWORD` and `GRAFANA_ADMIN_PASSWORD`. Run the following command once per value and paste the output into the corresponding field. Hex passwords also work directly in the Compose database URLs.

```powershell
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
docker compose config --quiet
docker compose up -d --build --wait
```

Open [Nexus](http://localhost), [Grafana](http://localhost:3001), or [Prometheus](http://localhost:9090). Provision a monitoring operator through the trusted Docker host. Omit `--create` when issuing a token for an existing administrator. Paste the short-lived token into **Settings → Monitoring access**. The browser-local demo profile is independent of backend access.

```bash
docker compose exec -T gateway node src/modules/observability/issue-token.js operator@example.test --create
```

For frontend development, leave Compose running and use `npm --prefix frontend ci` followed by `npm --prefix frontend run dev`. The dev server listens on loopback. Vite proxies the gateway API and Socket.IO; set `GATEWAY_PROXY_TARGET=http://127.0.0.1:80` in `frontend/.env.local` to use the container edge. A directly launched gateway instead uses the `MONGO_URI` and `REDIS_URL` supplied in the root `.env` and requires those services to be reachable.

## Production deployment

Set `NEXUS_PUBLIC_HOST` to the DNS name and `NEXUS_TLS_DIR` to the certificate directory containing `fullchain.pem` and `privkey.pem`. The TLS overlay publishes ports 80 and 443, redirects browsers to the configured HTTPS host, and sets the API and WebSocket origin to that host. Keep certificate material outside the repository and renew it through your certificate provider.

```bash
docker compose -f docker-compose.yml -f docker-compose.tls.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.tls.yml up -d --build --wait
docker compose -f docker-compose.yml -f docker-compose.tls.yml exec nginx nginx -t
```

Set `NEXUS_AI_BASE_URL`, `NEXUS_AI_MODEL`, `NEXUS_AI_EMBEDDING_MODEL` and the provider key in the backend environment for hosted AI. The separate AI overlay can run a private Ollama endpoint. Pull both model artifacts before using the assistant and update the two `NEXUS_LOCAL_*_MODEL` settings if different model tags are selected.

```bash
docker compose -f docker-compose.yml -f docker-compose.ai.yml --profile ai up -d --build --wait
docker compose -f docker-compose.yml -f docker-compose.ai.yml --profile ai exec nexus-ai ollama pull qwen2.5:1.5b
docker compose -f docker-compose.yml -f docker-compose.ai.yml --profile ai exec nexus-ai ollama pull all-minilm
```

Use the traffic and chaos overlays only on an isolated local stack. They bind the edge to loopback and require different generated worker keys. Replica and sharding Compose files remain standalone database experiments. See [deployment and security notes](docs/deployment-security.md) for existing volumes, network exposure and certificate reload.

## API and events

| Path | Usage |
|---|---|
| `GET /health`, `/api/v1/health` | Gateway instance and dependency status |
| `/catalog`, `/catalog/*`, `/api/v1/catalog/*` | Catalog compatibility and gateway routing |
| `/api/v1/{auth,users,orders,payments}` | Proxy to configured upstreams. Protected registry routes require a gateway access JWT. |
| `GET /api/v1/observability/{health,topology,services,overview,instances,metrics,timeseries,traffic,rate-limits,cache}` | Administrator dashboards. Supported time ranges are `1h`, `6h`, and `24h`. |
| `GET /api/v1/observability/{requests,logs,database}` | Administrator request records, logs and database summaries |
| `POST /api/v1/observability/assistant` | Administrator NDJSON stream. JSON fields are `question`, optional `history`, `node` and `range`. |
| `/api/v1/observability/traffic-lab/*`, `/api/v1/observability/chaos/*` | Administrator access on explicitly enabled local lab stacks |
| `/metrics`, `/api/v1/metrics` | Prometheus scrape routes on private gateway containers |

The relay accepts WebSocket-only Socket.IO at `/telemetry/socket.io/`. Connect using `auth: { token }` and emit `telemetry:subscribe` with `{ services: ["catalog"] }` or an empty list. `telemetry:events` carries `{ replay, events }`, and clients acknowledge batches. Health transitions use the same version and event ID scheme with `destinationNode`, `previousStatus` and `status`. Request events include the following fields.

```json
{
  "version": 1,
  "eventId": "4bd29c89-e28a-43ee-83a8-37815ecb5db3",
  "requestId": "0f684bfd-c80e-4eed-893e-c193d6c44f68",
  "timestamp": 1796737200000,
  "type": "proxy.completed",
  "sequence": 3,
  "gatewayInstance": "gateway",
  "service": "catalog",
  "method": "GET",
  "route": "/api/v1/catalog",
  "stage": "proxy",
  "sourceNode": "catalog",
  "destinationNode": "gateway",
  "statusCode": 200,
  "durationMs": 12.4
}
```

See the [observability API and evidence notes](docs/nexus-observability.md) and the [protocol validator](src/modules/telemetry/protocol.js) for field constraints.

## Demonstration workflow

1. Open the workspace and connect a monitoring token. Show the **Overview** and its sampling window.
2. Open **3D infrastructure**, make several `GET /catalog` requests and follow the observed packets. Select Catalog to inspect its state and links.
3. Open **Requests** to replay a captured trace. Compare a cache miss and hit using equivalent requests. Use **Rate limiting** to explain observed quota rejections.
4. Open the assistant and ask which gateway received the most traffic or why a sampled response returned 429. Follow its metric, trace and topology references.
5. In an isolated lab deployment, run a brief Catalog load test and show its recorded result. If the chaos overlay is enabled, show the health transition and recovery for an expiring experiment.

## Screenshots and historical performance

![Grafana request rate during a recorded load test](Images/Request-rate.png)

![Grafana latency during a recorded load test](Images/Latency.png)

Additional captured dashboards show [CPU](Images/CPU-Usage.png), [memory](Images/Memory.png) and [Redis usage](Images/Redis%20Usage.png). The Playwright workflow captures the Nexus landing page as a run artifact.

| Recorded workload | Requests/s | P95 | Reported error rate |
|---|---:|---:|---:|
| [100 virtual users](performance/reports/100-users.md) | 829.82 | 44.40 ms | 0.00% |
| [500 virtual users](performance/reports/500-users.md) | 1,083.47 | 678.55 ms | 0.00% |
| [1,000 virtual users](performance/reports/1000-users.md) | 1,072.40 | 481.59 ms | 21.17% |

These are historical gateway runs. The Phase 9 telemetry A/B workflow alternates three runs in each mode on the same stack, reports median P95, P99, throughput and error rate, and publishes all raw summaries. See the [performance runbook](performance/README.md) and [implementation report](docs/phase-9-verification.md).

## Verification

```bash
npm ci
npm --prefix frontend ci
npm run check
npm test
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
node performance/in-process-telemetry.js
```

Set `NEXUS_TEST_REDIS_URL` to enable the real Redis transport test. CI runs that test, Socket.IO integration, the Compose deployment, Playwright and the networked k6 regression. `npm audit` in both package directories checks locked dependencies.

To run the browser suite locally, install the test runner with `npm --prefix frontend install --no-save --package-lock=false @playwright/test@1.58.2`, then run `npx playwright install chromium` from `frontend/`. Start the Compose stack and set `NEXUS_E2E_TOKEN` to a freshly issued operator token before running `npm --prefix frontend run test:e2e` from the repository root.

## Security and limitations

Redis, MongoDB, the relay and worker ports are private. Grafana and Prometheus are bound to loopback. The assistant has no infrastructure write tools. Logs retain bounded operational fields. Telemetry is sampled and best effort, and a dropped request record or event makes some diagnoses inconclusive. An upstream only has a real health status after a valid probe. The production Compose deployment remains single-host. The separate database experiments require their own authentication and network design before any production use.

See the [security review](docs/deployment-security.md) for the controls, the known build-tool advisory and outstanding live checks.

## Author

Nityam Pal
