import type { NodeId, Status } from "./telemetry"

export type RequestStage = "gateway" | "auth" | "rate_limit" | "cache" | "proxy"
type RequestEventType =
  | "request.received" | "auth.success" | "auth.failed"
  | "rate_limit.allowed" | "rate_limit.blocked" | "cache.hit" | "cache.miss" | "cache.error"
  | "proxy.started" | "proxy.completed" | "proxy.failed" | "request.completed" | "request.aborted"

type EventBase = { version: 1; eventId: string; timestamp: number; service: string | null }
export type RequestTelemetryEvent = EventBase & {
  type: RequestEventType
  requestId: string
  sequence: number
  gatewayInstance: NodeId
  service: string
  method: string
  route: string
  stage: RequestStage
  sourceNode: NodeId | null
  destinationNode: NodeId | null
  statusCode: number | null
  durationMs: number | null
  stageStartedMs?: number
}
export type ServiceStatusEvent = EventBase & {
  type: "service.status_changed"; destinationNode: NodeId; previousStatus: Status; status: Status
}
export type TelemetryEvent = RequestTelemetryEvent | ServiceStatusEvent
export type StreamStatus = { redisReady: boolean; dropped: number; invalid: number; duplicate: number }
export type StreamState = "locked" | "connecting" | "live" | "source-offline" | "reconnecting" | "denied"
