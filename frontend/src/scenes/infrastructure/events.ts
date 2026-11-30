import type { Edge, NodeId, RequestEntry } from "../../types/telemetry"

export const eventColors = {
  normal: "#00d9ff", success: "#25e68b", cache: "#b470ff", limited: "#ffac42", failed: "#ff535e",
} as const
export const eventLabels = {
  normal: "Normal", success: "Success", cache: "Cache hit", limited: "Rate limited", failed: "Failed",
}
export type EventKind = keyof typeof eventColors
export type TrafficEvent = { from: NodeId; to: NodeId; kind: EventKind }
export interface TrafficSource {
  subscribe(listener: (event: TrafficEvent) => void): () => void
}

export function trafficFeed() {
  let pending: TrafficEvent[] = []
  const seen = new Set<string>()
  return {
    subscribe(emit: (event: TrafficEvent) => void) {
      const timer = window.setInterval(() => {
        const event = pending.shift()
        if (event) emit(event)
      }, 230)
      return () => window.clearInterval(timer)
    },
    update(entries: RequestEntry[], links: Edge[], observedAt: string) {
      const since = Date.parse(observedAt) - 20_000
      const hasEdge = (from: NodeId, to: NodeId) => links.some((edge) => edge.from === from && edge.to === to)
      for (const entry of entries.slice().reverse()) {
        if (seen.has(entry.id) || Date.parse(entry.time) < since) continue
        seen.add(entry.id)
        const gateway = entry.instance
        if (!gateway) continue
        const ingress = hasEdge("nginx", gateway) ? "nginx" : "clients"
        if (!hasEdge(ingress, gateway)) continue
        const result: EventKind = entry.status === 429 ? "limited" : entry.status >= 400 ? "failed"
          : entry.cacheHit ? "cache" : entry.status < 300 ? "success" : "normal"
        if (ingress === "nginx") pending.push({ from: "clients", to: "nginx", kind: "normal" })
        pending.push({ from: ingress, to: gateway, kind: "normal" })
        const dependency = entry.cacheHit || entry.status === 429 ? "redis" : entry.upstreamAttempted ? entry.service : null
        if (dependency && hasEdge(gateway, dependency)) {
          pending.push({ from: gateway, to: dependency, kind: "normal" }, { from: dependency, to: gateway, kind: result })
        }
        pending.push({ from: gateway, to: ingress, kind: result })
        if (ingress === "nginx") pending.push({ from: "nginx", to: "clients", kind: result })
      }
      if (pending.length > 36) pending = pending.slice(-36)
      while (seen.size > 250) seen.delete(seen.values().next().value!)
    },
    clear() { pending = [] },
  }
}

type PacketSlot = { edgeIndex: number; reverse: boolean; kind: EventKind; start: number }
type PacketRoute = Pick<PacketSlot, "edgeIndex" | "reverse">

export class PacketPool {
  readonly slots: PacketSlot[]
  private cursor = 0
  private routes = new Map<string, PacketRoute>()

  constructor(links: readonly { from: NodeId; to: NodeId }[], capacity: number) {
    this.slots = Array.from({ length: capacity }, () => ({ edgeIndex: -1, reverse: false, kind: "normal", start: 0 }))
    links.forEach(({ from, to }, edgeIndex) => {
      this.routes.set(from + "~" + to, { edgeIndex, reverse: false })
      this.routes.set(to + "~" + from, { edgeIndex, reverse: true })
    })
  }

  accept(event: TrafficEvent, now: number) {
    const route = this.routes.get(event.from + "~" + event.to)
    if (!route || this.slots.length === 0) return
    const slot = this.slots[this.cursor]
    slot.edgeIndex = route.edgeIndex
    slot.reverse = route.reverse
    slot.kind = event.kind
    slot.start = now
    this.cursor = (this.cursor + 1) % this.slots.length
  }
}
