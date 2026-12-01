import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { Play } from "lucide-react"
import { Button } from "./ui/button"
import { displayMetric } from "./observability"
import type { RequestTelemetryEvent } from "../types/liveTelemetry"
import { useMonitoringSession } from "../stores/monitoringSession"
import { useTraceReplay } from "../stores/traceReplay"

const stages = [
  ["Received", ["request.received"]],
  ["Authentication", ["auth.success", "auth.failed"]],
  ["Rate limiting", ["rate_limit.allowed", "rate_limit.blocked"]],
  ["Cache lookup", ["cache.hit", "cache.miss", "cache.error"]],
  ["Upstream forwarding", ["proxy.completed", "proxy.failed", "proxy.started"]],
  ["Response completion", ["request.completed", "request.aborted"]],
] as const

export function traceRows(events: RequestTelemetryEvent[]) {
  return stages.map(([title, types]) => {
    const observed = types.flatMap((type) => events.filter((event) => event.type === type))
    const event = observed[0]
    const started = event?.stage === "proxy"
      ? event.type === "proxy.started" ? null : observed.find((item) => item.type === "proxy.started")?.durationMs
      : event?.stageStartedMs
    const end = event?.durationMs ?? null
    const start = end != null && started != null && started <= end ? started : null
    return { title, event, start, end, duration: start != null && end != null ? end - start : null }
  })
}

export function TraceWaterfall({ events }: { events: RequestTelemetryEvent[] }) {
  const [selection, setSelection] = useState<string>()
  const rows = traceRows(events)
  const scale = Math.max(1, ...rows.map(({ end }) => end ?? 0))
  const active = rows.find(({ title }) => title === selection)
  const navigate = useNavigate()
  const generation = useMonitoringSession((state) => state.generation)
  const setReplay = useTraceReplay((state) => state.setReplay)
  return (
    <section className="trace-section" aria-label="Request waterfall">
      <div className="trace-actions">
        <h3>Observed waterfall</h3>
        <Button type="button" disabled={!events.some(({ durationMs }) => durationMs != null)} onClick={() => {
          setReplay({ id: events[0].requestId, generation, events })
          navigate("/infrastructure")
        }}><Play size={14} /> Open 3D replay</Button>
      </div>
      {events.length === 0 && <p className="muted">Trace unavailable for this request.</p>}
      <ol className="trace-waterfall">
        {rows.map(({ title, event, start, end, duration }) => (
          <li key={title}>
            <button type="button" aria-pressed={selection === title} onClick={() => setSelection(title)}>
              <b>{title}</b>
              <span className="trace-track" aria-hidden="true">
                {end != null && <i className={start == null ? "trace-marker" : "trace-span"}
                  style={{ left: ((start ?? end) / scale * 100) + "%", width: start == null ? undefined : ((end - start) / scale * 100) + "%" }} />}
              </span>
              <span>{!event ? "Not observed" : duration != null ? displayMetric(duration, 2) + " ms"
                : end != null ? "+" + displayMetric(end, 2) + " ms" : "Timing unavailable"}</span>
            </button>
          </li>
        ))}
      </ol>
      {active && <dl className="facts" aria-live="polite">
        <div><dt>Event</dt><dd>{active.event?.type ?? "Not observed"}</dd></div>
        <div><dt>Stage start</dt><dd>{active.start == null ? "Unavailable" : displayMetric(active.start, 2) + " ms"}</dd></div>
        <div><dt>Observed at</dt><dd>{active.end == null ? "Unavailable" : displayMetric(active.end, 2) + " ms"}</dd></div>
      </dl>}
    </section>
  )
}
