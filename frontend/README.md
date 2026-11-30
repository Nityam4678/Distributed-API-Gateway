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
