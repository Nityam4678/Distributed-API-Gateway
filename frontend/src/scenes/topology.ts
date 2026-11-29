export const nodes = [
  {
    id: "edge",
    label: "NGINX",
    title: "Nginx ingress",
    color: "#a68aff",
    x: 131,
    y: 98,
    size: 27,
    detail:
      "Public entry point on port 80. Round robin distributes requests across three Express gateway instances.",
  },
  {
    id: "gateway",
    label: "GATEWAY POOL",
    title: "Gateway pool",
    color: "#38dafe",
    x: 305,
    y: 148,
    size: 54,
    detail:
      "gateway, api1 and api2 share the JWT, rate-limit, cache and proxy pipeline. Each exposes its own Prometheus metrics.",
  },
  {
    id: "catalog",
    label: "CATALOG",
    title: "Catalog service",
    color: "#60bdff",
    x: 477,
    y: 94,
    size: 29,
    detail:
      "The bundled upstream serves catalog requests on port 4003. Four additional upstream targets are configurable in the registry.",
  },
  {
    id: "redis",
    label: "REDIS",
    title: "Redis",
    color: "#b098ff",
    x: 470,
    y: 247,
    size: 27,
    detail:
      "Redis stores cached GET responses and runs the gateway’s distributed rate-limit strategies.",
  },
  {
    id: "mongo",
    label: "MONGODB",
    title: "MongoDB",
    color: "#39d5be",
    x: 133,
    y: 247,
    size: 27,
    detail:
      "MongoDB persists request logs and application data. The repository also includes replica-set and sharded deployments.",
  },
] as const
export type NodeId = (typeof nodes)[number]["id"]
export function nodeInfo(id: NodeId) {
  return nodes.find((n) => n.id === id)!
}
