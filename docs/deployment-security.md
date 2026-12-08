# Deployment and security review

| Area | Control and operating scope |
|---|---|
| Access and refresh JWTs | The gateway requires a configured signing secret of at least 32 characters. Verification accepts HS256 with an expiring subject, separates refresh and access tokens, verifies refresh signatures before database access and atomically consumes each refresh token. Protected proxy routes use signed claims. Monitoring routes check current user status and role in MongoDB. |
| WebSocket | The relay checks the browser Origin, a short-lived access JWT, and an active administrator record. Connections expire and periodically revalidate the role. The server bounds handshakes, connections, message size, replay, pending batches and subscription frequency. |
| HTTP and input | Nginx supplies a fresh request ID and replaces forwarded client address information. The gateway accepts only bounded request IDs, trusts proxy headers only when configured, allows exact configured CORS origins and bounds bodies and log filters. Health and Catalog keep their HTTP paths. |
| Data services | MongoDB and Redis have no published ports. MongoDB initializes a separate `readWrite` application identity. Redis requires its password and caps in-memory data. Named volumes retain database, Prometheus, Grafana and optional worker data. Embedded Compose credentials are operator-supplied. |
| Metrics access | Prometheus scrapes private gateway ports. Public edge `/metrics` and `/api/v1/metrics` return 403. The Prometheus UI is loopback-only. Grafana is loopback-only and disables anonymous access and sign-up. Use an authenticated operator tunnel for remote access. |
| Log safety | Edge access logs omit query strings, headers and body data. New gateway request records retain canonical routes, timings, status, request IDs, and typed cache and trace fields. The legacy admin log response also projects safe fields from older rows. Containers rotate their log files and each gateway caps concurrent MongoDB log writes. |
| Load testing and chaos | The base stack enables neither lab. Their overlays require explicit local flags and separate worker keys. Workers have no published ports. Gateway routes use current admin authorization before forwarding to an allowlisted private worker. Jobs use fixed Catalog destinations and hard caps. Only signed Catalog requests from the enabled local lab receive per-VU rate-limit identities. Chaos state uses expiring leases. |
| Cache | Request URLs, query values, and user identifiers are hashed in the cache namespace. Only successful, eligible responses with supported variance are cached. Redis writes value and TTL together, and mutations use the matching key prefix for invalidation. The new namespace starts cold during upgrade. |
| Assistant | Only authorized observability readers and approved repository sources feed the assistant. Secrets stay server-side. Retrieved text is untrusted. The gateway validates model selections against retrieved evidence, separates hypotheses from facts, and provides no shell, write, or arbitrary query tools. Internal plaintext model access is allowed only for the fixed private Compose endpoint with explicit opt-in. |
| Dependencies | CI audits the locked backend runtime and frontend dependency tree. Vite 7.3.1 is affected by published dev-server advisories. This repository binds Vite to loopback and ships static files in the production frontend image. Updating the build dependency and re-running the audit requires npm registry access. See the [Vite advisory](https://github.com/vitejs/vite/security/advisories/GHSA-p9ff-h696-f583). |

## Existing persistent data

MongoDB and Grafana initialization variables apply to fresh stores. Before upgrading an existing deployment, back it up and create the configured admin and application users in the existing MongoDB data volume with a trusted maintenance session. Use the `admin` authentication database for the administrator and the `distributed_api_gateway` database for the application user with `readWrite`. Set the application password in `.env` to match and verify a successful authenticated `ping` before switching the gateway. Rotate any Grafana password stored by the previous deployment through Grafana's administrator tooling. Rotate the Redis password and JWT signing secret during the same maintenance window. Existing tokens signed by the old key will need to be reissued. Preserve or scrub previous log files and MongoDB backups according to your retention requirements.

The experimental, standalone Mongo replica and shard files keep their original topology. They use configured gateway JWTs and bind their ingress to loopback. Use an isolated local environment and a separate Compose project for these database experiments.

## TLS operations

Run the TLS overlay with a canonical DNS name and mount the certificate directory read-only. Install a full certificate chain. After renewal, run `docker compose -f docker-compose.yml -f docker-compose.tls.yml exec nginx nginx -t` and, if it succeeds, `docker compose -f docker-compose.yml -f docker-compose.tls.yml exec nginx nginx -s reload`. Load-testing and chaos overlays are for separate loopback deployments.

## Verification scope

`docker compose config --quiet` checks the resolved model without displaying credential values. Live startup, certificate loading, frontend and API routing, Pub/Sub, and WebSocket upgrades require an available Docker engine and services. For coverage and results, see the [Phase 9 report](phase-9-verification.md).
