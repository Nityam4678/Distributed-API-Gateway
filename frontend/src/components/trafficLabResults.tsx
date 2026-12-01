import { useId, useState } from "react"
import { Badge, Panel } from "./common"
import { metricText } from "./observability"
import type { Job, Report } from "../services/trafficLab"

export function JobStatus({ state }: { state: Job["state"] }) {
  return <Badge tone={{ queued: "amber", running: "cyan", completed: "green", failed: "red", cancelled: "violet" }[state] as
    "amber" | "cyan" | "green" | "red" | "violet"}>{state.charAt(0).toUpperCase() + state.slice(1)}</Badge>
}

export function TestMetrics({ job }: { job: Job }) {
  const metrics = job.result ?? job.live
  const latency = [["P50", metrics?.latency.p50], ["P95", metrics?.latency.p95], ["P99", metrics?.latency.p99]] as const
  const peak = Math.max(1, ...latency.map(([, value]) => value ?? 0))
  const distribution = job.live?.instances
  const cache = job.live?.cache
  const calls = distribution ? Object.values(distribution).reduce((sum, count) => sum + count, 0) : 0
  const aggregate = [
    [job.finishedAt ? "Last observed VUs" : "Active VUs", metricText(job.live?.vus, "", 0)],
    [job.result ? "Run throughput" : "Throughput · last 5 seconds", metricText(metrics?.rps, " req/s")],
    ["Completed requests", metricText(metrics?.requests, "", 0)],
    ["Error rate excluding HTTP 429", metricText(metrics?.errorRate, "%", 2)],
    ["Rate limited · HTTP 429", metricText(metrics?.blocked, "", 0)],
    ["Cache hit ratio", metricText(cache?.hitRatio, "%", 2)],
  ]
  return <>
    <dl className="lab-metrics">{aggregate.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="lab-result-grid">
      <section aria-label="Latency distribution"><h4>Latency distribution</h4>
        <ul className="lab-bars">{latency.map(([name, value]) => <li key={name}>
          <span>{name}</span><span className="lab-track" aria-hidden="true"><i style={{ width: (value ?? 0) / peak * 100 + "%" }} /></span>
          <strong>{metricText(value, " ms", 2)}</strong></li>)}</ul>
      </section>
      <section aria-label="Gateway distribution"><h4>Gateway distribution</h4>
        <ul className="lab-bars">{(["gateway", "api1", "api2", "unobserved"] as const).map((instance) => <li key={instance}>
          <span>{instance === "unobserved" ? "Unknown" : instance}</span><span className="lab-track" aria-hidden="true"><i
            style={{ width: (calls && distribution ? distribution[instance] / calls * 100 : 0) + "%" }} /></span>
          <strong>{distribution ? `${distribution[instance].toLocaleString()} (${metricText(distribution[instance] / calls * 100, "%")})` : "Unavailable"}</strong>
        </li>)}</ul>
      </section>
    </div>
    <p className="muted">Cache hits {metricText(cache?.hits, "", 0)} · misses {metricText(cache?.misses, "", 0)} · errors {metricText(cache?.errors, "", 0)}</p>
    <p className="muted">Gateway shares count final responses observed by k6. Unknown responses had no gateway marker.</p>
  </>
}

const comparisons = [
  { label: "Throughput", unit: " req/s", changeUnit: " req/s", read: (run: Report) => run.result.rps },
  { label: "P50 latency", unit: " ms", changeUnit: " ms", read: (run: Report) => run.result.latency.p50 },
  { label: "P95 latency", unit: " ms", changeUnit: " ms", read: (run: Report) => run.result.latency.p95 },
  { label: "P99 latency", unit: " ms", changeUnit: " ms", read: (run: Report) => run.result.latency.p99 },
  { label: "Error rate", unit: "%", changeUnit: " pp", read: (run: Report) => run.result.errorRate },
]

export function CompareTests({ jobs, reports }: { jobs: Job[]; reports: Report[] }) {
  const id = useId()
  const [baseline, setBaseline] = useState("")
  const [candidate, setCandidate] = useState("")
  const runs: Report[] = [...jobs.flatMap((job) => job.state === "completed" && job.result ? [{
    id: job.id, label: `${job.config.vus.toLocaleString()} VUs · ${new Date(job.createdAt).toLocaleString()}`, config: job.config, result: job.result,
  }] : []), ...reports]
  const before = runs.find((run) => run.id === baseline)
  const after = runs.find((run) => run.id === candidate)
  return <Panel title="Compare completed tests" subtitle="Differences are candidate minus baseline. Check the run settings before interpreting a difference.">
    {runs.length < 2 ? <p className="muted">Two completed runs are required.</p> : <div className="lab-field-row">
      <label htmlFor={id + "-baseline"}>Baseline<select id={id + "-baseline"} value={baseline} onChange={(event) => setBaseline(event.target.value)}>
        <option value="">Select a run</option>{runs.map((run) => <option key={run.id} value={run.id} disabled={run.id === candidate}>{run.label}</option>)}
      </select></label>
      <label htmlFor={id + "-candidate"}>Candidate<select id={id + "-candidate"} value={candidate} onChange={(event) => setCandidate(event.target.value)}>
        <option value="">Select a run</option>{runs.map((run) => <option key={run.id} value={run.id} disabled={run.id === baseline}>{run.label}</option>)}
      </select></label>
    </div>}
    {before && after && <div className="table-scroll"><table>
      <thead><tr><th>Metric</th><th>Baseline</th><th>Candidate</th><th>Difference</th></tr></thead>
      <tbody>{comparisons.map(({ label, unit, changeUnit, read }) => {
        const a = read(before), b = read(after)
        const difference = a == null || b == null ? null : b - a
        return <tr key={label}><th scope="row">{label}</th><td>{metricText(a, unit, 2)}</td><td>{metricText(b, unit, 2)}</td>
          <td>{difference != null && difference >= 0.005 ? "+" : ""}{metricText(difference, changeUnit, 2)}</td></tr>
      })}</tbody>
    </table></div>}
  </Panel>
}
