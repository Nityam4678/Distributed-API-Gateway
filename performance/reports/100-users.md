# Gateway Performance Test Report

Scenario: 100-users
Virtual Users: 100
Duration: 1m
Target: http://host.docker.internal:80/api/v1/catalog

## Throughput

| Metric | Value |
| --- | ---: |
| Throughput (requests/sec) | 829.82 |
| Total Requests | 49876 |

## Latency

| Metric | Value |
| --- | ---: |
| Average | 19.62 ms |
| Median | 15.30 ms |
| Min | 2.57 ms |
| Max | 752.25 ms |
| P90 | 33.60 ms |
| P95 | 44.40 ms |
| P99 | 0.00 ms |

## Request Statistics

| Metric | Value |
| --- | ---: |
| Successful Requests | 10000 |
| Blocked Requests (429) | 39876 |
| Client Errors (4xx except 429) | 0 |
| Server Errors (5xx) | 0 |
| Total Requests | 49876 |

## Error Rate

- Success Rate: 20.05%
- Error Rate: 0.00%

## Rate Limiter Effectiveness

- Blocked Requests / Total Requests: 79.95%
- Blocked Requests (429): 39876

## Recommendations

- The rate limiter is actively protecting the gateway. Review whether the limit is too strict if blocked traffic is expected.
- No server errors were observed. Keep monitoring upstream health as concurrency increases.
- No client errors were observed outside 429 responses.