# Nexus frontend

Nexus is the observability console for the Distributed API Gateway. It starts independently of the gateway, Redis, MongoDB, Prometheus, Grafana, and Docker. All telemetry and notifications are labelled demo fixtures. Environment and time-window controls select local datasets.

## Run locally

Use Node.js 22.12 or later. From the repository root:

```sh
cd frontend
npm ci
npm run dev
```

Open the Vite URL printed in the terminal. The landing page is at `/` and the dashboard is at `/overview`. Guests can explore every dashboard page.

```sh
npm run typecheck
npm run build
npm run preview
```

The build writes static assets to `frontend/dist/`. When hosting the frontend, configure the static host to serve `index.html` for client-side page routes.

## Pages

| View | Route | Features |
| --- | --- | --- |
| Landing | `/` | Dashboard and topology entry points |
| Login and registration | `/login`, `/register` | Sample credentials and browser-local demo profiles |
| Overview | `/overview` | Metrics, traffic trend, topology, registry, recent events |
| 3D infrastructure | `/infrastructure` | Interactive 14-node WebGL topology, camera presets, demo traffic, and a keyboard-accessible 2D fallback |
| Live requests | `/requests` | Replay, pause, search, status filters and request details |
| Microservices | `/microservices` | Registered upstreams, deployment details, JWT and limiter policies |
| Load balancing | `/load-balancing` | Per-instance mock traffic and Nginx upstream configuration |
| Rate limiting | `/rate-limiting` | Strategy descriptions and sample blocked requests |
| Redis cache analytics | `/cache` | Hit ratio trend, TTL and invalidation policy |
| Database monitoring | `/database` | Standalone, replica-set and sharded configuration views |
| Logs explorer | `/logs` | Searchable mock events and request identifiers |
| Performance testing | `/performance` | Simulated k6 profiles from 10 through 5,000 virtual users |
| Settings | `/settings` | Persisted environment, motion and sidebar preferences |

## Integration boundaries

- The default Compose deployment balances Nginx traffic across `gateway`, `api1` and `api2`. Of the five upstreams defined by the registry, Compose bundles `catalog-service`. The four other routes require external upstreams.
- The gateway applies JWT validation and rate limiting according to registry policy, then runs the cache and proxy middleware. Redis supplies the response cache and limiter. MongoDB stores request logs and model data.
- Prometheus scrapes `/metrics` on the three gateway instances every 15 seconds. The existing Grafana provisioning defines dashboards for traffic, latency, blocked requests, Redis, memory, CPU and API usage. Privileged log and optimization APIs require an admin token.
- `src/services/demo.ts` supplies deterministic snapshots. `src/hooks/useTelemetry.ts` keys TanStack Query entries by data source, environment and time window. `src/types/telemetry.ts` defines the frontend contract. These are the integration points for future API adapters.
- Demo accounts use invented credentials. Registration stores a local salted password verifier and a display name. Login, request replay, and k6 profile selection operate entirely in the browser. Use localhost or HTTPS for Web Crypto. The console provides no backend authorization.
- `src/scenes/infrastructure/` defines the topology of the base Compose deployment and registry. The demo view simulates deployment states and metrics. Configuration view shows registry-only targets as Configured and Compose runtime states as Unknown. The particle renderer accepts any implementation of `TrafficSource` in `events.ts`.

