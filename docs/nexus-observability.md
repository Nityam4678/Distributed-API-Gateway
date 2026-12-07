# Nexus architecture and observability API

In Docker Compose, Nginx fronts three gateway instances named gateway, api1 and api2. They apply service registry routing, gateway JWT checks where required, rate limiting, and response caching. The included Catalog upstream serves its own health endpoint. Other registry entries may require separate deployments. Registry entries establish configuration, while runtime probes establish availability.

The gateway metrics endpoint is scraped by Prometheus. Grafana reads Prometheus. MongoDB retains gateway request records. Redis backs caching, distributed rate limits, and the Pub/Sub transport used by the telemetry relay. The Socket.IO relay provides sampled, best-effort request events to authenticated monitoring users. An unobserved stage or Nginx retry is not evidence of a real request hop.

## Read-only API

Under `/api/v1/observability`, `/health` reads service and dependency health, `/metrics` provides gateway-wide requests, latency and errors, `/instances` reports observed gateway traffic, `/timeseries` returns sampled trends, `/traffic` provides recent normalized request records, `/rate-limits` exposes decision counters, and `/cache` includes hit ratio and Redis activity. Monitoring endpoints require a gateway monitoring administrator. Historical records can be incomplete.

## Rate limiting

Fixed Window, Sliding Window and Token Bucket are available gateway policies. A quota block can return HTTP 429. An upstream may also return 429, so request traces are needed to distinguish a specific response. A missing Redis dependency can prevent a rate-limit decision and has a separate counter. Allowed counts, quota blocks and policy settings are measured or configured separately.

## Redis cache

The response cache is used on eligible GET requests. A hit returns from Redis; a miss can invoke the upstream. Cache TTL and invalidation are configurable. Successful write requests may invalidate related cached entries. A higher cache hit ratio alone does not prove lower request latency. Compare equivalent routes and workloads while observing cache outcomes, upstream spans and latency.

## Load tests and incidents

The checked-in k6 reports describe historical runs. They are separate from a monitoring account’s live Traffic Laboratory history. Error-rate comparisons use the recorded run’s error definition and separate HTTP 429 counts. Controlled Chaos Laboratory experiments are explicit tests, not production incident reports. Only checked-in operator-authored incident reports under `docs/incidents` represent actual incident documentation.
