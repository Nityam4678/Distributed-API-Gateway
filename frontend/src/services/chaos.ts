import type { NodeId } from "../types/telemetry"

export const scenarios = {
  "gateway-offline": { label: "Gateway unavailable", targets: ["gateway", "api1", "api2"], description: "Return HTTP 503 from one gateway data plane." },
  "catalog-offline": { label: "Catalog unavailable", targets: ["catalog"], description: "Return HTTP 503 from Catalog, including its health endpoint." },
  "catalog-latency": { label: "Upstream latency", targets: ["catalog"], description: "Add 1,800 ms to Catalog application responses." },
  "redis-disconnect": { label: "Redis connectivity", targets: ["redis"], description: "Cut API1’s connections to Redis." },
  "catalog-errors": { label: "Upstream errors", targets: ["catalog"], description: "Return HTTP 500 on every third application request reaching Catalog." },
  "mongo-disconnect": { label: "MongoDB connectivity", targets: ["mongodb"], description: "Cut API1’s connections to MongoDB in the standalone test stack." },
} satisfies Record<string, { label: string; targets: NodeId[]; description: string }>

export type Scenario = keyof typeof scenarios
export type Selection = { scenario: Scenario; target: NodeId; seconds: number }
export type Phase = "before" | "during" | "after"
export type Measurement = { requests: number; errors: number; errorRate: number | null; p95Ms: number | null;
  gatewayResponses: Record<"gateway" | "api1" | "api2", number>; unknownGateway: number; healthyChecks: number; healthChecks: number }
export type Experiment = { id: string; config: Selection; stage: Phase | "completed" | "cancelled" | "failed"; reason: string | null;
  canCancel?: boolean;
  createdAt: number; startedAt: number | null; expiresAt: number | null; endedAt: number | null; finishedAt: number | null; recoveryMs: number | null;
  measurements: Partial<Record<Phase, Measurement>>; audit: { action: string; actor: string; at: number }[] }
export type ChaosConfig = { enabled: false } | { enabled: true; mongo: boolean; scenarios: Partial<Record<Scenario, NodeId[]>>; minSeconds: number; maxSeconds: number }

export async function chaosRequest<T>(path: string, token: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const prefix = import.meta.env.VITE_GATEWAY_API_PREFIX || "/api/v1"
  const url = new URL(prefix + "/observability/chaos/" + path, window.location.origin)
  if (url.origin !== window.location.origin) throw new Error("Use the gateway’s own origin for the chaos coordinator.")
  const timeout = AbortSignal.timeout(6500)
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: "Bearer " + token },
    credentials: "omit", cache: "no-store", redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.success) throw new Error(result?.message || "The chaos coordinator did not respond.")
  return result.data as T
}
