import type { Environment, RequestEntry, Service, Snapshot, TimeRange } from "../types/telemetry"

export const services: Service[] = [
  { name: "Catalog", prefix: "/catalog", port: 4003, jwt: false, limited: true, bundled: true },
  { name: "Auth", prefix: "/auth", port: 4001, jwt: false, limited: false, bundled: false },
  { name: "Users", prefix: "/users", port: 4002, jwt: true, limited: true, bundled: false },
  { name: "Orders", prefix: "/orders", port: 4004, jwt: true, limited: true, bundled: false },
  { name: "Payments", prefix: "/payments", port: 4005, jwt: true, limited: true, bundled: false },
]
export const instances = ["gateway", "api1", "api2"]
export const environments: Environment[] = ["Production", "Staging", "Development"]
const baseline = { Production: 1248, Staging: 416, Development: 82 }
const hours = { "1h": 1, "6h": 6, "24h": 24 }

function clock(minutes: number) {
  const rounded = (Math.round(minutes) + 1440) % 1440
  return [Math.floor(rounded / 60), rounded % 60].map((n) => String(n).padStart(2, "0")).join(":")
}

export function demoSnapshot(environment: Environment, range: TimeRange): Snapshot {
  const scale = baseline[environment]
  const span = hours[range]
  const samples = Array.from({ length: 49 }, (_, i) => {
    const wave = Math.sin(i * 0.51 + span) * 0.08 + Math.cos(i * 1.16) * 0.055
    const surge = Math.exp(-Math.pow((i - 31) / 7, 2)) * 0.25
    return {
      time: clock(840 - ((48 - i) * span * 60) / 48),
      rate: Math.round(scale * (0.63 + i * 0.004 + wave + surge)),
      latency: Math.round(18 + span / 4 + scale / 130 + 5 * Math.sin(i * 0.65)),
      hit: +(94 + 2 * Math.cos(i * 0.45)).toFixed(1),
      error: +(0.08 + span * 0.002 + scale / 50000 + 0.032 * Math.sin(i * 0.51)).toFixed(2),
    }
  })
  const requests: RequestEntry[] = Array.from({ length: 15 }, (_, i) => {
    const service = services[i % services.length]
    const status = i % 9 === 3 ? 429 : i % 11 === 8 ? 503 : 200
    return {
      id: "nx-" + (0x8c75b2 - i * 391 - scale).toString(16),
      time: clock(840 - i * 2) + ":12",
      method: i % 5 === 1 ? "POST" : "GET",
      path: "/api/v1" + service.prefix + (i % 5 === 1 ? "/login" : ""),
      status,
      duration: 9 + ((scale + i * 13) % 54),
      instance: instances[i % 3],
      message:
        status === 429
          ? "Rate limit reached"
          : status === 503
            ? "Upstream unavailable"
            : "Request completed",
    }
  })
  const last = samples[samples.length - 1]
  const latencies = samples.map((s) => s.latency).sort((a, b) => a - b)
  const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1]
  return { samples, requests, rate: last.rate, p95, hit: last.hit, error: last.error }
}
