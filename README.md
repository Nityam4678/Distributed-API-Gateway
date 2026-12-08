# Distributed API Gateway

built with Node.js, Express.js, MongoDB, Redis, JWT, Docker, and Nginx.

## Request-rate
![Request](Images/Request-rate.png)
## Latency
![Latency](Images/Latency.png)
## Memory
![Memory](Images/Memory.png)
## Redis-Usage
![Redis-Usage](Images/Redis%20Usage.png)
## CPU-Usage
![CPU-Usage](Images/CPU-Usage.png)
This repository now behaves as a  gateway edge layer:

- JWT validation before forwarding protected requests
- Request logging through structured HTTP logging
- Centralized request logging with Morgan, Winston, console/file/MongoDB storage, and filtered log APIs
- Redis-backed distributed rate limiter with fixed window, sliding window, and token bucket strategies
- Redis cache layer for GET responses using hash storage, TTL, cache hit/miss reporting, and invalidation hooks
- MongoDB index optimization APIs that compare indexed and non-indexed queries with `explain()` output
- MongoDB replica-set and sharding deployment guides for primary/secondary failover and horizontal data distribution
- Prometheus metrics and Grafana dashboards for gateway observability
- API routing to backend services
- Response formatting for gateway responses and proxied JSON payloads
- Global error handling
- Health check API
- Dockerfile
- docker-compose.yml
- Nginx reverse proxy config
- Horizontal scaling with `gateway`, `api1`, and `api2` containers behind Nginx round robin
- Containerized gateway, api1, api2, catalog-service, Redis, MongoDB, and Nginx services with production-style restart and health policies

Future phases remain intentionally excluded.

## Tech Stack

- Node.js
- Express.js
- MongoDB with Mongoose
- Redis
- JWT support via jsonwebtoken
- Docker and Docker Compose
- Nginx reverse proxy
- Authentication module with register, login, refresh, logout, and protected profile routes
- Gateway service registry and proxy pipeline

## Folder Structure

```text
.
├── docker/
│   └── nginx/
│       └── default.conf
├── src/
│   ├── app.js
│   ├── server.js
│   ├── common/
│   │   ├── errors/
│   │   │   ├── app-error.js
│   │   │   ├── error-handler.js
│   │   │   ├── http/
   ├── modules/
   │   ├── auth/
   │   │   ├── controllers/
   │   │   ├── middlewares/
   │   │   ├── models/
   │   │   ├── routes/
   │   │   ├── services/
   │   │   └── validators/
   │   ├── health/
   │   │   ├── health.controller.js
   │   │   ├── health.routes.js
   │   │   └── health.service.js
   │   └── logging/
   │       ├── controllers/
   │       ├── middleware/
   │       ├── models/
   │       ├── routes/
   │       ├── services/
   │       └── validators/
│   │   └── security/
│   │       └── jwt.js
│   │   ├── mongo.js
│   │   └── redis.js
│   ├── modules/
│   │   └── health/
│   │       ├── health.controller.js
│   │       ├── health.routes.js
│   │       └── health.service.js
│   ├── routes/
│   │   └── index.js
│   └── modules/
│       ├── auth/
│       │   ├── controllers/
│       │   ├── middlewares/
│       │   ├── models/
│       │   ├── routes/
│       │   ├── services/
│       │   └── validators/
│       └── health/
│           ├── health.controller.js
│           ├── health.routes.js
│           └── health.service.js
├── .env.example
├── .dockerignore
├── .gitignore
├── Dockerfile
├── docker-compose.yml
└── package.json
```

## Environment Variables

Create a local `.env` file from `.env.example`.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Runtime mode such as `development` or `production` |
| `PORT` | Express server port |
| `API_PREFIX` | Base API prefix for future versioned routes |
| `CORS_ORIGIN` | Allowed browser origin |
| `LOG_LEVEL` | Logger level |
| `MONGO_URI` | MongoDB connection string |
| `REDIS_URL` | Redis connection string |
| `AUTH_SERVICE_URL` | Backend auth service upstream URL |
| `USER_SERVICE_URL` | Backend user service upstream URL |
| `CATALOG_SERVICE_URL` | Backend catalog service upstream URL |
| `ORDER_SERVICE_URL` | Backend order service upstream URL |
| `PAYMENT_SERVICE_URL` | Backend payment service upstream URL |
| `RATE_LIMIT_ENABLED` | Enables the Redis-backed rate limiter hook |
| `RATE_LIMIT_ALGORITHM` | Selects `fixed-window`, `sliding-window`, or `token-bucket` |
| `RATE_LIMIT_WINDOW_MS` | Rate-limit window in milliseconds |
| `RATE_LIMIT_LIMIT` | Maximum requests allowed per window |
| `CACHE_ENABLED` | Enables the Redis cache layer |
| `CACHE_TTL_SECONDS` | Cache TTL for GET responses |
| `CACHE_INVALIDATION_ENABLED` | Enables cache invalidation on mutating requests |
| `GATEWAY_RESPONSE_FORMAT` | Wraps proxied JSON responses in a gateway envelope |
| `JWT_SECRET` | Signing secret for JWT tokens |
| `JWT_EXPIRES_IN` | JWT token lifetime |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token lifetime |

