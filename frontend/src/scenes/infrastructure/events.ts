import type { NodeId } from "./graph"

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

const scenarios = ["success", "cache", "normal", "limited", "failed"] as const

function demoPath(request: number): TrafficEvent[] {
  const kind = scenarios[request % scenarios.length]
  const instance = kind === "failed" ? "api2" : request % 2 ? "api1" : "gateway"
  const path: TrafficEvent[] = [
    { from: "clients", to: "nginx", kind: "normal" },
    { from: "nginx", to: instance, kind: kind === "failed" ? "failed" : "normal" },
  ]
  if (kind !== "failed") {
    const target = kind === "success" || kind === "normal" ? "catalog" : "redis"
    path.push({ from: instance, to: target, kind: "normal" }, { from: target, to: instance, kind })
  }
  path.push({ from: instance, to: "nginx", kind }, { from: "nginx", to: "clients", kind })
  return path
}

// The renderer consumes individual directed hops from any TrafficSource.
export function demoEvents(interval = 370): TrafficSource {
  return {
    subscribe(emit) {
      let request = 0
      let step = 0
      let path = demoPath(request)
      function next() {
        emit(path[step++])
        if (step === path.length) {
          path = demoPath(++request)
          step = 0
        }
      }
      next()
      const timer = setInterval(next, interval)
      return () => clearInterval(timer)
    },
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
