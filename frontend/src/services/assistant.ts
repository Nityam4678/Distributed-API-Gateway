import type { NodeId, TimeRange } from "../types/telemetry"

export type Evidence = { id: string; kind: "observation" | "documentation" | "log" | "benchmark" | "incident"
  heading: string; text: string; source: string; at: string | null; lines?: [number, number]; nodes: NodeId[] }
export type Section = { type: "section"; title: string; evidence?: Evidence[]; hypotheses?: { id: string; text: string; evidence: string[] }[]; notes?: string[] }
export type AnswerPassage = { id: string; evidence: string; text: string; kind: Evidence["kind"]; at: string | null }
export type AssistantEvent = Section | { type: "summary"; passages: AnswerPassage[] } |
  { type: "status" | "error"; text: string } | { type: "done"; nodes: NodeId[] }

export async function askAssistant(input: { question: string; history: string[]; node: NodeId | null; range: TimeRange },
  token: string, signal: AbortSignal, onEvent: (event: AssistantEvent) => void) {
  const prefix = import.meta.env.VITE_GATEWAY_API_PREFIX || "/api/v1"
  const url = new URL(prefix + "/observability/assistant", window.location.origin)
  if (url.origin !== window.location.origin) throw new Error("The assistant requires the same gateway origin.")
  const response = await fetch(url, { method: "POST", headers: { Authorization: "Bearer " + token,
    "Content-Type": "application/json", Accept: "application/x-ndjson" }, credentials: "omit", cache: "no-store", redirect: "error",
    body: JSON.stringify(input), signal: AbortSignal.any([signal, AbortSignal.timeout(32_000)]) })
  if (!response.ok || !response.body) {
    if (response.status === 401 || response.status === 403) throw new Error("A valid monitoring administrator token is required.")
    const result = await response.json().catch(() => null)
    throw new Error(result?.message || "The assistant could not read evidence.")
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  let terminal = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += value
      if (buffer.length > 128_000) throw new Error("The assistant sent an oversized response.")
      let offset = buffer.indexOf("\n")
      while (offset >= 0) {
        const line = buffer.slice(0, offset)
        buffer = buffer.slice(offset + 1)
        if (line) {
          const event: AssistantEvent = JSON.parse(line)
          if (event.type === "done" || event.type === "error") terminal = true
          onEvent(event)
        }
        offset = buffer.indexOf("\n")
      }
    }
    if (!terminal || buffer.trim()) throw new Error("The response ended before the assistant finished.")
  } finally { void reader.cancel().catch(() => {}) }
}
