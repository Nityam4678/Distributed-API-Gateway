import { useState } from "react"
import { Activity, Clock3, Gauge, Network } from "lucide-react"
import { Panel } from "../components/common"
import { MetricCard, PageHead, SignalChart } from "../components/telemetry"
import { DataState, HealthBadge, displayMetric, metricText } from "../components/observability"
import { useObservability } from "../hooks/useObservability"
import { byId } from "../scenes/infrastructure/graph"
import { LimiterSimulation } from "../components/limiterSimulation"
import { Button } from "../components/ui/button"
import type { ExplainStats } from "../types/telemetry"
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
      <PageHead section="Infrastructure" title="Load balancing" detail="Inspect actual traffic distribution across gateway instances." range />
      <DataState query={query} source={query.data?.source} />
      {instances && (
        <>
          <Panel title="Instance distribution" subtitle="Share of the five-minute request rate">
            <div className="bars">
              {instances.map(({ id, instance, status, metrics }) => (
                <div className="bar-row" key={id}>
                  <header>
                    <span><Network size={16} /> {instance} <HealthBadge status={status} /></span>
                    <code>{metricText(metrics?.rate, " req/s")} · {metricText(metrics?.trafficShare, "%")}</code>
                  </header>
                  {metrics?.trafficShare != null && <div className="track"><i style={{
                    width: Math.min(metrics.trafficShare, 100) + "%", background: byId[id].color,
                  }} /></div>}
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Gateway instances" subtitle="Counts use the selected window. Latency and error rates use the latest five minutes.">
            <div className="table-scroll"><table>
              <thead><tr><th>Instance</th><th>Requests</th><th>P95 latency</th><th>HTTP 5xx rate</th><th>Availability</th></tr></thead>
              <tbody>{instances.map(({ id, instance, status, metrics }) => <tr key={id}>
                <td>{instance}</td><td>{metricText(metrics?.requests, "", 0)}</td>
                <td>{metricText(metrics?.latency, " ms")}</td><td>{metricText(metrics?.error, "%", 2)}</td><td><HealthBadge status={status} /></td>
              </tr>)}</tbody>
            </table></div>
          </Panel>
        </>
      )}
    </>
  )
}

export function Limits() {
  const query = useObservability("rate-limits")
  const series = useObservability("timeseries")
  const data = query.data
  return (
    <>
      <PageHead section="Infrastructure" title="Rate limiting" detail="Inspect limiter decisions and production thresholds." range />
      <DataState query={query} source={data?.source} />
      {query.authorized && (
        <>
          <div className="wide-split">
            <Panel title="Observed limiter decisions" subtitle="Prometheus counters for the selected window">
              <Facts rows={[
                ["Allowed", metricText(data?.metrics.allowedCount, "", 0)],
                ["Blocked by quota", metricText(data?.metrics.blockedCount, "", 0)],
                ["Blocked per second", metricText(data?.metrics.blockedRate, " req/s", 2)],
                ...(data?.blockedReasons ?? []).map(({ reason, count }): [string, string] => [
                  reason === "rate_limit" ? "Quota exceeded" : "Limiter dependency unavailable", metricText(count, "", 0),
                ]),
              ]} />
              {data?.blockedByService.length ? <div className="table-scroll"><table>
                <thead><tr><th>Service</th><th>Quota rejections</th></tr></thead>
                <tbody>{data.blockedByService.map(({ id, count }) => <tr key={id}><td>{byId[id]?.name ?? id}</td><td>{metricText(count, "", 0)}</td></tr>)}</tbody>
              </table></div> : null}
            </Panel>
            <Panel title="Active thresholds" subtitle="Configuration of the serving gateway">
              <Facts rows={[
                ["Limiter", data ? data.policy.enabled ? "Enabled" : "Disabled" : "Unavailable"],
                ["Algorithm", data?.policy.algorithm ?? "Unavailable"],
                ["Request or token limit", metricText(data?.policy.limit, "", 0)],
                ["Window or refill interval", metricText(data?.policy.windowMs == null ? null : data.policy.windowMs / 1000, " s")],
              ]} />
            </Panel>
          </div>
          <Panel title="Quota rejection trend">
            <DataState query={series} source={series.data?.source} />
            {series.data && <SignalChart samples={series.data.points} field="blockedRate" />}
          </Panel>
          <LimiterSimulation />
        </>
      )}
    </>
  )
}

export function Cache() {
  const query = useObservability("cache")
  const trend = useObservability("timeseries")
  const ttl = useObservability("cache/ttl")
  const data = query.data
  return (
    <>
      <PageHead section="Infrastructure" title="Redis cache analytics" detail="Inspect cache outcomes, Redis activity, and observed expiration times." range />
      <DataState query={query} source={data?.source} />
      {query.authorized && (
        <>
          <div className="wide-split">
            <Panel title="Cache hit ratio" subtitle="Hits as a share of recorded lookups">
              <div className="chart-value green">{metricText(data?.metrics.hit, "%")}</div>
              <DataState query={trend} source={trend.data?.source} />
              {trend.data && <SignalChart samples={trend.data.points} field="hit" />}
            </Panel>
            <Panel title="Cache activity">
              <Facts rows={[
                ["Hits in window", metricText(data?.metrics.cacheHits, "", 0)],
                ["Misses in window", metricText(data?.metrics.cacheMisses, "", 0)],
                ["Redis operations", metricText(data?.metrics.redisOperations, " /s", 2)],
                ["Observed Redis errors", metricText(data?.metrics.redisErrors, " /s", 2)],
                ["Configured TTL", metricText(data?.policy.ttlSeconds, " s", 0)],
                ["Cache", data ? data.policy.enabled ? "Enabled" : "Disabled" : "Unavailable"],
              ]} />
            </Panel>
          </div>
          <Panel title="Observed key expiration" subtitle="Bounded sample of up to 20 cache entries">
            <DataState query={ttl} />
            {ttl.data?.available ? <Facts rows={[
              ["Keys sampled", metricText(ttl.data.sampled, "", 0)],
              ["Keys with expiration", metricText(ttl.data.expiring, "", 0)],
              ["Persistent keys in sample", metricText(ttl.data.persistent, "", 0)],
              ["Expired before inspection", metricText(ttl.data.expired, "", 0)],
              ["Shortest remaining TTL", metricText(ttl.data.min, " s", 0)],
              ["Longest remaining TTL", metricText(ttl.data.max, " s", 0)],
            ]} /> : ttl.data ? <p className="telemetry-notice">Redis TTL sampling unavailable.</p> : null}
          </Panel>
        </>
      )}
    </>
  )
}

const explainRows: [keyof ExplainStats, string, string][] = [
  ["executionTimeMillis", "Execution time", " ms"], ["nReturned", "Documents returned", ""],
  ["totalKeysExamined", "Keys examined", ""], ["totalDocsExamined", "Documents examined", ""],
  ["stage", "Winning stage", ""], ["indexName", "Index used", ""],
]

function explainValue(summary: ExplainStats | null, key: keyof ExplainStats, unit: string) {
  const value = summary?.[key]
  return typeof value === "number" ? metricText(value, unit, 0) : value ?? "Unavailable"
}

export function DatabasePage() {
  const status = useObservability("database")
  const [collection, setCollection] = useState("logs")
  const comparison = useObservability("database/compare", false, { collection })
  const topology = status.data
  const data = comparison.data
  return (
    <>
      <PageHead section="Infrastructure" title="Database monitoring" detail="Inspect MongoDB topology and compare execution plans." />
      <DataState query={status} />
      {status.authorized && (
        <>
          <Panel title="Observed MongoDB topology">
            <Facts rows={[
              ["Deployment mode", topology?.mode === "replica" ? "Replica set" : topology?.mode === "sharded" ? "Sharded" : topology?.mode === "standalone" ? "Standalone" : "Unavailable"],
              ...(topology?.mode === "replica" ? [
                ["Members", metricText(topology.replica?.members, "", 0)],
                ["Healthy members", metricText(topology.replica?.healthy, "", 0)],
                ["Primary members", metricText(topology.replica?.primary, "", 0)],
                ["Secondary members", metricText(topology.replica?.secondary, "", 0)],
              ] as [string, string][] : []),
              ...(topology?.mode === "sharded" ? [["Shards", metricText(topology.sharding?.shards, "", 0)]] as [string, string][] : []),
            ]} />
          </Panel>
          <Panel title="Query plan comparison" subtitle="Execution statistics for the same filter with planner choice and a forced collection scan">
            <div className="filters">
              <label>Collection <select value={collection} onChange={(event) => setCollection(event.target.value)}>
                <option value="logs">Logs</option><option value="users">Users</option>
              </select></label>
              <Button disabled={comparison.isFetching} onClick={() => void comparison.refetch()}>
                {comparison.isFetching ? "Running comparison" : "Run comparison"}
              </Button>
            </div>
            {comparison.isError && <p className="telemetry-notice">Execution statistics unavailable.</p>}
            {data && <><p className="telemetry-notice">Filter <code>{JSON.stringify(data.filter)}</code> · Limit {data.limit}</p>
            <div className="table-scroll"><table>
              <thead><tr><th>Statistic</th><th>Planner-selected query</th><th>Forced scan</th></tr></thead>
              <tbody>{explainRows.map(([key, label, unit]) => <tr key={key}>
                <td>{label}</td><td>{explainValue(data.planner, key, unit)}</td><td>{explainValue(data.scan, key, unit)}</td>
              </tr>)}</tbody>
            </table></div></>}
          </Panel>
        </>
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
