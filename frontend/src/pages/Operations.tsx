import { useState } from "react"
import {
  Activity,
  Clock3,
  Database,
  Gauge,
  HardDrive,
  Layers3,
  Network,
  ShieldCheck,
} from "lucide-react"
import { Badge, Loading, Panel } from "../components/common"
import { MetricCard, PageHead, SignalChart } from "../components/telemetry"
import { useTelemetry } from "../hooks/useTelemetry"
import { instances } from "../services/demo"

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Balancing() {
  const { data } = useTelemetry()
  if (!data) return <Loading />
  const total = data.rate
  const rates = [Math.round(total * 0.34), Math.round(total * 0.33)]
  rates.push(total - rates[0] - rates[1])
  return (
    <>
      <PageHead
        section="Infrastructure"
        title="Load balancing"
        detail="Inspect traffic distribution across the Nginx upstream pool."
        range
      />
      <div className="wide-split">
        <Panel title="Instance distribution" subtitle="Latest mock requests per second">
          <div className="bars">
            {instances.map((s, i) => (
              <div className="bar-row" key={s}>
                <header>
                  <span>
                    <Network size={16} /> {s}
                  </span>
                  <code>{rates[i]} req/s</code>
                </header>
                <div className="track">
                  <i
                    style={{
                      width: (rates[i] / total) * 100 + "%",
                      background: ["#00d9ff", "#8b5cf6", "#10b981"][i],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Upstream configuration" subtitle="Default Nginx deployment">
          <Facts
            rows={[
              ["Algorithm", "Round robin"],
              ["Instances", "3"],
              ["Keepalive", "32"],
              ["Failure threshold", "3 / 10 s"],
              ["Upstream port", "3000"],
            ]}
          />
        </Panel>
      </div>
    </>
  )
}
const policies = {
  "Fixed window":
    "Counts requests within a fixed interval and resets the counter at the next window.",
  "Sliding window": "Tracks requests across a moving interval to smooth window-boundary bursts.",
  "Token bucket": "Refills tokens over time and admits requests while tokens remain.",
}
export function Limits() {
  const [policy, setPolicy] = useState<keyof typeof policies>("Fixed window")
  const { data } = useTelemetry()
  if (!data) return <Loading />
  const blocked = data.requests.filter((r) => r.status === 429)
  return (
    <>
      <PageHead
        section="Infrastructure"
        title="Rate limiting"
        detail="Inspect distributed Redis policies and sampled HTTP 429 responses."
      />
      <div className="wide-split">
        <Panel title="Limiter strategies" subtitle="Explore the available gateway algorithms">
          <div className="option-list">
            {(Object.keys(policies) as (keyof typeof policies)[]).map((p) => (
              <button key={p} aria-pressed={p === policy} onClick={() => setPolicy(p)}>
                <ShieldCheck size={17} />
                {p}
                {p === "Fixed window" && <Badge>Compose default</Badge>}
              </button>
            ))}
          </div>
          <div className="inspector">
            <h3>{policy}</h3>
            <p>{policies[policy]}</p>
          </div>
        </Panel>
        <Panel title="Blocked requests" subtitle="Mock capture">
          <div className="big-stat">
            {blocked.length}
            <small>HTTP 429</small>
          </div>
          {blocked.map((r) => (
            <div className="event" key={r.id}>
              <ShieldCheck size={16} />
              <div>
                <b>{r.path}</b>
                <p>
                  {r.time} UTC · {r.instance}
                </p>
              </div>
            </div>
          ))}
        </Panel>
      </div>
    </>
  )
}
export function Cache() {
  const { data } = useTelemetry()
  if (!data) return <Loading />
  return (
    <>
      <PageHead
        section="Infrastructure"
        title="Redis cache analytics"
        detail="Inspect cache efficiency and the gateway’s response caching policy."
        range
      />
      <div className="wide-split">
        <Panel title="Cache hit ratio" subtitle="Successful lookups as a share of cache traffic">
          <div className="chart-value green">
            {data.hit}
            <small>%</small>
          </div>
          <SignalChart samples={data.samples} field="hit" />
        </Panel>
        <Panel title="Cache policy" subtitle="Default Compose configuration">
          <Facts
            rows={[
              ["Cache store", "Redis 7.4"],
              ["Eligible method", "GET"],
              ["Default TTL", "60 seconds"],
              ["Invalidation", "On writes"],
              ["Cache status", "X-Cache"],
            ]}
          />
        </Panel>
      </div>
    </>
  )
}
const dbModes = {
  Standalone: [
    ["Deployment", "Default Compose"],
    ["Database", "MongoDB 7"],
    ["Endpoint", "mongodb:27017"],
  ],
  "Replica set": [
    ["Deployment", "Replica Compose"],
    ["Set", "rs0"],
    ["Members", "3"],
  ],
  Sharded: [
    ["Deployment", "Sharded Compose"],
    ["Shards", "2 replica sets"],
    ["Router", "mongos:27017"],
  ],
} satisfies Record<string, [string, string][]>
export function DatabasePage() {
  const [mode, setMode] = useState<keyof typeof dbModes>("Standalone")
  return (
    <>
      <PageHead
        section="Infrastructure"
        title="Database monitoring"
        detail="Explore MongoDB deployment topologies and the gateway’s indexed collections."
      />
      <div className="wide-split">
        <Panel title="Deployment topology" subtitle="Select a repository configuration">
          <div className="option-list">
            {(Object.keys(dbModes) as (keyof typeof dbModes)[]).map((m) => (
              <button key={m} onClick={() => setMode(m)} aria-pressed={m === mode}>
                <Database size={16} />
                {m}
              </button>
            ))}
          </div>
          <Facts rows={dbModes[mode]} />
        </Panel>
        <Panel title="Indexed collections" subtitle="Application models">
          {[
            {
              icon: Layers3,
              title: "Request logs",
              description: "Service, status, timestamp and request identifiers.",
            },
            {
              icon: HardDrive,
              title: "Refresh tokens",
              description: "Expiry TTL and per-user token lookups.",
            },
            { icon: Database, title: "Users", description: "Role and active-user queries." },
          ].map(({ icon: Icon, title, description }) => (
            <div key={title} className="event">
              <Icon size={17} />
              <div>
                <b>{title}</b>
                <p>{description}</p>
              </div>
            </div>
          ))}
        </Panel>
      </div>
    </>
  )
}
export function Performance() {
  const [vus, setVus] = useState(100)
  const { data } = useTelemetry()
  if (!data) return <Loading />
  const series = data.samples.map((s) => ({
    ...s,
    rate: Math.round((s.rate * vus) / 1000),
    latency: Math.round(s.latency * (1 + vus / 2500)),
  }))
  return (
    <>
      <PageHead
        section="Operations"
        title="Performance testing"
        detail="Preview sample performance profiles for the repository’s k6 scenarios."
      />
      <Panel title="Scenario preview" subtitle="Preset virtual users · simulated results">
        <div className="preset-list">
          {[10, 100, 500, 1000, 5000].map((n) => (
            <button key={n} aria-pressed={n === vus} onClick={() => setVus(n)}>
              {n.toLocaleString("en-US")} VUs
            </button>
          ))}
        </div>
      </Panel>
      <div className="metric-grid three">
        {[
          {
            label: "Virtual users",
            value: String(vus),
            unit: "VUs",
            tone: "violet" as const,
            icon: Gauge,
            values: series.map(() => vus),
            note: "Constant VU scenario",
          },
          {
            label: "Request throughput",
            value: String(series.at(-1)!.rate),
            unit: "req/s",
            tone: "cyan" as const,
            icon: Activity,
            values: series.map((s) => s.rate),
            note: "Latest mock sample",
          },
          {
            label: "Latency",
            value: String(series.at(-1)!.latency),
            unit: "ms",
            tone: "green" as const,
            icon: Clock3,
            values: series.map((s) => s.latency),
            note: "Latest mock sample",
          },
        ].map((item) => (
          <MetricCard key={item.label} {...item} />
        ))}
      </div>
      <Panel title="Throughput profile" subtitle={"Sample trace for " + vus + " virtual users"}>
        <SignalChart samples={series} />
      </Panel>
    </>
  )
}