## Run Locally

1. Install dependencies.
2. Copy `.env.example` to `.env` and adjust values.
3. Run `npm run dev` for development or `npm start` for production mode.

## Run With Docker

```bash
docker compose up --build
```

The gateway is exposed through Nginx on port `80`.

## Container Stack

The stack contains these containers:

- `gateway` for the API gateway application
- `api1` and `api2` for the horizontally scaled application tier
- `redis` for cache and distributed rate limiting
- `mongodb` for request log storage and domain data
- `nginx` as the public reverse proxy and load balancer

Nginx balances traffic across `gateway`, `api1`, and `api2` using round robin and fails over automatically when one container becomes unhealthy or stops responding.

Each app container adds an `X-API-Server` response header and includes its instance name in the health payload, which makes load balancing visible during manual testing.

Example request loop:

```bash
for i in 1 2 3 4 5 6; do curl -i http://localhost/health | findstr X-API-Server; done
```

If one app container is stopped, Nginx removes it from rotation after repeated failures and continues serving traffic from the remaining containers.

## Docker Configuration

### [Dockerfile](Dockerfile)

- Uses `node:22-alpine` for a small production image.
- Installs build tools for native npm modules.
- Runs `npm ci --omit=dev` for deterministic production installs.
- Exposes port `3000` for the Node.js app.
- Includes a container health check against `/health`.

### [docker-compose.yml](docker-compose.yml)

- Defines the `gateway`, `api1`, and `api2` app containers from the same image.
- Uses `mongodb_data` and `redis_data` named volumes for persistent data.
- Splits traffic across `frontend` and `backend` networks.
- Applies `restart: unless-stopped` to all services for production resilience.
- Adds health checks for the app tier, MongoDB, Redis, and Nginx.

### [docker/nginx/default.conf](docker/nginx/default.conf)

- Declares the upstream pool for `gateway`, `api1`, and `api2`.
- Uses Nginx round robin by default.
- Enables failover with `max_fails`, `fail_timeout`, and `proxy_next_upstream`.
- Proxies public traffic to the Node.js containers.
- Exposes an Nginx health endpoint at `/nginx-health`.

### MongoDB Topologies

- [docker-compose.mongo-replica.yml](docker-compose.mongo-replica.yml) defines a three-node MongoDB replica set with one primary and two secondaries.
- [docker-compose.mongo-sharded.yml](docker-compose.mongo-sharded.yml) defines a sharded cluster with a config server replica set, two shard replica sets, and a `mongos` router.
- [docker/mongo/replica/init-replica.js](docker/mongo/replica/init-replica.js) initializes the replica set.
- [docker/mongo/shard/init-sharding.js](docker/mongo/shard/init-sharding.js) initializes the sharded cluster, adds shards, enables sharding, and configures shard keys.

Replica set behavior:

- The primary accepts writes.
- Secondaries replicate the primary's oplog asynchronously.
- If the primary fails, MongoDB elects a new primary from the voting members.
- Clients connected with `retryWrites=true&w=majority` can continue after failover once a new primary is elected.

Read and write behavior:

- Writes go to the primary.
- Reads can be routed to the primary for strongly consistent data or to secondaries if the application chooses a secondary read preference.
- Majority write concern waits for data to be replicated to a majority of voting members before acknowledging success.

Replication internals:

- The primary appends operations to the oplog.
- Secondaries tail the oplog and apply operations in order.
- Heartbeats monitor member health and trigger elections when needed.

Sharding behavior:

- The shard key decides data distribution.
- The config server stores cluster metadata and chunk placement.
- `mongos` routes queries to the correct shard based on metadata.
- Chunk migration moves chunks between shards when balancing is needed.

Chunk migration and balancing:

- MongoDB splits data into chunks for each shard key range.
- The balancer moves chunks from overloaded shards to underloaded shards.
- `mongos` and the config servers coordinate routing metadata so queries reach the right shard.

The replica-set stack is the simplest production option for high availability, while the sharded stack is the horizontal scaling option for very large datasets.

