export type TimeRange = "1h" | "6h" | "24h"
export type Tone = "cyan" | "violet" | "green" | "amber" | "red"
export type Metric = number | null
export type Status = "healthy" | "degraded" | "offline" | "undeployed" | "unknown"
export type NodeId =
  | "clients" | "nginx" | "gateway" | "api1" | "api2" | "redis" | "mongodb"
  | "catalog" | "auth" | "users" | "orders" | "payments" | "prometheus" | "grafana"
export type Edge = {
  id: string
  from: NodeId
  to: NodeId
  kind: "Ingress" | "Upstream" | "Storage" | "Monitoring"
}
export type Source = {
  state: "available" | "no-samples" | "unavailable"
  observedAt: string | null
  partial?: boolean
}
export type Sample = { time: number; rate: Metric; success: Metric; p50: Metric; p95: Metric; p99: Metric; hit: Metric; error: Metric; blockedRate: Metric }
export type RequestEntry = {
  id: string
  time: string
  method: string
  path: string
  status: number
  duration: Metric
  instance: NodeId | null
  service: NodeId
  cacheHit: boolean
  upstreamAttempted: boolean
}
export type Service = {
  id: NodeId
  prefix: string
  requiresAuth: boolean
  rateLimited: boolean
  bundled: boolean
  status: Status
}
export type Metrics = Omit<Sample, "time"> & {
  cacheHits: Metric
  cacheMisses: Metric
  allowedCount: Metric
  requests: Metric
  blockedCount: Metric
  cacheLookups: Metric
  redisOperations: Metric
  redisErrors: Metric
}
export type InstanceMetrics = {
  id: NodeId
  up: boolean | null
  rate: Metric
  requests: Metric
  latency: Metric
  cpu: Metric
  memoryBytes: Metric
  trafficShare: Metric
  error: Metric
}
export type NodeStatus = { id: NodeId; instance: string; origin: "deployment" | "registry" | "external"; status: Status }
export type TopologyNode = NodeStatus & { metrics: InstanceMetrics | null }
export type Summary = { source: Source; range: TimeRange; metrics: Metrics; instances: InstanceMetrics[] }
export type Series = { range: TimeRange; source: Source; points: Sample[]; step: number }
export type BlockedService = { id: NodeId; count: Metric }
export type ObservabilityEndpoints = {
  overview: Summary
  metrics: Summary
  traffic: { source: Source; logSource: Source; events: RequestEntry[]; metrics: Partial<Metrics> | null }
  services: { services: Service[]; observedAt: string }
  topology: { nodes: TopologyNode[]; edges: Edge[]; source: Source; observedAt: string; profile: string }
  health: { nodes: NodeStatus[]; observedAt: string; profile: string }
  instances: { instances: TopologyNode[]; source: Source; observedAt: string }
  cache: { source: Source; metrics: Pick<Metrics, "hit" | "cacheLookups" | "redisOperations" | "redisErrors" | "cacheHits" | "cacheMisses">;
    policy: { enabled: boolean; ttlSeconds: number; invalidation: boolean } }
  "rate-limits": { source: Source; metrics: Pick<Metrics, "blockedCount" | "blockedRate" | "allowedCount">; blockedByService: BlockedService[];
    blockedReasons: { reason: "rate_limit" | "limiter_unavailable"; count: Metric }[];
    policy: { enabled: boolean; algorithm: string; limit: number; windowMs: number } }
  timeseries: Series
  requests: RecordsPage
  logs: RecordsPage
  requestTrace: { events: import("./liveTelemetry").RequestTelemetryEvent[] }
  "cache/ttl": { available: boolean; sampled?: number; expiring?: number; persistent?: number; expired?: number; min?: Metric; max?: Metric }
  database: { mode: "standalone" | "replica" | "sharded" | null;
    replica: { members: number; primary: number; secondary: number; healthy: number } | null;
    sharding: { shards: number } | null }
  "database/compare": { collection: string; filter: Record<string, string | boolean | number>; planner: ExplainStats | null; scan: ExplainStats | null; limit: number }
}
export type DashboardRecord = {
  id: string; traceId: string | null; requestId: string | null; time: string | null; method: string | null
  route: string; service: NodeId | null; instance: NodeId | null; status: Metric; duration: Metric
  cacheStatus: "hit" | "miss" | "error" | "bypass" | null; level: string | null
}
export type RecordsPage = { items: DashboardRecord[]; total: number; page: number; pages: number; limit: number }
export type ExplainStats = { executionTimeMillis: Metric; nReturned: Metric; totalKeysExamined: Metric;
  totalDocsExamined: Metric; stage: string | null; indexName: string | null }
