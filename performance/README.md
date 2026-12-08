# Performance Testing

This repository uses k6 scripts to measure gateway behavior under increasing virtual-user load.

## What Is Measured

- Latency
- Throughput
- Error rate
- Blocked requests

Blocked requests are counted when the gateway returns `429 Too Many Requests`.

## Scripts

- [100 users](k6/100-users.mjs)
- [500 users](k6/500-users.mjs)
- [1000 users](k6/1000-users.mjs)
- [5000 users](k6/5000-users.mjs)

## Recommended Target

The default target is `http://host.docker.internal:80/api/v1/catalog` when running k6 in Docker on Windows, which reaches the gateway published by your local compose stack.

Override the defaults with environment variables if needed:

- `BASE_URL` - set this to `http://localhost:80` if you run k6 directly on the host, or to a different published gateway URL if needed
- `TARGET_PATH`
- `DURATION`
- `PAUSE_SECONDS`

The k6 harness also sends a per-virtual-user `X-Load-Test-ID` header so gateway rate limiting stays meaningful under a shared client IP.

## Run With Docker

The local machine in this workspace does not have `k6` installed, so the scripts are intended to run through the official container image.

```powershell
docker run --rm -i -v "${PWD}:/workspace" -w /workspace grafana/k6:0.57.0 run performance/k6/100-users.mjs
docker run --rm -i -v "${PWD}:/workspace" -w /workspace grafana/k6:0.57.0 run performance/k6/500-users.mjs
docker run --rm -i -v "${PWD}:/workspace" -w /workspace grafana/k6:0.57.0 run performance/k6/1000-users.mjs
docker run --rm -i -v "${PWD}:/workspace" -w /workspace grafana/k6:0.57.0 run performance/k6/5000-users.mjs
```

If PowerShell variable expansion does not resolve in your shell, replace `${PWD}` with the full workspace path.

If your gateway is published on a different host port, pass `-e BASE_URL=http://host.docker.internal:<port>` to the container.

## Generated Reports

Each run writes markdown and JSON summaries into `reports/` from inside the k6 container, which maps to `performance/reports/` in the repository.

The template file [load-test-report.md](reports/load-test-report.md) documents the expected output shape.

## Phase 9 telemetry overhead regression

Use a dedicated local Compose project with no other gateway deployment running. The [Nexus CI workflow](../.github/workflows/nexus.yml) records three runs with telemetry off and three with telemetry on. It alternates their order, preserves the services, resource limits, and identical warmed Catalog workload, and disables the quota only for the benchmark environment. The throughput measurement uses a fixed workload of eight virtual users.

For each round, recreate only `gateway`, `api1` and `api2` with `TELEMETRY_ENABLED=false` or `true`, with `TELEMETRY_SAMPLE_RATE=1` in both modes. Wait for healthy gateways before each k6 run. Create a writable `benchmark-results` directory. For example, after selecting and starting the off mode:

```bash
docker compose -f docker-compose.yml -f docker-compose.performance.yml run --rm --no-deps -T \
  -e NEXUS_BENCH_MODE=off -e NEXUS_BENCH_ROUND=1 k6-regression
```

Repeat in both modes for rounds 1, 2 and 3. Run `node performance/compare-telemetry.js benchmark-results` to write the median P95, P99, response error rate, throughput, and the delta between modes. The k6 test enforces P95 below 200 ms and errors below 1%. The comparison fails when the P95 increase exceeds the larger of 5 ms and 25%. Thresholds are initial regression budgets for this workload.

`node performance/in-process-telemetry.js` measures the gateway HTTP pipeline with an in-process upstream, MongoDB and Redis substitute. It reports median P95 across five alternating runs per mode, with 200 timed requests per run. This isolates instrumentation in the current process and leaves network, Redis relay performance, and actual database latency to the Compose/k6 test.