### Container Roles

- `gateway` is the primary API gateway container.
- `api1` and `api2` are horizontally scaled application containers using the same production image.
- `redis` backs distributed caching and rate limiting.
- `mongodb` stores persistent application data and logs.
- `nginx` is the public entrypoint and load balancer.

## Monitoring

The gateway exposes Prometheus metrics at `/metrics` and `/api/v1/metrics`.

Tracked metrics include:

- CPU
- Memory
- Requests
- Latency
- Blocked Requests
- Cache Hit
- Cache Miss
- Redis Operations

## Performance Testing

Load-testing scripts live under [performance/k6](performance/k6).

They cover four traffic profiles:

- 100 users
- 500 users
- 1000 users
- 5000 users

Each script measures latency, throughput, error rate, and blocked requests, then writes a markdown summary and raw JSON to [performance/reports](performance/reports).

Run them through Docker with the official k6 image if k6 is not installed locally. See [performance/README.md](performance/README.md) for the exact commands.

Prometheus scrapes the app containers, and Grafana renders a dashboard with:

- Request Rate
- Latency
- Blocked Requests
- Redis Usage
- Memory
- CPU
- API Usage

### Prometheus

- [docker/prometheus/prometheus.yml](docker/prometheus/prometheus.yml) defines scrape jobs for the app containers.

### Grafana

- [docker/grafana/provisioning/datasources/datasource.yml](docker/grafana/provisioning/datasources/datasource.yml) connects Grafana to Prometheus.
- [docker/grafana/provisioning/dashboards/dashboard.yml](docker/grafana/provisioning/dashboards/dashboard.yml) loads dashboards from disk.
- [docker/grafana/dashboards/gateway-dashboard.json](docker/grafana/dashboards/gateway-dashboard.json) defines the gateway overview dashboard.

Grafana is available on port `3001` with the default credentials `admin` / `admin123`.

### Metrics Meaning

- `gateway_http_requests_total` counts all requests by method, route, status, and instance.
- `gateway_http_request_latency_ms` measures request latency.
- `gateway_blocked_requests_total` counts rate-limit blocks and related guard failures.
- `gateway_cache_requests_total` records cache hits and misses.
- `gateway_redis_operations_total` tracks Redis command usage.
- `gateway_process_memory_bytes` exposes process memory usage.
- `gateway_process_cpu_percent` measures process CPU time as a percentage of one logical CPU over the sampling interval.

### Configuration Notes

- Prometheus scrapes `gateway`, `api1`, and `api2` on port `3000`.
- Grafana reads dashboard JSON files from the mounted provisioning directory.
- The dashboard is intentionally minimal and production-friendly so it can be expanded with service-specific panels later.

## Query Notes

Prometheus query examples:

- Request rate: `sum(rate(gateway_http_requests_total[5m])) by (method)`
- p95 latency: `histogram_quantile(0.95, sum(rate(gateway_http_request_latency_ms_bucket[5m])) by (le, route))`
- Blocked requests: `sum(rate(gateway_blocked_requests_total[5m])) by (reason)`
- Redis usage: `sum(rate(gateway_redis_operations_total[5m])) by (operation)`

## Health Check

`GET /health` and `GET /api/v1/health` return application and dependency status in the gateway envelope.

## Request Logging

Every request is logged centrally with these fields:

- IP
- Method
- URL
- Status
- Latency
- Response Time
- User
- Timestamp
- Request ID

Logs are written to the console, `logs/combined.log`, `logs/error.log`, and MongoDB.

Log APIs are available to admins:

- `GET /logs`
- `GET /logs/:id`

Filtering supports fields such as `level`, `type`, `method`, `status`, `user`, `ip`, `requestId`, `route`, `service`, `url`, `startDate`, `endDate`, `page`, and `limit`.

## Cache Layer

The gateway caches upstream GET responses in Redis using hashes so each cache entry keeps the body, headers, status code, and metadata together. Each entry has a TTL and is keyed by service, method, user identity, URL, and normalized query string.

Cache behavior:

- `X-Cache: HIT` when the response is served from Redis
- `X-Cache: MISS` when the gateway fetches from an upstream service
- `X-Cache-Key` exposes the cache key used for the request
- `X-Cache-TTL-Remaining` shows the remaining lifetime on cache hits

Mutating requests can invalidate cached GET entries for the same service and user scope.

## MongoDB Optimization

The app now uses targeted indexes on the hottest query paths:

