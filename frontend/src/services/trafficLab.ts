export type TestConfig = { route: string; vus: number; duration: number; ramp: number; intervalMs: number; maxRps: number }
export type Metrics = {
  requests: number | null; rps: number | null; errorRate: number | null; blocked: number | null
  latency: { p50: number | null; p95: number | null; p99: number | null }
}
export type LiveMetrics = Metrics & {
  vus: number | null
  instances: Record<"gateway" | "api1" | "api2" | "unobserved", number> | null
  cache: { hits: number; misses: number; errors: number; hitRatio: number | null } | null
}
export type Job = {
  id: string; state: "queued" | "running" | "completed" | "cancelled" | "failed"; config: TestConfig
  createdAt: number; startedAt: number | null; finishedAt: number | null; message?: string | null
  result?: Metrics | null; live: LiveMetrics | null
}
export type LabRoute = { id: string; path: string; methods: string[]; query: Record<string, number>; load: boolean; auth: boolean }
export type Report = { id: string; label: string; config: { vus: number }; result: Metrics }
export type LabConfig = { enabled: false } | {
  enabled: true; expanded: boolean; limits: { vus: number; duration: number; intervalMs: number; maxRps: number }
  presets: number[]; routes: LabRoute[]; reports: Report[]
}
export type PlaygroundResponse = {
  status: number; latencyMs: number; requestId: string | null; traceId: string | null; headers: Record<string, string>; body: string; truncated: boolean
}

export class LabError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function labRequest<T>(path: string, token: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const prefix = import.meta.env.VITE_GATEWAY_API_PREFIX || "/api/v1"
  const url = new URL(prefix + "/observability/traffic-lab/" + path, window.location.origin)
  if (url.origin !== window.location.origin) throw new LabError(0, "The Traffic Laboratory must use the same gateway origin.")
  const timeout = AbortSignal.timeout(8500)
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: "Bearer " + token },
    cache: "no-store", credentials: "omit", redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.success) throw new LabError(response.status, data?.message || "The Traffic Laboratory endpoint is unavailable.")
  return data.data as T
}

export const pending = (job: Job) => job.state === "queued" || job.state === "running"
export const labError = (error: unknown) => error instanceof LabError ? error.message : "Unable to reach the Traffic Laboratory."
