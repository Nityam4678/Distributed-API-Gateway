import { useEffect, useState } from "react"
import { ChevronRight, Pause, Play, Search } from "lucide-react"
import { Badge, Dialog, EmptyState, Loading, Panel } from "../components/common"
import { PageHead } from "../components/telemetry"
import { Button } from "../components/ui/button"
import { useTelemetry } from "../hooks/useTelemetry"
import type { RequestEntry } from "../types/telemetry"

export default function Explorer({ logs = false }: { logs?: boolean }) {
  const { data } = useTelemetry()
  const [term, setTerm] = useState(""),
    [status, setStatus] = useState("all"),
    [detail, setDetail] = useState<RequestEntry | null>(null)
  const [playing, setPlaying] = useState(false),
    [count, setCount] = useState<number | null>(null)
  const total = data?.requests.length ?? 0
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setCount((n) => Math.min((n ?? 0) + 1, total)), 800)
    return () => clearInterval(timer)
  }, [playing, total])
  useEffect(() => {
    if (count === total) setPlaying(false)
  }, [count, total])
  if (!data) return <Loading />
  const rows = data.requests
    .slice(count === null ? 0 : total - count)
    .filter(
      (r) =>
        (status === "all" || String(r.status).startsWith(status)) &&
        [r.path, r.id, r.instance, r.message, r.method].some((s) =>
          s.toLowerCase().includes(term.toLowerCase()),
        ),
    )
  return (
    <>
      <PageHead
        section="Operations"
        title={logs ? "Logs explorer" : "Live request explorer"}
        detail={
          logs
            ? "Search structured gateway events by route, instance, or request ID."
            : "Replay a captured mock trace and inspect individual requests."
        }
      />
      <Panel
        title={logs ? "Gateway logs" : "Request stream"}
        subtitle={logs ? "Structured events · local fixture" : "Simulated trace · 15 requests"}
        action={
          !logs && (
            <Button
              onClick={() => {
                if (!playing && (count === null || count === total)) setCount(1)
                setPlaying(!playing)
              }}
            >
              {playing ? <Pause size={14} /> : <Play size={14} />}{" "}
              {playing ? "Pause" : "Replay demo"}
            </Button>
          )
        }
      >
        <div className="filters">
          <label className="input-wrap">
            <Search size={15} />
            <input
              aria-label="Search records"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Filter by route, ID, or instance…"
            />
          </label>
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="2">2xx · Success</option>
            <option value="4">4xx · Client error</option>
            <option value="5">5xx · Server error</option>
          </select>
        </div>
        {rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Time (UTC)</th>
                  <th>{logs ? "Event" : "Route"}</th>
                  <th>Status</th>
                  <th>Instance</th>
                  <th>{logs ? "Request ID" : "Duration"}</th>
                  <th aria-label="Details" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.time}</td>
                    <td>
                      {logs ? (
                        r.message
                      ) : (
                        <>
                          <span className="method">{r.method}</span> <code>{r.path}</code>
                        </>
                      )}
                    </td>
                    <td>
                      <Badge tone={r.status < 400 ? "green" : r.status < 500 ? "amber" : "red"}>
                        {r.status}
                      </Badge>
                    </td>
                    <td className="mono">{r.instance}</td>
                    <td className="mono">{logs ? r.id : r.duration + " ms"}</td>
                    <td>
                      <button
                        className="icon-btn"
                        aria-label={"Inspect " + r.id}
                        onClick={() => setDetail(r)}
                      >
                        <ChevronRight size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No matching records" detail="Adjust your search or status filter." />
        )}
        <div className="console-foot">
          <span>{rows.length} matching records</span>
          <span>Mock capture</span>
        </div>
      </Panel>
      {detail && (
        <Dialog title="Request details" close={() => setDetail(null)}>
          <Badge tone="violet">Mock event</Badge>
          <dl className="facts">
            {Object.entries(detail).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  {String(v)}
                  {k === "duration" ? " ms" : ""}
                </dd>
              </div>
            ))}
          </dl>
        </Dialog>
      )}
    </>
  )
}
