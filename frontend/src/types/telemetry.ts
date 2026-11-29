export type Environment = "Production" | "Staging" | "Development"
export type TimeRange = "1h" | "6h" | "24h"
export type Tone = "cyan" | "violet" | "green" | "amber" | "red"
export type Sample = { time: string; rate: number; latency: number; hit: number; error: number }
export type RequestEntry = {
  id: string
  time: string
  method: string
  path: string
  status: number
  duration: number
  instance: string
  message: string
}
export type Service = {
  name: string
  prefix: string
  port: number
  jwt: boolean
  limited: boolean
  bundled: boolean
}
export type Snapshot = {
  samples: Sample[]
  requests: RequestEntry[]
  rate: number
  p95: number
  hit: number
  error: number
}
