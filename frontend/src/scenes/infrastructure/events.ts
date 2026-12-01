import type { NodeId } from "../../types/telemetry"
import type { TelemetryEvent } from "../../types/liveTelemetry"

export const eventColors = {
  normal: "#00d9ff", success: "#25e68b", cache: "#b470ff", limited: "#ffac42", failed: "#ff535e",
} as const
export const eventLabels = {
  normal: "Normal", success: "Success", cache: "Cache hit", limited: "Rate limited", failed: "Failed",
}
export type EventKind = keyof typeof eventColors
export type TrafficEvent = ({ from: NodeId; to: NodeId } | { node: NodeId }) & { kind: EventKind }
export interface TrafficSource {
  subscribe(listener: (event: TrafficEvent) => void): () => void
}

export function motionFor(event: TelemetryEvent): TrafficEvent | null {
  if (event.type === "service.status_changed") return null
  const gateway = event.gatewayInstance
  if (event.type === "request.received") return { node: gateway, kind: "normal" }
  if (event.type === "rate_limit.blocked") return { node: gateway, kind: "limited" }
  if (event.type === "auth.failed" || event.type === "request.aborted" || event.type === "cache.error") {
    return { node: gateway, kind: "failed" }
  }

  if (event.type === "cache.hit" || event.type === "cache.miss") {
    return { from: "redis", to: gateway, kind: event.type === "cache.hit" ? "cache" : "normal" }
  }
  if (event.type === "proxy.started" && event.destinationNode) {
    return { from: gateway, to: event.destinationNode, kind: "normal" }
  }
  if (event.type === "proxy.failed" || event.type === "proxy.completed") {
    const kind = event.type === "proxy.failed" || (event.statusCode ?? 0) >= 400 ? "failed" : "success"
    return event.sourceNode && event.destinationNode
      ? { from: event.sourceNode, to: event.destinationNode, kind }
      : { node: gateway, kind }
  }
  if (event.type === "request.completed" && (event.stage === "rate_limit" || event.stage === "gateway") && (event.statusCode ?? 0) >= 500) {
    return { node: gateway, kind: "failed" }
  }
  return null
}

export function trafficFeed() {
  const listeners = new Set<(event: TrafficEvent) => void>()
  return {
    ready: () => listeners.size > 0,
    subscribe(emit: (event: TrafficEvent) => void) {
      listeners.add(emit)
      return () => { listeners.delete(emit) }
    },
    update(events: TelemetryEvent[], visible: Set<NodeId>) {
      for (const event of events.slice(-36)) {
        const motion = motionFor(event)
        if (!motion) continue
        const shown = "node" in motion ? visible.has(motion.node) : visible.has(motion.from) && visible.has(motion.to)
        if (shown) listeners.forEach((emit) => emit(motion))
      }
    },
  }
}

type PacketSlot = { node: NodeId | null; edgeIndex: number; reverse: boolean; kind: EventKind; start: number }
type PacketRoute = Pick<PacketSlot, "edgeIndex" | "reverse">

export class PacketPool {
  readonly slots: PacketSlot[]
  private cursor = 0
  private routes = new Map<string, PacketRoute>()

  constructor(links: readonly { from: NodeId; to: NodeId }[], capacity: number) {
    this.slots = Array.from({ length: capacity }, () => ({ node: null, edgeIndex: -1, reverse: false, kind: "normal", start: 0 }))
    links.forEach(({ from, to }, edgeIndex) => {
      this.routes.set(from + "~" + to, { edgeIndex, reverse: false })
      this.routes.set(to + "~" + from, { edgeIndex, reverse: true })
    })
  }

  accept(event: TrafficEvent, now: number) {
    const node = "node" in event ? event.node : null
    const route = "from" in event ? this.routes.get(event.from + "~" + event.to) : undefined
    if ((!node && !route) || this.slots.length === 0) return
    const slot = this.slots[this.cursor]
    slot.node = node
    slot.edgeIndex = route?.edgeIndex ?? -1
    slot.reverse = route?.reverse ?? false
    slot.kind = event.kind
    slot.start = now
    this.cursor = (this.cursor + 1) % this.slots.length
  }
}
