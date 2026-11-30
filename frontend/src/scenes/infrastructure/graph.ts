import { services } from "../../services/demo"
import type { Environment } from "../../types/telemetry"

export type NodeId =
  | "clients" | "nginx" | "gateway" | "api1" | "api2" | "redis" | "mongodb"
  | "catalog" | "auth" | "users" | "orders" | "payments" | "prometheus" | "grafana"
export const layers = ["Ingress", "Gateways", "Storage", "Upstreams", "Monitoring"] as const
type Layer = (typeof layers)[number]
export type Status = "Configured" | "Deployed" | "Unavailable" | "Unknown"
export type Source = "demo" | "configuration"
export type Quality = "Economy" | "Balanced" | "High"
export type View = "Perspective" | "Isometric" | "Top"
export type Position = [number, number, number]
export type ComponentNode = {
  id: NodeId
  name: string
  instance: string
  layer: Layer
  color: string
  position: Position
  port?: number
  origin: "Compose" | "Registry" | "External"
  description: string
}

function component(
  id: NodeId,
  name: string,
  instance: string,
  layer: Layer,
  color: string,
  x: number,
  z: number,
  description: string,
  origin: ComponentNode["origin"] = "Compose",
  port?: number,
): ComponentNode {
  return { id, name, instance, layer, color, position: [x, 0, z], description, origin, port }
}

const gatewayInstances = [
  ["gateway", "Gateway", "#00d9ff"],
  ["api1", "API1", "#57aeff"],
  ["api2", "API2", "#879aff"],
] as const
const upstreams = [
  ["catalog", "Catalog service", "catalog-service", "#42c8ff"],
  ["auth", "Auth service", "auth-service", "#b496ff"],
  ["users", "User service", "user-service", "#81a7ff"],
  ["orders", "Order service", "order-service", "#e9b45b"],
  ["payments", "Payment service", "payment-service", "#ea8cc6"],
] as const

// Topology of the base Docker Compose deployment and the routes in gateway/config/service-registry.js.
export const components: ComponentNode[] = [
  component("clients", "API clients", "External clients", "Ingress", "#81d8fd", -9, 2.9,
    "External callers enter the cluster through Nginx.", "External"),
  component("nginx", "Nginx", "nginx", "Ingress", "#38d9af", -6, .95,
    "Round-robin ingress across three Express gateway instances.", "Compose", 80),
  ...gatewayInstances.map(([id, name, color], index) => component(
    id, name, id, "Gateways", color, -2, (index - 1) * 3.7,
    "Validates protected routes, applies rate limits and caching, and proxies upstream requests.", "Compose", 3000,
  )),
  component("redis", "Redis cache", "redis", "Storage", "#b088ff", 2, 4.8,
    "Response cache and atomic rate-limit state shared by the gateway instances.", "Compose", 6379),
  component("mongodb", "MongoDB", "mongodb", "Storage", "#44d99b", 5.6, 5.3,
    "Persists request logs and application records in the default standalone deployment.", "Compose", 27017),
  ...upstreams.map(([id, name, instance, color], index) => {
    const service = services.find((service) => service.prefix === "/" + id)!
    return component(
      id, name, instance, "Upstreams", color, 7.8, (index - 2) * 2.4,
      [
        "/api/v1" + service.prefix,
        service.jwt ? "JWT required" : "Public route",
        service.limited ? "Rate limited" : "Limiter bypassed",
      ].join(" · "),
      service.bundled ? "Compose" : "Registry",
      service.port,
    )
  }),
  component("prometheus", "Prometheus", "prometheus", "Monitoring", "#ff986e", -4.7, -5.6,
    "Scrapes /metrics on gateway, api1 and api2 every 15 seconds.", "Compose", 9090),
  component("grafana", "Grafana", "grafana", "Monitoring", "#ffcb6b", -8.5, -5.4,
    "Queries Prometheus for the gateway dashboards. The Compose deployment publishes Grafana on host port 3001.", "Compose", 3000),
]
export const byId = Object.fromEntries(components.map((node) => [node.id, node])) as Record<NodeId, ComponentNode>

export type Edge = {
  id: string
  from: NodeId
  to: NodeId
  kind: "Ingress" | "Upstream" | "Storage" | "Monitoring"
}
function edge(from: NodeId, to: NodeId, kind: Edge["kind"]): Edge {
  return { from, to, kind, id: from + "~" + to }
}

export const edges: Edge[] = [
  edge("clients", "nginx", "Ingress"),
  edge("grafana", "prometheus", "Monitoring"),
  // Ingress and metrics links follow docker/nginx/default.conf and docker/prometheus/prometheus.yml.
  ...gatewayInstances.flatMap(([id]) => [
    edge("nginx", id, "Ingress"),
    edge("prometheus", id, "Monitoring"),
    edge(id, "redis", "Storage"),
    edge(id, "mongodb", "Storage"),
    ...upstreams.map(([target]) => edge(id, target, "Upstream")),
  ]),
]

export function neighbors(id: NodeId) {
  return edges.filter(({ from, to }) => from === id || to === id)
    .map(({ from, to }) => byId[from === id ? to : from])
}

export function statusOf(node: ComponentNode, source: Source): Status {
  if (node.origin === "Registry") return "Configured"
  if (source === "configuration" || node.origin === "External" || node.id === "grafana") return "Unknown"
  return node.id === "api2" ? "Unavailable" : "Deployed"
}

export const statusColors: Record<Status, string> = {
  Configured: "#b89dff",
  Deployed: "#49d3b1",
  Unavailable: "#ff8385",
  Unknown: "#a2b2c8",
}

export function metricsFor(node: ComponentNode, source: Source, environment: Environment) {
  if (statusOf(node, source) !== "Deployed") return null
  const index = components.indexOf(node) + 1
  const scale = { Development: .12, Staging: .46, Production: 1 }[environment]
  const http = node.layer === "Gateways" || node.layer === "Ingress" || node.layer === "Upstreams"
  return {
    requests: http ? Math.round((1700 + index * 419) * scale) : null,
    latency: http ? Math.round(7 + index * 1.6 * scale) : null,
    cpu: Math.round((12 + index * 2.8) * scale),
    memory: Math.round(72 + index * 16 * scale),
  }
}

export const budgets = {
  Economy: { packets: 16, dpr: 1 },
  Balanced: { packets: 40, dpr: 1.5 },
  High: { packets: 80, dpr: 2 },
}
export type GraphProps = {
  nodes: ComponentNode[]
  links: Edge[]
  selected: NodeId | null
  select: (id: NodeId) => void
  source: Source
  labels: boolean
}
