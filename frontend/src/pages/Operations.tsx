import { useState } from "react"
import { Activity, Clock3, Database, Gauge, HardDrive, Layers3, Network, ShieldCheck } from "lucide-react"
import { Badge, Panel } from "../components/common"
import { MetricCard, PageHead, SignalChart } from "../components/telemetry"
import { DataState, HealthBadge, displayMetric } from "../components/observability"
import { useObservability } from "../hooks/useObservability"
import { byId } from "../scenes/infrastructure/graph"
import run100 from "../../../performance/reports/100-users.json"
import run500 from "../../../performance/reports/500-users.json"
import run1000 from "../../../performance/reports/1000-users.json"

function Facts({ rows }: { rows: [string, string][] }) {
  return <dl className="facts">{rows.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
}

export function Balancing() {
  const query = useObservability("instances")
  const instances = query.data?.instances
  return (
    <>
      <PageHead section="Infrastructure" title="Load balancing" detail="Inspect the observed traffic distribution across gateway instances." range />
      <DataState query={query} source={query.data?.source} />
      {instances && (
        <Panel title="Instance distribution" subtitle="Five-minute request rates from Prometheus">
          <div className="bars">
            {instances.map(({ id, instance, status, metrics }) => (
              <div className="bar-row" key={id}>
                <header>
                  <span><Network size={16} /> {instance} <HealthBadge status={status} /></span>
                  <code>{displayMetric(metrics?.rate)} req/s · {displayMetric(metrics?.trafficShare)}%</code>
                </header>
                <div className="track"><i style={{ width: (metrics?.trafficShare ?? 0) + "%", background: byId[id].color }} /></div>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </>
  )
}

const policies = {
  "fixed-window": ["Fixed window", "Counts requests within a fixed interval and resets the counter at the next window."],
  "sliding-window": ["Sliding window", "Tracks requests across a moving interval to smooth window-boundary bursts."],
  "token-bucket": ["Token bucket", "Refills tokens over time and admits requests while tokens remain."],
} as const

export function Limits() {
  const query = useObservability("rate-limits")
  const [policy, setPolicy] = useState<keyof typeof policies>("fixed-window")
  const data = query.data
  return (
    <>
      <PageHead section="Infrastructure" title="Rate limiting" detail="Inspect limiter settings and requests blocked by the gateway." range />
      <DataState query={query} source={data?.source} />
      {query.authorized && (
        <div className="wide-split">
          <Panel title="Limiter strategies" subtitle="Gateway Redis policies">
            <div className="option-list">
              {(Object.keys(policies) as (keyof typeof policies)[]).map((key) => (
                <button key={key} aria-pressed={key === policy} onClick={() => setPolicy(key)}>
                  <ShieldCheck size={17} /> {policies[key][0]}
                  {data?.policy.algorithm === key && <Badge>{data.policy.enabled ? "Active" : "Configured"}</Badge>}
                </button>
              ))}
            </div>
            <div className="inspector"><p>{policies[policy][1]}</p></div>
            {data && <Facts rows={[
              ["Limit", String(data.policy.limit)], ["Window", data.policy.windowMs / 1000 + " s"],
            ]} />}
          </Panel>
          {data && <Panel title="Blocked requests" subtitle="Prometheus rate-limiter counters">
            <Facts rows={[
              ["Requests blocked in window", displayMetric(data.metrics.blockedCount, 0)],
              ["Five-minute rate", displayMetric(data.metrics.blockedRate, 2) + " req/s"],
              ...data.blockedByService.map(({ id, count }): [string, string] => [byId[id].name, displayMetric(count, 0)]),
            ]} />
          </Panel>}
        </div>
      )}
    </>
  )
}

export function Cache() {
  const query = useObservability("cache")
  const trend = useObservability("timeseries")
  const data = query.data
  return (
    <>
      <PageHead section="Infrastructure" title="Redis cache analytics" detail="Inspect cache efficiency and the current gateway cache policy." range />
      <DataState query={query} source={data?.source} />
      {query.authorized && (
        <div className="wide-split">
          <Panel title="Cache hit ratio" subtitle="Hits as a share of observed lookups">
            <div className="chart-value green">{displayMetric(data?.metrics.hit)}<small>%</small></div>
            <DataState query={trend} source={trend.data?.source} />
            {trend.data && <SignalChart samples={trend.data.points} field="hit" />}
          </Panel>
          {data && <Panel title="Cache policy" subtitle="Active gateway configuration">
            <Facts rows={[
              ["Cache", data.policy.enabled ? "Enabled" : "Disabled"],
              ["TTL", data.policy.ttlSeconds + " s"],
              ["Invalidation on writes", data.policy.invalidation ? "Enabled" : "Disabled"],
              ["Lookups", displayMetric(data.metrics.cacheLookups) + " /s"],
              ["Redis operations", displayMetric(data.metrics.redisOperations) + " /s"],
              ["Observed Redis errors", displayMetric(data.metrics.redisErrors) + " /s"],
            ]} />
          </Panel>}
        </div>
      )}
    </>
  )
}

const dbModes = {
  Standalone: [["Deployment", "Default Compose"], ["Database", "MongoDB 7"]],
  "Replica set": [["Deployment", "Replica Compose"], ["Set", "rs0"], ["Members", "3"]],
  Sharded: [["Deployment", "Sharded Compose"], ["Shards", "2 replica sets"]],
} satisfies Record<string, [string, string][]>

export function DatabasePage() {
  const [mode, setMode] = useState<keyof typeof dbModes>("Standalone")
  const query = useObservability("health")
  const database = query.data?.nodes.find(({ id }) => id === "mongodb")
  return (
    <>
      <PageHead section="Infrastructure" title="Database monitoring" detail="Inspect MongoDB health and repository deployment options." />
      <DataState query={query} />
      {query.authorized && (
        <div className="wide-split">
          <Panel title="Deployment topology" subtitle="Repository configurations" action={database && <HealthBadge status={database.status} />}>
            <div className="option-list">
              {(Object.keys(dbModes) as (keyof typeof dbModes)[]).map((item) => (
                <button key={item} onClick={() => setMode(item)} aria-pressed={item === mode}><Database size={16} />{item}</button>
              ))}
            </div>
            <Facts rows={dbModes[mode]} />
          </Panel>
          <Panel title="Indexed collections" subtitle="Application models">
            {[
              { icon: Layers3, title: "Request logs", description: "Service, status and timestamp." },
              { icon: HardDrive, title: "Refresh tokens", description: "Expiry TTL and per-user token lookups." },
              { icon: Database, title: "Users", description: "Role and active-user queries." },
            ].map(({ icon: Icon, title, description }) => (
              <div key={title} className="event"><Icon size={17} /><div><b>{title}</b><p>{description}</p></div></div>
            ))}
          </Panel>
        </div>
      )}
    </>
  )
}

const reports = { 100: run100, 500: run500, 1000: run1000 } as const
export function Performance() {
  const [vus, setVus] = useState(100)
  const report = reports[vus as keyof typeof reports]
  return (
    <>
      <PageHead section="Operations" title="Performance testing" detail="Compare recorded k6 reports from the repository." />
      <Panel title="Recorded scenarios" subtitle="Historical k6 results">
        <div className="preset-list">
          {[10, 100, 500, 1000, 5000].map((count) => (
            <button key={count} aria-pressed={count === vus} onClick={() => setVus(count)}>{count.toLocaleString()} VUs</button>
          ))}
        </div>
      </Panel>
      {report ? (
        <div className="metric-grid three">
          <MetricCard label="Virtual users" value={String(vus)} unit="VUs" tone="violet" icon={Gauge} values={[]} note="k6 scenario" />
          <MetricCard label="Request throughput" value={displayMetric(report.metrics.http_reqs.values.rate)}
            unit="req/s" tone="cyan" icon={Activity} values={[]} note="Recorded run" />
          <MetricCard label="P95 latency" value={displayMetric(report.metrics.http_req_duration.values["p(95)"])}
            unit="ms" tone="green" icon={Clock3} values={[]} note="Recorded run" />
        </div>
      ) : <p className="telemetry-notice">There is no saved report for this scenario.</p>}
    </>
  )
}
