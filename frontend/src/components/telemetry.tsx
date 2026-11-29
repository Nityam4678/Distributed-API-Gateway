import { useId } from "react"
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock3,
  Database,
  ShieldCheck,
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
import type { Sample, Snapshot, Tone, TimeRange } from "../types/telemetry"
import { useWorkspace } from "../stores/workspace"
import { MockTag, Tip } from "./common"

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
        <MockTag />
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
  values: number[]
  note: string
}) {
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = values
    .map((v, i) => `${(i * 86) / (values.length - 1)},${28 - ((v - min) * 22) / (max - min || 1)}`)
    .join(" ")
  return (
    <article className={"metric " + tone}>
      <div className="metric-label">
        <span className="instrument">
          <Icon size={16} />
        </span>
        {label}
      </div>
      <div className="metric-mid">
        <strong>{value}</strong>
        <span>{unit}</span>
      </div>
      <div className="metric-foot">
        <span>{note}</span>
        <svg aria-hidden="true" viewBox="0 0 88 31">
          <polyline
            points={points}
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
export function MetricStrip({ data }: { data: Snapshot }) {
  return (
    <div className="metric-grid">
      <MetricCard
        label="Request rate"
        value={data.rate.toLocaleString("en-US")}
        unit="req/s"
        tone="cyan"
        icon={Activity}
        values={data.samples.map((s) => s.rate)}
        note="Latest sample"
      />
      <MetricCard
        label="P95 latency"
        value={String(data.p95)}
        unit="ms"
        tone="violet"
        icon={Clock3}
        values={data.samples.map((s) => s.latency)}
        note="Window percentile"
      />
      <MetricCard
        label="Cache hit ratio"
        value={String(data.hit)}
        unit="%"
        tone="green"
        icon={Database}
        values={data.samples.map((s) => s.hit)}
        note="Redis responses"
      />
      <MetricCard
        label="Error rate"
        value={data.error.toFixed(2)}
        unit="%"
        tone="amber"
        icon={ShieldCheck}
        values={data.samples.map((s) => s.error)}
        note="Failed responses"
      />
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
  const color = field === "latency" ? "#a78bfa" : field === "hit" ? "#34d6aa" : "#00d9ff"
  const unit = field === "rate" ? "req/s" : field === "hit" ? "%" : "ms"
  return (
    <div
      className="chart"
      role="img"
      aria-label={`Mock ${field} trend, ${samples[0].time} to ${samples[samples.length - 1].time}, latest ${samples[samples.length - 1][field]} ${unit}`}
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
export function TrendSummary({ samples }: { samples: Sample[] }) {
  const change = (samples[samples.length - 1].rate / samples[0].rate - 1) * 100
  const Icon = change >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <Tip text="Change between the first and last mock samples">
      <span className="delta">
        <Icon size={13} />
        {Math.abs(change).toFixed(1)}%
      </span>
    </Tip>
  )
}
