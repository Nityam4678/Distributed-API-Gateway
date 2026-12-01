import { useId } from "react"
import {
  Activity,
  Clock3,
  Database,
  ShieldCheck,
  Server,
  CheckCircle,
  type LucideIcon,
} from "lucide-react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import type { Sample, Metrics, Tone, TimeRange } from "../types/telemetry"
import { useWorkspace } from "../stores/workspace"
import { displayMetric } from "./observability"

export function PageHead({
  title,
  detail,
  section,
  range = false,
}: {
  title: string
  detail: string
  section: string
  range?: boolean
}) {
  const state = useWorkspace()
  return (
    <header className="page-head">
      <div>
        <div className="eyebrow">
          <span className="marker" />
          {section}
        </div>
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      <div className="head-controls">
        {range && (
          <label className="range-control">
            <Clock3 size={14} />
            <select
              aria-label="Time window"
              value={state.range}
              onChange={(e) => state.setRange(e.target.value as TimeRange)}
            >
              <option value="1h">Last hour</option>
              <option value="6h">Last 6 hours</option>
              <option value="24h">Last 24 hours</option>
            </select>
          </label>
        )}
      </div>
    </header>
  )
}
export function MetricCard({
  label,
  value,
  unit,
  tone,
  icon: Icon,
  values,
  note,
}: {
  label: string
  value: string
  unit: string
  tone: Tone
  icon: LucideIcon
  values: (number | null)[]
  note: string
}) {
  const available = values.filter((value): value is number => value !== null)
  const min = Math.min(...available), max = Math.max(...available)
  const points = values.map((value, index) => {
    if (value === null) return ""
    const x = (index * 86) / Math.max(1, values.length - 1)
    const y = 28 - ((value - min) * 22) / (max - min || 1)
    return (index > 0 && values[index - 1] !== null ? "L" : "M") + x + "," + y
  }).join(" ")
  return (
    <article className={"metric " + tone}>
      <div className="metric-label">
        <span className="instrument">
          <Icon size={16} />
        </span>
        {label}
      </div>
      <div className="metric-mid">
        <strong className={value === "Unavailable" ? "metric-unavailable" : undefined}>{value}</strong>
        {value !== "Unavailable" && <span>{unit}</span>}
      </div>
      <div className="metric-foot">
        <span>{note}</span>
        <svg aria-hidden="true" viewBox="0 0 88 31">
          <path
            d={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </article>
  )
}
export function MetricStrip({ metrics, samples, active }: { metrics?: Metrics; samples: Sample[]; active: number | null }) {
  const cards = [
    { field: "rate", label: "Request rate", unit: "req/s", tone: "cyan", icon: Activity, note: "Five-minute rate" },
    { field: "success", label: "Success rate", unit: "%", tone: "green", icon: CheckCircle, note: "Share of HTTP 2xx responses" },
    { field: "p95", label: "P95 latency", unit: "ms", tone: "violet", icon: Clock3, note: "Five-minute histogram" },
    { field: "hit", label: "Cache hit ratio", unit: "%", tone: "green", icon: Database, note: "Share of cache lookups" },
    { field: "error", label: "Server error rate", unit: "%", tone: "amber", icon: ShieldCheck, note: "Share of HTTP 5xx responses" },
  ] as const
  return (
    <div className="metric-grid">
      {cards.map(({ field, ...card }) => <MetricCard key={field} {...card}
        value={metrics?.[field] == null ? "Unavailable" : displayMetric(metrics[field], 2)} values={samples.map((sample) => sample[field])} />)}
      <MetricCard label="Total requests" icon={Activity} tone="cyan" unit="" value={metrics?.requests == null ? "Unavailable" : displayMetric(metrics.requests, 0)} values={[]} note="Selected window" />
      <MetricCard label="Active gateway instances" icon={Server} tone="green" unit="" value={active == null ? "Unavailable" : String(active)} values={[]} note="Reporting to Prometheus" />
      <MetricCard label="Blocked requests" icon={ShieldCheck} tone="amber" unit="" value={metrics?.blockedCount == null ? "Unavailable" : displayMetric(metrics.blockedCount, 0)} values={[]} note="Limiter rejections in window" />
    </div>
  )
}

export function SignalChart({
  samples,
  field = "rate",
}: {
  samples: Sample[]
  field?: keyof Omit<Sample, "time">
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "") + field
  const latency = field === "p50" || field === "p95" || field === "p99"
  const color = latency ? "#a78bfa" : field === "hit" ? "#34d6aa" : "#00d9ff"
  const unit = latency ? "ms" : field === "hit" || field === "error" || field === "success" ? "%" : "req/s"
  const timeLabel = (time: number) => new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  if (!samples.some((sample) => sample[field] !== null)) {
    return <p className="telemetry-notice">No samples for this metric and time window.</p>
  }
  return (
    <div
      className="chart"
      role="img"
      aria-label={`${field} trend from ${timeLabel(samples[0].time)} to ${timeLabel(samples[samples.length - 1].time)}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={samples} margin={{ top: 12, right: 12, left: -22, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.27} />
              <stop offset="98%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#243143" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey="time"
            tickFormatter={timeLabel}
            interval="preserveStartEnd"
            minTickGap={30}
            tickMargin={9}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#9baac0", fontSize: 10 }}
          />
          <YAxis
            tickCount={4}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#9baac0", fontSize: 10 }}
            domain={["auto", "auto"]}
          />
          <Tooltip
            labelFormatter={(time) => timeLabel(Number(time))}
            contentStyle={{
              background: "#111b2a",
              border: "1px solid #344155",
              borderRadius: 8,
              color: "#e4edf9",
            }}
            itemStyle={{ color }}
          />
          <Area
            type="monotone"
            dataKey={field}
            name={unit}
            isAnimationActive={false}
            stroke={color}
            strokeWidth={2.4}
            fill={`url(#${id})`}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
