# Phase 9 implementation report

## Implementation

| Area | Main files and changes |
|---|---|
| Deployment | `Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `docker-compose.{tls,ai,performance,traffic-lab,chaos}.yml`, and the MongoDB experiment files. Added production build stages, the static frontend, private services, resource budgets, health checks, authenticated data services, and persistent volumes. The traffic and chaos overlays remain opt-in local deployments. |
| Reverse proxy | `docker/nginx/nexus-*.conf`, `docker/nginx/nexus-tls.conf.template`, and `frontend/nginx.conf`. Routes SPA pages, preserves Catalog and gateway APIs, upgrades the dedicated Socket.IO endpoint, streams assistant responses through the gateway, and supports a DNS-based TLS deployment. |
| Security | `.env.example`, `src/common/security/jwt.js`, `src/common/middleware/request-id.js`, `src/config/`, `src/gateway/`, and the auth, logging, observability, telemetry and traffic-lab modules. Hardened token purposes and rotation, monitoring access, redaction, operator bootstrap, cache isolation, and lab quota identities. Replaced the public demo password with a guest entry. |
| Performance | `frontend/src/App.tsx`, `frontend/src/scenes/`, `src/modules/logging/`, and `src/modules/telemetry/relay.js`. Deferred the workspace, made 3D packet rendering demand-driven, bounded database log writes, and cleared relay state on shutdown. |
| Tests and documentation | `.github/workflows/nexus.yml`, `test/phase9.test.js`, `test/telemetry.test.js`, `frontend/test/`, `frontend/e2e/`, `frontend/playwright.config.mjs`, `performance/`, `README.md`, and `docs/deployment-security.md`. Added backend regressions, real Redis coverage for CI, component and browser tests, k6 A/B automation, and an operator demo walkthrough. |

## Verification performed in this workspace

| Check | Result |
|---|---|
| Backend syntax checks and `git diff --check` | Passed. |
| `npm test` | 31 passed, eight integration tests failed when attempting live loopback access, and the real Redis test skipped because no test Redis endpoint was configured. The assistant, in-process HTTP, and Phase 9 security tests passed. |
| Frontend lint, component tests and production build | Passed. Both component tests passed. The main JS bundle was 138.75 kB gzipped. Vite flagged the lazy 3D scene bundle, which was 269.18 kB gzipped. |
| `docker compose config --quiet` | Passed for base, TLS, traffic lab, chaos, AI, performance, replica and sharding configurations with temporary validation credentials. |
| Docker frontend build and live stack | The build command hit an access denial on Docker’s Buildx lock and the Linux engine endpoint remained unavailable. Container startup, TLS, live Redis, WebSocket, Nginx routing and the optional model service await runtime verification. |
| Playwright | The local test command could not find Playwright. npm could not reach its registry to install it. The workflow installs Chromium and runs the tests against Compose. |
| Dependency audits | Backend and frontend audit requests both failed to reach the npm advisory endpoint. Vite 7.3.1 remains affected by the published dev-server advisory linked in the security review. A patched release was unavailable from the local npm cache. |

## Telemetry overhead

The local A/B measurement exercised the Express gateway and Node HTTP parser with a simulated Catalog upstream, MongoDB writes, and Redis publishing. Each mode had 1,000 timed requests across five alternating runs. P95 values below are medians of the per-run P95 values.

| Telemetry disabled | Telemetry enabled | Difference |
|---:|---:|---:|
| 1.089 ms | 1.374 ms | +0.286 ms (+26.2%) |

A prior local run measured a +0.137 ms increase. The spread reflects local scheduling noise in a sub-millisecond difference.

The live k6 comparison remains pending. Its workflow runs both modes against the same Docker stack and workload, applies absolute and relative latency budgets, and saves the raw summaries and comparison report.
