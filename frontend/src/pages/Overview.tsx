import { Activity, ArrowRight, Box, GitBranch, Network, Radio } from "lucide-react"
import { Link } from "react-router-dom"
import { Badge, Loading, Panel, PanelLink } from "../components/common"
import { MetricStrip, PageHead, SignalChart, TrendSummary } from "../components/telemetry"
import { TopologyDiagram } from "../scenes/TopologyDiagram"
import { services } from "../services/demo"
import { useTelemetry } from "../hooks/useTelemetry"

export default function Overview() {
  const { data } = useTelemetry()
  if (!data) return <Loading />
  return (
    <>
      <PageHead
        section="Workspace overview"
        title="System overview"
        detail="Gateway traffic, infrastructure, and service health at a glance."
        range
      />
      <MetricStrip data={data} />
      <div className="dashboard-row">
        <Panel
          className="map-card"
          title="Infrastructure topology"
          subtitle="Logical connections across the gateway cluster"
          action={<PanelLink to="/infrastructure" label="Explore infrastructure" />}
        >
          <div className="map-surface">
            <TopologyDiagram />
          </div>
          <div className="console-foot">
            <span>
              <span className="dot cyan" /> Gateway pool
            </span>
            <Link to="/infrastructure">
              Explore map <ArrowRight size={12} />
            </Link>
          </div>
        </Panel>
        <Panel
          title="Request throughput"
          subtitle="Aggregate gateway traffic"
          action={
            <span className="panel-icon cyan">
              <Activity size={17} />
            </span>
          }
        >
          <div className="chart-value">
            {data.rate.toLocaleString("en-US")} <small>req/s</small>
            <TrendSummary samples={data.samples} />
          </div>
          <SignalChart samples={data.samples} />
          <div className="chart-legend">
            <span className="dot cyan" /> Requests per second
          </div>
        </Panel>
      </div>
      <div className="dashboard-row lower">
        <Panel
          title="Service registry"
          subtitle="Configured upstream routes"
          action={<PanelLink to="/microservices" label="View all microservices" />}
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Route</th>
                  <th>Deployment</th>
                </tr>
              </thead>
              <tbody>
                {services.map((s) => (
                  <tr key={s.name}>
                    <td>
                      <span className="row-name">
                        <Box size={14} />
                        {s.name}
                      </span>
                    </td>
                    <td className="mono">/api/v1{s.prefix}</td>
                    <td>
                      <Badge tone={s.bundled ? "green" : "violet"}>
                        {s.bundled ? "Bundled" : "External"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel
          title="Recent activity"
          subtitle="Events from the demo request sample"
          action={<PanelLink to="/logs" label="Explore event logs" />}
        >
          <div className="events">
            {[data.requests[0], data.requests[3], data.requests[8]].map((r, i) => {
              const Icon = [Radio, GitBranch, Network][i]
              return (
                <div className="event" key={r.id}>
                  <span className={"instrument " + ["green", "amber", "red"][i]}>
                    <Icon size={16} />
                  </span>
                  <div>
                    <b>{r.message}</b>
                    <p>
                      {r.instance} · {r.path}
                    </p>
                  </div>
                  <time>{r.time.slice(0, 5)}</time>
                </div>
              )
            })}
          </div>
        </Panel>
      </div>
    </>
  )
}
