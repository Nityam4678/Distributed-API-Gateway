# Distributed API Gateway

Production-grade API Gateway built with Node.js, Express.js, MongoDB, Redis, JWT, Docker, and Nginx.

## Phase 1 Scope

This repository now behaves as a production-style gateway edge layer:

- JWT validation before forwarding protected requests
- Request logging through structured HTTP logging
- Centralized request logging with Morgan, Winston, console/file/MongoDB storage, and filtered log APIs
- Redis-backed distributed rate limiter with fixed window, sliding window, and token bucket strategies
- Redis cache layer for GET responses using hash storage, TTL, cache hit/miss reporting, and invalidation hooks
- API routing to backend services
- Response formatting for gateway responses and proxied JSON payloads
- Global error handling
- Health check API
- Dockerfile
- docker-compose.yml
- Nginx reverse proxy config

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

- [docker/nginx/default.conf](docker/nginx/default.conf) proxies external traffic to the Node.js app.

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