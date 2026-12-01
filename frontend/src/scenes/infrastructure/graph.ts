import type { Edge, NodeId, Status, TopologyNode } from "../../types/telemetry"
export type { Edge, NodeId } from "../../types/telemetry"

export const layers = ["Ingress", "Gateways", "Storage", "Upstreams", "Monitoring"] as const
type Layer = (typeof layers)[number]
export type Quality = "Economy" | "Balanced" | "High"
export type View = "Perspective" | "Isometric" | "Top"
export type Position = [number, number, number]
type Model = { name: string; layer: Layer; color: string; position: Position; description: string }
export type ComponentNode = Model & TopologyNode & { alternative?: boolean }

function model(name: string, layer: Layer, color: string, x: number, z: number, description: string): Model {
  return { name, layer, color, position: [x, 0, z], description }
}

const gateway = "Applies gateway authentication, rate limiting, caching, and routing policies."
export const byId: Record<NodeId, Model> = {
  clients: model("API clients", "Ingress", "#81d8fd", -9, 2.9, "External callers making requests to the gateway."),
  nginx: model("Nginx", "Ingress", "#38d9af", -6, .95, "Load balancer for the Compose gateway pool."),
  gateway: model("Gateway", "Gateways", "#00d9ff", -2, -3.7, gateway),
  api1: model("API1", "Gateways", "#57aeff", -2, 0, gateway),
  api2: model("API2", "Gateways", "#879aff", -2, 3.7, gateway),
  redis: model("Redis cache", "Storage", "#b088ff", 2, 4.8, "Shared gateway response cache and rate-limit state."),
  mongodb: model("MongoDB", "Storage", "#44d99b", 5.6, 5.3, "Persists request logs and application data."),
  catalog: model("Catalog service", "Upstreams", "#42c8ff", 7.8, -4.8, "Catalog upstream registered with the gateway."),
  auth: model("Auth service", "Upstreams", "#b496ff", 7.8, -2.4, "Authentication upstream registered with the gateway."),
  users: model("User service", "Upstreams", "#81a7ff", 7.8, 0, "User upstream registered with the gateway."),
  orders: model("Order service", "Upstreams", "#e9b45b", 7.8, 2.4, "Order upstream registered with the gateway."),
  payments: model("Payment service", "Upstreams", "#ea8cc6", 7.8, 4.8, "Payment upstream registered with the gateway."),
  prometheus: model("Prometheus", "Monitoring", "#ff986e", -4.7, -5.6, "Scrapes gateway metrics."),
  grafana: model("Grafana", "Monitoring", "#ffcb6b", -8.5, -5.4, "Queries Prometheus to render dashboards."),
}

export const statusColors: Record<Status, string> = {
  healthy: "#49d3b1", degraded: "#ffbe73", offline: "#ff8385", undeployed: "#b89dff", unknown: "#a2b2c8",
}
export const statusName = (status: Status) => status.charAt(0).toUpperCase() + status.slice(1)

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
  labels: boolean
}