- `User` uses a compound index on `{ role: 1, isActive: 1, createdAt: -1 }`
- `RefreshToken` uses a TTL index on `expiresAt`, plus a compound index on `{ user: 1, revokedAt: 1, createdAt: -1 }`
- `Log` uses a compound index on `{ service: 1, status: 1, timestamp: -1 }` and an additional user timeline index on `{ user: 1, timestamp: -1 }`

Index selection follows the rule of matching equality filters first, then sort fields, then broader access patterns used by admin reporting and gateway lookups. The TTL index is for automatic cleanup, unique indexes prevent duplicate identities and sessions, and compound indexes reduce document scans for multi-field queries.

Performance demo APIs:

- `GET /optimization/users`
- `GET /optimization/logs`

Both endpoints return `executionStats` from `explain()` for an indexed query and a less selective comparison query so you can see `executionTimeMillis`, `totalKeysExamined`, and `totalDocsExamined` side by side.

Query optimization in this project means choosing indexes that match actual query shape, sort order, and cardinality. Good index choices reduce collection scans, lower the number of examined documents, and keep admin/reporting queries predictable as data grows.

## Rate Limiting

The gateway uses Redis so rate limits are shared across replicas instead of resetting in process memory. Memory-based counters break when the gateway scales horizontally, restarts, or runs behind multiple instances. Redis gives every gateway instance a consistent, low-latency source of truth.

The limiter supports these algorithms through `RATE_LIMIT_ALGORITHM`:

- `fixed-window`
- `sliding-window`
- `token-bucket`

The default policy is `100` requests per minute, and each user gets an isolated limit key. Authenticated requests are keyed by JWT subject; anonymous requests fall back to the client IP.

Blocked requests return `429 Too Many Requests` and include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `Retry-After` headers.

## Gateway Routing

The gateway forwards requests from the versioned API prefix to backend services configured through environment variables.

- `POST /api/v1/auth/*` forwards to the auth service.
- `/api/v1/users/*` forwards to the user service and requires a valid JWT.
- `/api/v1/catalog/*` forwards to the catalog service.
- `/api/v1/orders/*` forwards to the order service and requires a valid JWT.
- `/api/v1/payments/*` forwards to the payment service and requires a valid JWT.
- `/catalog` is preserved as a legacy alias at the edge and redirects to `/api/v1/catalog`.

Protected routes validate the access token locally before the request is proxied upstream.

## File Guide

### Root files

- [package.json](package.json) defines project metadata, runtime dependencies, and scripts.
- [.env.example](.env.example) documents every environment variable the app expects.
- [.gitignore](.gitignore) excludes local and generated files from source control.
- [.dockerignore](.dockerignore) keeps the Docker build context small and clean.
- [Dockerfile](Dockerfile) builds the application image for production.
- [docker-compose.yml](docker-compose.yml) runs the app, MongoDB, Redis, and Nginx together.
- [package-lock.json](package-lock.json) pins the exact dependency graph produced by `npm install`.

### Nginx

- [docker/nginx/default.conf](docker/nginx/default.conf) proxies external traffic to the Node.js app, defines round-robin upstreams, and configures failover behavior.

### Application bootstrap

- [src/server.js](src/server.js) connects dependencies, starts the HTTP server, and handles shutdown.
- [src/app.js](src/app.js) creates and configures the Express application.

### Configuration

- [src/config/env.js](src/config/env.js) loads and validates environment variables.
- [src/config/logger.js](src/config/logger.js) provides the structured logger.
- [src/config/mongo.js](src/config/mongo.js) manages the MongoDB connection lifecycle.
- [src/config/redis.js](src/config/redis.js) manages the Redis connection lifecycle.

### Shared building blocks

- [src/common/errors/app-error.js](src/common/errors/app-error.js) defines the application error type.
- [src/common/errors/error-handler.js](src/common/errors/error-handler.js) normalizes errors into API responses.
- [src/common/errors/not-found.js](src/common/errors/not-found.js) returns a consistent 404 error.
- [src/common/middleware/request-id.js](src/common/middleware/request-id.js) attaches a correlation id to each request.
- [src/common/security/jwt.js](src/common/security/jwt.js) exposes JWT signing and verification helpers.

### Logging

- [src/modules/logging/models/log.model.js](src/modules/logging/models/log.model.js) stores structured request log documents in MongoDB.
- [src/modules/logging/services/log.service.js](src/modules/logging/services/log.service.js) writes and queries log records.
- [src/modules/logging/middleware/request-logger.middleware.js](src/modules/logging/middleware/request-logger.middleware.js) captures request metadata with Morgan and persists it.
- [src/modules/logging/controllers/log.controller.js](src/modules/logging/controllers/log.controller.js) exposes log list and detail endpoints.
- [src/modules/logging/routes/log.routes.js](src/modules/logging/routes/log.routes.js) protects and validates the log APIs.

