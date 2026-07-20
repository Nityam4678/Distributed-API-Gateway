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