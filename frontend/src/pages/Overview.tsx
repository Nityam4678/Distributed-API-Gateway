import { useState } from "react"
import { Activity, ArrowRight, Box, Radio } from "lucide-react"
import { Link } from "react-router-dom"
import { Panel, PanelLink } from "../components/common"
import { MetricStrip, PageHead, SignalChart } from "../components/telemetry"
import { DataState, HealthBadge, metricText } from "../components/observability"
import { useObservability } from "../hooks/useObservability"
import { byId } from "../scenes/infrastructure/graph"

export default function Overview() {
  const overview = useObservability("overview")
  const series = useObservability("timeseries")
  const services = useObservability("services")
  const traffic = useObservability("traffic")
  const { data } = overview
  const [chart, setChart] = useState<"rate" | "success" | "error" | "p50" | "p95" | "p99" | "hit" | "blockedRate">("rate")
  const samples = series.data?.points ?? []

  return (
    <>
      <PageHead section="Workspace overview" title="System overview"
        detail="Gateway traffic, infrastructure, and service health at a glance." range />
      <DataState query={overview} source={data?.source} />
      {overview.authorized && (
        <>
          <MetricStrip metrics={data?.metrics} samples={samples}
            active={data?.instances.some(({ up }) => up !== null) ? data.instances.filter(({ up }) => up === true).length : null} />
          <div className="dashboard-row">
            <Panel title="Gateway latency" subtitle="Five-minute Prometheus histograms"
              action={<PanelLink to="/infrastructure" label="Explore infrastructure" />}>
              <dl className="facts">
                <div><dt>P50</dt><dd>{metricText(data?.metrics.p50, " ms")}</dd></div>
                <div><dt>P95</dt><dd>{metricText(data?.metrics.p95, " ms")}</dd></div>
                <div><dt>P99</dt><dd>{metricText(data?.metrics.p99, " ms")}</dd></div>
                <div><dt>Requests in selected window</dt><dd>{metricText(data?.metrics.requests, "", 0)}</dd></div>
              </dl>
              <div className="console-foot">
                <Link to="/infrastructure">Explore live topology <ArrowRight size={12} /></Link>
              </div>
            </Panel>
            <Panel title="Gateway trends" subtitle="Measured traffic, latency, and cache behavior"
              action={<span className="panel-icon cyan"><Activity size={17} /></span>}>
              <DataState query={series} source={series.data?.source} />
              <div className="filters"><label>Metric <select aria-label="Overview chart metric" value={chart} onChange={(event) => setChart(event.target.value as typeof chart)}>
                {Object.entries({ rate: "Requests per second", success: "Success rate", error: "Server error rate", p50: "P50 latency", p95: "P95 latency", p99: "P99 latency", hit: "Cache hit ratio", blockedRate: "Blocked requests per second" }).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select></label></div>
              {series.data && <SignalChart samples={samples} field={chart} />}
            </Panel>
          </div>
          <div className="dashboard-row lower">
            <Panel title="Service availability" subtitle="Latest upstream health checks"
              action={<PanelLink to="/microservices" label="View all microservices" />}>
              <DataState query={services} />
              {services.data && (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Service</th><th>Route</th><th>Status</th></tr></thead>
                    <tbody>
                      {services.data.services.map((service) => (
                        <tr key={service.id}>
                          <td><span className="row-name"><Box size={14} />{byId[service.id].name}</span></td>
                          <td className="mono">{service.prefix}</td>
                          <td><HealthBadge status={service.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
            <Panel title="Recent requests" subtitle="Gateway request logs"
              action={<PanelLink to="/logs" label="Explore event logs" />}>
              <DataState query={traffic} source={traffic.data?.logSource} />
              {traffic.data?.logSource.state === "available" && (
                <div className="events">
                  {traffic.data.events.length === 0 && <p className="telemetry-notice">No requests in this window.</p>}
                  {traffic.data.events.slice(0, 3).map((entry) => (
                    <div className="event" key={entry.id}>
                      <Radio size={16} />
                      <div><b>{entry.method} {entry.path}</b><p>{entry.instance ?? "Unknown instance"} · HTTP {entry.status}</p></div>
                      <time dateTime={entry.time}>{new Date(entry.time).toLocaleTimeString()}</time>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  )
}
