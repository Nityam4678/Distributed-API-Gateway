# Gateway Performance Test Report

Scenario: 1000-users
Virtual Users: 1000
Duration: 1m
Target: http://host.docker.internal:80/api/v1/catalog

## Throughput

| Metric | Value |
| --- | ---: |
| Throughput (requests/sec) | 1072.40 |
| Total Requests | 65845 |

## Latency

| Metric | Value |
| --- | ---: |
| Average | 813.66 ms |
| Median | 202.43 ms |
| Min | 1.80 ms |
| Max | 29238.59 ms |
| P90 | 347.07 ms |
| P95 | 481.59 ms |
| P99 | 0.00 ms |

## Request Statistics

| Metric | Value |
| --- | ---: |
| Successful Requests | 51906 |
| Blocked Requests (429) | 0 |
| Client Errors (4xx except 429) | 0 |
| Server Errors (5xx) | 13939 |
| Total Requests | 65845 |

## Error Rate

- Success Rate: 78.83%
- Error Rate: 21.17%

## Rate Limiter Effectiveness

- Blocked Requests / Total Requests: 0.00%
- Blocked Requests (429): 0

## Recommendations

- The rate limiter did not trigger. Increase load or lower the threshold if you want to validate blocked-request behavior.
- Investigate server-side latency and upstream dependency health because 5xx responses were observed.
- No client errors were observed outside 429 responses.