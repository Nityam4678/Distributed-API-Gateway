# Gateway Performance Test Report Template

This folder is populated by k6 `handleSummary()` output after each run.

Use the generated scenario reports for the final measurements:

- `performance/reports/100-users.md`
- `performance/reports/500-users.md`
- `performance/reports/1000-users.md`
- `performance/reports/5000-users.md`

## Report Fields

Each scenario report captures:

- Scenario
- Virtual Users
- Duration
- Throughput
- Total Requests
- Latency percentiles
- Successful Requests
- Blocked Requests (429)
- Client Errors (4xx except 429)
- Server Errors (5xx)
- Success Rate
- Error Rate
- Rate Limiter Effectiveness
- Recommendations

## Recommended Run Sequence

1. Run the 100-user scenario.
2. Run the 500-user scenario.
3. Run the 1000-user scenario.
4. Run the 5000-user scenario.
5. Compare the generated markdown summaries and JSON exports.

## Suggested Inputs

- `BASE_URL`: gateway URL under test.
- `TARGET_PATH`: route to stress, defaults to `/api/v1/catalog`.
- `DURATION`: test duration, defaults to `1m`.
- `PAUSE_SECONDS`: per-iteration delay, defaults to `0.1`.

## Interpretation

- Lower latency is better.
- Higher throughput is better.
- Lower error rate is better.
- Lower blocked-request count means the rate limiter was less frequently exceeded.