### Gateway

- [src/gateway/config/service-registry.js](src/gateway/config/service-registry.js) declares the upstream services the gateway can route to.
- [src/gateway/middleware/jwt-validation.middleware.js](src/gateway/middleware/jwt-validation.middleware.js) validates access tokens on protected routes.
- [src/gateway/middleware/rate-limiter.middleware.js](src/gateway/middleware/rate-limiter.middleware.js) implements the Redis-backed rate-limit hook.
- [src/gateway/middleware/cache.middleware.js](src/gateway/middleware/cache.middleware.js) adds the Redis-backed cache middleware for GET requests.
- [src/gateway/cache/cache.service.js](src/gateway/cache/cache.service.js) stores, reads, and invalidates Redis hash cache entries.
- [src/gateway/cache/cache-key.service.js](src/gateway/cache/cache-key.service.js) builds normalized cache keys.
- [src/gateway/rate-limit/rate-limit.service.js](src/gateway/rate-limit/rate-limit.service.js) resolves the strategy and builds per-user Redis keys.

### MongoDB Optimization

- [src/modules/optimization/services/mongo-optimization.service.js](src/modules/optimization/services/mongo-optimization.service.js) compares indexed and non-indexed query plans.
- [src/modules/optimization/controllers/mongo-optimization.controller.js](src/modules/optimization/controllers/mongo-optimization.controller.js) exposes the performance demo APIs.
- [src/modules/optimization/routes/mongo-optimization.routes.js](src/modules/optimization/routes/mongo-optimization.routes.js) protects the optimization endpoints for admin users.
- [src/gateway/rate-limit/rate-limit.factory.js](src/gateway/rate-limit/rate-limit.factory.js) selects the configured algorithm.
- [src/gateway/rate-limit/strategies/fixed-window.strategy.js](src/gateway/rate-limit/strategies/fixed-window.strategy.js) implements the fixed-window algorithm.
- [src/gateway/rate-limit/strategies/sliding-window.strategy.js](src/gateway/rate-limit/strategies/sliding-window.strategy.js) implements the sliding-window algorithm.
- [src/gateway/rate-limit/strategies/token-bucket.strategy.js](src/gateway/rate-limit/strategies/token-bucket.strategy.js) implements the token-bucket algorithm.
- [src/gateway/middleware/proxy.middleware.js](src/gateway/middleware/proxy.middleware.js) forwards requests upstream and formats successful JSON responses.
- [src/gateway/routes/gateway.routes.js](src/gateway/routes/gateway.routes.js) assembles the gateway middleware pipeline.

### Modules

- [src/modules/health/health.controller.js](src/modules/health/health.controller.js) handles health requests.
- [src/modules/health/health.routes.js](src/modules/health/health.routes.js) defines the health endpoints.
- [src/modules/health/health.service.js](src/modules/health/health.service.js) computes dependency and uptime status.

### Authentication module

- [src/modules/auth/models/user.model.js](src/modules/auth/models/user.model.js) defines the user document shape.
- [src/modules/auth/models/refresh-token.model.js](src/modules/auth/models/refresh-token.model.js) stores hashed refresh-token sessions.
- [src/modules/auth/services/auth.service.js](src/modules/auth/services/auth.service.js) handles register, login, refresh, logout, and current-user logic.
- [src/modules/auth/controllers/auth.controller.js](src/modules/auth/controllers/auth.controller.js) translates HTTP requests into auth service calls.
- [src/modules/auth/routes/auth.routes.js](src/modules/auth/routes/auth.routes.js) remains available as supporting auth module code.
- [src/modules/auth/middlewares/auth.middleware.js](src/modules/auth/middlewares/auth.middleware.js) remains available for module-level auth flows.
- [src/modules/auth/validators/auth.validator.js](src/modules/auth/validators/auth.validator.js) validates register, login, and refresh payloads.

### Routing

- [src/routes/index.js](src/routes/index.js) mounts the health, gateway, and log routes.

## Notes

- JWT support is included through shared utilities and environment configuration so later auth phases can plug in cleanly.
- The structure is intentionally modular so new microservices or bounded contexts can be added under `src/modules/` without changing the bootstrapping pattern.
- The logging module uses Winston for application transports and Morgan for HTTP request capture.

Phase 4 live request telemetry uses Redis Pub/Sub and a dedicated Socket.IO relay. See [Nexus setup and verification](frontend/README.md#phase-4-live-telemetry).


## Made by 
Nityam Pal
