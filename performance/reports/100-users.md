# Gateway Performance Test Report

Scenario: 100-users
Virtual Users: 100
Duration: 1m
Target: http://host.docker.internal:80/api/v1/catalog

## Throughput

| Metric | Value |
| --- | ---: |
| Throughput (requests/sec) | 552.57 |
| Total Requests | 33215 |

## Latency

| Metric | Value |
| --- | ---: |
| Average | 79.92 ms |
| Median | 5.83 ms |
| Min | 1.23 ms |
| Max | 30079.32 ms |
| P90 | 17.33 ms |
| P95 | 22.25 ms |
| P99 | 0.00 ms |

## Request Statistics

| Metric | Value |
| --- | ---: |
| Successful Requests | 0 |
| Blocked Requests (429) | 24582 |
| Client Errors (4xx except 429) | 0 |
| Server Errors (5xx) | 8633 |
| Total Requests | 33215 |

## Error Rate

- Success Rate: 0.00%
- Error Rate: 25.99%

## Rate Limiter Effectiveness

- Blocked Requests / Total Requests: 74.01%
- Blocked Requests (429): 24582

## Recommendations

- The rate limiter is actively protecting the gateway. Review whether the limit is too strict if blocked traffic is expected.
- Investigate server-side latency and upstream dependency health because 5xx responses were observed.
- No client errors were observed outside 429 responses.