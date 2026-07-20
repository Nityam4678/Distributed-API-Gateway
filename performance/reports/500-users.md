# Gateway Performance Test Report

Scenario: 500-users
Virtual Users: 500
Duration: 1m
Target: http://host.docker.internal:80/api/v1/catalog

## Throughput

| Metric | Value |
| --- | ---: |
| Throughput (requests/sec) | 1083.47 |
| Total Requests | 65401 |

## Latency

| Metric | Value |
| --- | ---: |
| Average | 358.07 ms |
| Median | 247.69 ms |
| Min | 4.28 ms |
| Max | 21449.92 ms |
| P90 | 570.39 ms |
| P95 | 678.55 ms |
| P99 | 0.00 ms |

## Request Statistics

| Metric | Value |
| --- | ---: |
| Successful Requests | 48328 |
| Blocked Requests (429) | 17073 |
| Client Errors (4xx except 429) | 0 |
| Server Errors (5xx) | 0 |
| Total Requests | 65401 |

## Error Rate

- Success Rate: 73.89%
- Error Rate: 0.00%

## Rate Limiter Effectiveness

- Blocked Requests / Total Requests: 26.11%
- Blocked Requests (429): 17073

## Recommendations

- The rate limiter is actively protecting the gateway. Review whether the limit is too strict if blocked traffic is expected.
- No server errors were observed. Keep monitoring upstream health as concurrency increases.
- No client errors were observed outside 429 responses.