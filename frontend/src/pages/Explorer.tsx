import { useState } from "react"
import { ChevronRight, Pause, Play, Search } from "lucide-react"
import { Badge, Dialog, EmptyState, Panel } from "../components/common"
import { PageHead } from "../components/telemetry"
import { DataState, displayMetric } from "../components/observability"
import { Button } from "../components/ui/button"
import { useObservability } from "../hooks/useObservability"
import { useLiveTelemetry } from "../hooks/useLiveTelemetry"
import { LiveTelemetryPanel } from "../components/liveTelemetry"
import type { RequestEntry } from "../types/telemetry"

export default function Explorer({ logs = false }: { logs?: boolean }) {
  return logs ? <RequestHistory /> : <LiveRequests />
}

function LiveRequests() {
  const feed = useLiveTelemetry()
  return (
    <>
      <PageHead section="Operations" title="Live request explorer"
        detail="Inspect request lifecycles observed across gateway instances." />
      <LiveTelemetryPanel feed={feed} />
    </>
  )
}

function RequestHistory() {
  const query = useObservability("traffic")
  const [term, setTerm] = useState("")
  const [status, setStatus] = useState("all")
  const [detail, setDetail] = useState<RequestEntry | null>(null)
  const [paused, setPaused] = useState<RequestEntry[] | null>(null)
  const events = query.data?.events ?? []
  const rows = (paused ?? events).filter((entry) =>
    (status === "all" || String(entry.status).startsWith(status)) &&
    [entry.path, entry.id, entry.instance ?? "", entry.method].some((field) => field.toLowerCase().includes(term.toLowerCase())),
  )
  const visible = query.authorized && (query.data?.logSource.state === "available" || paused !== null)
  return (
    <>
      <PageHead section="Operations" title="Logs explorer"
        detail="Inspect gateway requests by route, instance, status, or log ID." range />
      <DataState query={query} source={query.data?.logSource} />
      {visible && (
        <Panel title="Gateway logs" subtitle={paused ? "Display paused" : "Most recent captured requests"}
          action={<Button onClick={() => setPaused(paused ? null : events)}>
            {paused ? <Play size={14} /> : <Pause size={14} />} {paused ? "Resume" : "Pause"}
          </Button>}>
          <div className="filters">
            <label className="input-wrap">
              <Search size={15} />
              <input aria-label="Search records" value={term} onChange={(e) => setTerm(e.target.value)}
                placeholder="Filter by route, log ID, or instance." />
            </label>
            <select aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option><option value="2">2xx</option>
              <option value="4">4xx</option><option value="5">5xx</option>
            </select>
          </div>
          {rows.length ? <div className="table-scroll">
            <table>
              <thead><tr><th>Time</th><th>Route</th><th>Status</th><th>Instance</th>
                <th>Log ID</th><th aria-label="Details" /></tr></thead>
              <tbody>{rows.map((entry) => (
                <tr key={entry.id}>
                  <td className="mono">{new Date(entry.time).toLocaleTimeString()}</td>
                  <td><span className="method">{entry.method}</span> <code>{entry.path}</code></td>
                  <td><Badge tone={entry.status < 400 ? "green" : entry.status < 500 ? "amber" : "red"}>{entry.status}</Badge></td>
                  <td className="mono">{entry.instance ?? "Unknown"}</td>
                  <td className="mono">{entry.id}</td>
                  <td><button className="icon-btn" aria-label={"Inspect " + entry.id} onClick={() => setDetail(entry)}>
                    <ChevronRight size={15} />
                  </button></td>
                </tr>
              ))}</tbody>
            </table>
          </div> : <EmptyState title="No matching records" detail="Try a different filter or time window." />}
          <div className="console-foot"><span>{rows.length} matching records</span><span>Gateway request logs</span></div>
        </Panel>
      )}
      {visible && detail && <Dialog title="Request details" close={() => setDetail(null)}>
        <dl className="facts">
          <div><dt>Log ID</dt><dd>{detail.id}</dd></div>
          <div><dt>Time</dt><dd>{new Date(detail.time).toLocaleString()}</dd></div>
          <div><dt>Route</dt><dd>{detail.method} {detail.path}</dd></div>
          <div><dt>HTTP status</dt><dd>{detail.status}</dd></div>
          <div><dt>Instance</dt><dd>{detail.instance ?? "Unknown"}</dd></div>
          <div><dt>Duration</dt><dd>{displayMetric(detail.duration)} ms</dd></div>
          <div><dt>Cache hit</dt><dd>{detail.cacheHit ? "Observed" : "—"}</dd></div>
        </dl>
      </Dialog>}
    </>
  )
}
