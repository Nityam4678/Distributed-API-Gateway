import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Pause, Play, Radio } from "lucide-react"
import { Badge, Dialog, EmptyState, Panel } from "./common"
import { Button } from "./ui/button"
import { displayMetric } from "./observability"
import { TraceWaterfall } from "./traceWaterfall"
import { useLiveTelemetry } from "../hooks/useLiveTelemetry"
import { byId } from "../scenes/infrastructure/graph"
import type { RequestTelemetryEvent, StreamState, TelemetryEvent } from "../types/liveTelemetry"

const states: Record<StreamState, string> = {
  locked: "Monitoring access required", connecting: "Connecting", live: "Live",
  "source-offline": "Redis disconnected", reconnecting: "Reconnecting", denied: "Access denied",
}
const services = ["catalog", "auth", "users", "orders", "payments"] as const

export function StreamIndicator({ state }: { state: StreamState }) {
  return <span role="status"><Badge tone={state === "live" ? "green" : "amber"}><Radio size={12} />{states[state]}</Badge></span>
}

function RequestInspection({ events, close }: { events: RequestTelemetryEvent[]; close: () => void }) {
  const first = events[0]
  const last = events.at(-1)!
  const terminal = last.type === "request.completed" || last.type === "request.aborted"
  const partial = first.sequence !== 1 || events.some((event, index) => index > 0 && event.sequence !== events[index - 1].sequence + 1)
  return (
    <Dialog title="Request lifecycle" close={close}>
      <dl className="facts">
        <div><dt>Telemetry request ID</dt><dd className="mono">{first.requestId}</dd></div>
        <div><dt>Gateway</dt><dd>{first.gatewayInstance}</dd></div>
        <div><dt>Route</dt><dd>{first.method} {first.route}</dd></div>
        <div><dt>Last observed stage</dt><dd>{last.stage}</dd></div>
        <div><dt>HTTP status</dt><dd>{terminal ? last.statusCode ?? "—" : "—"}</dd></div>
        <div><dt>Duration</dt><dd>{terminal && last.durationMs != null ? displayMetric(last.durationMs) + " ms" : "—"}</dd></div>
      </dl>
      <TraceWaterfall events={events} />
      {partial && <p className="telemetry-notice">Some lifecycle events are outside the available feed.</p>}
      <ol className="events live-lifecycle">
        {events.map((event) => (
          <li key={event.eventId} className="event">
            <span className="mono">#{event.sequence}</span>
            <div><b>{event.type}</b><p>{[event.sourceNode, event.destinationNode].filter(Boolean).join(" → ")}</p></div>
            <time>{displayMetric(event.durationMs)} ms</time>
          </li>
        ))}
      </ol>
    </Dialog>
  )
}

function label(event: TelemetryEvent) {
  if (event.type === "service.status_changed") return byId[event.destinationNode]?.name || event.destinationNode
  return event.method + " " + event.route
}

function requestEvents(requestId: string, events: TelemetryEvent[]) {
  return events.filter((event): event is RequestTelemetryEvent =>
    event.type !== "service.status_changed" && event.requestId === requestId)
}

export function LiveTelemetryPanel({ feed }: { feed: ReturnType<typeof useLiveTelemetry> }) {
  const [inspection, setInspection] = useState<{ id: string; steps: RequestTelemetryEvent[] } | null>(null)
  const visible = feed.service ? feed.events.filter((event) => event.service === feed.service) : feed.events
  const authorized = feed.stream !== "locked" && feed.stream !== "denied"


  useEffect(() => {
    if (!authorized) {
      setInspection(null)
      return
    }
    setInspection((current) => {
      if (!current) return current
      const seen = new Set(current.steps.map(({ eventId }) => eventId))
      const additional = requestEvents(current.id, feed.events).filter(({ eventId }) => !seen.has(eventId))
      if (!additional.length) return current
      const steps = [...current.steps, ...additional].sort((left, right) => left.sequence - right.sequence).slice(-32)
      return { ...current, steps }
    })
  }, [authorized, feed.events])

  function inspect(requestId: string) {
    const steps = requestEvents(requestId, feed.events).sort((left, right) => left.sequence - right.sequence).slice(-32)
    setInspection({ id: requestId, steps })
  }

  return (
    <Panel title="Live event feed" subtitle="Observed gateway lifecycle events" action={<StreamIndicator state={feed.stream} />}>
      {!authorized ? (
        <>
          <EmptyState title={states[feed.stream]} detail="Connect with a gateway administrator access token." />
          <div className="console-foot"><Link to="/settings">Open monitoring settings</Link></div>
        </>
      ) : (
        <>
          <div className="filters">
            <label>Service{" "}
              <select aria-label="Filter live telemetry by service" value={feed.service} onChange={(event) => {
                setInspection(null)
                feed.setService(event.target.value)
              }}>
                <option value="">All services</option>
                {services.map((service) => <option value={service} key={service}>{byId[service].name}</option>)}
              </select>
            </label>
            <Button onClick={() => feed.setPaused((paused) => !paused)} aria-pressed={feed.paused}>
              {feed.paused ? <Play size={15} /> : <Pause size={15} />} {feed.paused ? "Resume feed" : "Pause feed"}
            </Button>
          </div>
          {visible.length ? (
            <div className="table-scroll live-events-table">
              <table>
                <thead><tr><th>Time</th><th>Event</th><th>Gateway</th><th>Component or route</th><th>Result</th><th>Lifecycle</th></tr></thead>
                <tbody>
                  {visible.slice(0, 70).map((event) => (
                    <tr key={event.eventId}>
                      <td className="mono">{new Date(event.timestamp).toLocaleTimeString()}</td>
                      <td className="mono">{event.type}</td>
                      <td>{event.type === "service.status_changed" ? "—" : event.gatewayInstance}</td>
                      <td>{label(event)}</td>
                      <td>{event.type === "service.status_changed" ? `${event.previousStatus} → ${event.status}` : event.statusCode ?? event.stage}</td>
                      <td>{event.type !== "service.status_changed" && (
                        <button className="text-link" onClick={() => inspect(event.requestId)}>Inspect</button>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No events yet" detail="New gateway activity appears here when the stream is connected." />
          )}
          <div className="console-foot"><span>{feed.paused ? "Display paused" : "Recent stream events"}</span>
            <span>Relay drops {feed.dropped.toLocaleString()}</span></div>
        </>
      )}
      {authorized && inspection && inspection.steps.length > 0 && <RequestInspection events={inspection.steps} close={() => setInspection(null)} />}
    </Panel>
  )
}
