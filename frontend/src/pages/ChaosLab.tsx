import { lazy, Suspense, useEffect, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { Activity, Box, Play, ShieldAlert, Square } from "lucide-react"
import { Badge, Loading, Panel } from "../components/common"
import { Button } from "../components/ui/button"
import { metricText } from "../components/observability"
import { PageHead } from "../components/telemetry"
import { byId, statusColors, type ComponentNode } from "../scenes/infrastructure/graph"
import { InfrastructureMap } from "../scenes/infrastructure/InfrastructureMap"
import { useMonitoringSession } from "../stores/monitoringSession"
import { chaosRequest, scenarios, type ChaosConfig, type Experiment, type Measurement, type Phase, type Scenario, type Selection } from "../services/chaos"
import type { Edge, NodeId, Status } from "../types/telemetry"
import "./infrastructure.css"

const Infrastructure = lazy(() => import("./Infrastructure"))
const allScenarios = Object.fromEntries(Object.entries(scenarios).map(([id, { targets }]) => [id, targets])) as Record<Scenario, NodeId[]>
const phases = ["before", "during", "after"] as const
const pending = (report: Experiment) => phases.some((phase) => phase === report.stage)
const localTime = (time: number | null) => time == null ? "Unavailable" : new Date(time).toLocaleString()
const message = (error: unknown) => error instanceof Error ? error.message : "Unable to reach the coordinator."
const phaseLabels = { before: "Measuring baseline", during: "Fault window", after: "Checking recovery", completed: "Completed", cancelled: "Cancelled", failed: "Failed" }

function ScenarioForm({ allowed, minimum, maximum, busy, locked, simulation, onStart }: {
  allowed: Partial<Record<Scenario, NodeId[]>>; minimum: number; maximum: number; busy: boolean; locked: boolean
  simulation?: boolean; onStart: (input: Selection) => void
}) {
  const [scenario, setScenario] = useState<Scenario>("gateway-offline")
  const choices = allowed[scenario] ?? []
  const [selected, setSelected] = useState<NodeId>("api1")
  const [duration, setDuration] = useState("15")
  const target = choices.includes(selected) ? selected : choices[0]
  function submit(event: FormEvent) {
    event.preventDefault()
    if (target) onStart({ scenario, target, seconds: Number(duration) })
  }
  return <form className="lab-form" onSubmit={submit}>
    <div className="lab-field-row">
      <label>Scenario<select value={scenario} onChange={(event) => setScenario(event.target.value as Scenario)} disabled={locked}>
        {(Object.keys(allowed) as Scenario[]).map((option) => <option key={option} value={option}>{scenarios[option].label}</option>)}
      </select></label>
      <label>Affected node<select value={target} onChange={(event) => setSelected(event.target.value as NodeId)} disabled={locked}>
        {choices.map((option) => <option key={option} value={option}>{byId[option].name}</option>)}
      </select></label>
    </div>
    <small className="muted">{scenarios[scenario].description}</small>
    <label>Fault duration in seconds<input type="number" required min={minimum} max={maximum} step={1} value={duration}
      disabled={locked} onChange={(event) => setDuration(event.target.value)} /></label>
    <Button type="submit" variant="primary" disabled={busy || locked || !target}><Play size={15} />
      {busy ? "Preparing…" : simulation ? "Run simulation" : "Run controlled experiment"}</Button>
  </form>
}

const virtualNodes: NodeId[] = ["nginx", "gateway", "api1", "api2", "catalog", "redis", "mongodb"]
const virtualLinks: Edge[] = (["gateway", "api1", "api2"] as const).flatMap((id) => [
  { id: `nginx-${id}`, from: "nginx", to: id, kind: "Ingress" },
  { id: `${id}-catalog`, from: id, to: "catalog", kind: "Upstream" },
  { id: `${id}-redis`, from: id, to: "redis", kind: "Storage" },
  { id: `${id}-mongodb`, from: id, to: "mongodb", kind: "Storage" },
])
type VirtualRun = Selection & { expiresAt: number }
function Simulation() {
  const [run, setRun] = useState<VirtualRun>()
  const [now, setNow] = useState(Date.now)
  const [outcome, setOutcome] = useState("")
  const [selected, setSelected] = useState<NodeId | null>(null)
  useEffect(() => {
    if (!run) return
    const timer = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= run.expiresAt) { setOutcome(`${byId[run.target].name} recovered in the virtual topology.`); setRun(undefined) }
    }, 250)
    return () => window.clearInterval(timer)
  }, [run])
  const seconds = run ? Math.max(0, Math.ceil((run.expiresAt - now) / 1000)) : 0
  const statusFor = (id: NodeId): Status => id === run?.target
    ? run.scenario === "gateway-offline" || run.scenario === "catalog-offline" ? "offline" : "degraded"
    : id === "api1" && (run?.target === "redis" || run?.target === "mongodb") ? "degraded" : "healthy"
  const nodes: ComponentNode[] = virtualNodes.map((id) => {
    const status = statusFor(id)
    return { ...byId[id], id, status, origin: "deployment", instance: "Simulation", metrics: null,
      color: status === "healthy" ? byId[id].color : statusColors[status] }
  })
  return <>
    <Panel title="Simulate a failure" action={<Badge tone="violet">Simulation</Badge>}>
      <ScenarioForm allowed={allScenarios} minimum={5} maximum={60} busy={false} locked={Boolean(run)} simulation onStart={(input) => {
        const start = Date.now()
        setNow(start)
        setRun({ ...input, expiresAt: start + input.seconds * 1000 })
        setSelected(input.target)
        setOutcome(`${scenarios[input.scenario].label} applied in the virtual topology.`)
      }} />
      {run && <Button className="chaos-stop" onClick={() => { setRun(undefined); setOutcome("Virtual topology restored.") }}><Square size={14} /> End simulation</Button>}
    </Panel>
    <Panel title="Virtual topology" action={<Badge tone="violet">Simulation</Badge>}
      subtitle="This browser-only model uses no live services, requests, or measurements.">
      <InfrastructureMap nodes={nodes} links={virtualLinks} selected={selected} select={setSelected} labels />
      {selected && <p className="muted">{byId[selected].name} · Simulated {statusFor(selected)}</p>}
      {run && <p className="muted">Simulated time remaining {seconds}s</p>}
      {outcome && <p className="telemetry-notice" role="status">Simulation · {outcome}</p>}
    </Panel>
  </>
}

const measurementRows: [string, (value: Measurement) => string][] = [
  ["Probe requests", (value) => String(value.requests)],
  ["HTTP 5xx or transport failures", (value) => String(value.errors)],
  ["Error rate", (value) => metricText(value.errorRate, "%", 2)],
  ["P95 response latency", (value) => metricText(value.p95Ms, " ms", 2)],
  ["Target healthy checks", (value) => value.healthChecks ? `${value.healthyChecks} / ${value.healthChecks}` : "Unavailable"],
  ["Final responses · Gateway", (value) => String(value.gatewayResponses.gateway)],
  ["Final responses · API1", (value) => String(value.gatewayResponses.api1)],
  ["Final responses · API2", (value) => String(value.gatewayResponses.api2)],
  ["Unknown responder", (value) => String(value.unknownGateway)],
]

function Report({ experiment }: { experiment: Experiment }) {
  const { measurements, config } = experiment
  const baseline = measurements.before?.errorRate
  const during = measurements.during?.errorRate
  const delta = baseline != null && during != null ? during - baseline : null
  const facts = [
    ["Affected node", byId[config.target].name], ["Fault started", localTime(experiment.startedAt)],
    ["Fault ended", localTime(experiment.endedAt)], ["Recovery confirmation", experiment.recoveryMs == null && experiment.finishedAt
      ? "Not confirmed" : metricText(experiment.recoveryMs, " ms", 0)],
    ["Error rate change during fault", delta == null ? "Unavailable" : (delta >= 0.005 ? "+" : "") + metricText(delta, " pp", 2)],
  ]
  return <Panel title="Before, during and after" subtitle="Measured Catalog GET probes through Nginx and direct health checks for the affected node.">
    <dl className="lab-metrics">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="table-scroll"><table><thead><tr><th scope="col">Measurement</th><th scope="col">Before</th><th scope="col">During</th><th scope="col">After</th></tr></thead>
      <tbody>{measurementRows.map(([label, read]) => <tr key={label}><th scope="row">{label}</th>{phases.map((phase) => <td key={phase}>
        {measurements[phase] ? read(measurements[phase]) : "Unavailable"}</td>)}</tr>)}</tbody></table></div>
    <p className="muted">Probe responses identify the final responding gateway when available. These counts do not identify intermediate retry paths.</p>
    <details className="chaos-audit"><summary>Audit log</summary><ol>{experiment.audit.map(({ action, actor, at }, index) => <li key={index}>
      {localTime(at)} · {action.replaceAll("_", " ")} · <code>{actor}</code></li>)}</ol></details>
  </Panel>
}

function Experiments({ token, generation, config }: { token: string; generation: number; config: Extract<ChaosConfig, { enabled: true }> }) {
  const client = useQueryClient()
  const queryKey = ["chaos", generation, "experiments"] as const
  const { data, isPending, isError, error: queryError } = useQuery({ queryKey,
    queryFn: ({ signal }) => chaosRequest<Experiment[]>("experiments", token, undefined, signal),
    refetchInterval: (query) => query.state.data?.some(pending) ? 1500 : 5000, retry: 1, gcTime: 0 })
  const [selected, setSelected] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [scene, showScene] = useState(false)
  const reports = data ?? []
  const experiment = reports.find(({ id }) => selected === id) ?? reports[0]
  async function submit(path: string, input: Selection | Record<string, never>) {
    setError(""); setBusy(true)
    try {
      const result = await chaosRequest<Experiment>(path, token, input)
      client.setQueryData<Experiment[]>(queryKey, (previous) => [result, ...(previous ?? []).filter(({ id }) => id !== result.id)])
      setSelected(result.id)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false); void client.invalidateQueries({ queryKey }) }
  }
  return <>
    <div className="lab-workbench">
      <Panel title="Configure a local fault" action={<Badge tone="amber">Controlled experiment</Badge>}>
        <ScenarioForm allowed={config.scenarios} minimum={config.minSeconds} maximum={config.maxSeconds} busy={busy}
          locked={reports.some(pending)} onStart={(input) => void submit("experiments", input)} />
        {!config.mongo && <p className="muted">MongoDB faults require the standalone MongoDB opt-in.</p>}
      </Panel>
      <Panel title="Experiment history">
        {isPending && <Loading />}
        {isError && <p className="lab-error" role="status">{message(queryError)}</p>}
        {error && <p className="lab-error" role="alert">{error}</p>}
        {!isPending && !isError && !experiment && <p className="muted">No experiments recorded.</p>}
        {experiment && <>
          <label className="lab-run-select">Experiment<select value={experiment.id} onChange={(event) => setSelected(event.target.value)}>
            {reports.map((report) => <option key={report.id} value={report.id}>{localTime(report.createdAt)} · {scenarios[report.config.scenario].label}</option>)}
          </select></label>
          <div className="lab-response-line"><Badge tone={experiment.stage === "failed" ? "red" : experiment.stage === "completed" ? "green" : "amber"}>
            {phaseLabels[experiment.stage]}</Badge><code>{experiment.id}</code></div>
          {experiment.reason && <p className="muted">{experiment.reason}</p>}
          {experiment.expiresAt && pending(experiment) && <p className="muted">Fault lease ends {localTime(experiment.expiresAt)}.</p>}
          {experiment.canCancel && (experiment.stage === "before" || experiment.stage === "during") && <Button disabled={busy}
            onClick={() => void submit(`experiments/${encodeURIComponent(experiment.id)}/cancel`, {})}><Square size={14} /> Cancel and roll back</Button>}
        </>}
      </Panel>
    </div>
    {experiment && <Report experiment={experiment} />}
    <Panel title="Observed infrastructure" subtitle="Node health and traffic come from gateway health checks and live telemetry."
      action={<Button aria-expanded={scene} onClick={() => showScene(!scene)}><Box size={15} />{scene ? "Hide 3D" : "Show 3D"}</Button>}>
      {scene ? <Suspense fallback={<Loading />}><Infrastructure embedded /></Suspense>
        : <Button asChild variant="ghost"><Link to="/infrastructure">Open infrastructure view</Link></Button>}
    </Panel>
  </>
}

function Controlled() {
  const { token, generation } = useMonitoringSession()
  const { isPending, isError, error, data } = useQuery({ queryKey: ["chaos", generation, "config"], enabled: Boolean(token),
    queryFn: ({ signal }) => chaosRequest<ChaosConfig>("config", token!, undefined, signal), retry: false, gcTime: 0 })
  if (!token) return <Panel title="Monitoring access required"><Button asChild><Link to="/settings">Connect administrator token</Link></Button></Panel>
  if (isPending) return <Loading />
  if (isError) return <Panel title="Controlled experiments unavailable"><p role="alert" className="lab-error">{message(error)}</p></Panel>
  if (!data?.enabled) return <Panel title="Controlled experiments disabled"><p className="muted">Start the explicitly enabled local chaos overlay to run controlled faults.</p></Panel>
  return <Experiments key={generation} token={token} generation={generation} config={data} />
}

export default function ChaosLab() {
  const [simulation, setSimulation] = useState(true)
  return <>
    <PageHead section="Operations" title="Chaos Laboratory" detail="Exercise gateway resilience and observe recovery in an isolated test stack." />
    <div className="lab-switch lab-navigation" aria-label="Chaos Laboratory mode">
      <button type="button" aria-pressed={simulation} onClick={() => setSimulation(true)}><Activity size={16} /> Simulation</button>
      <button type="button" aria-pressed={!simulation} onClick={() => setSimulation(false)}><ShieldAlert size={16} /> Controlled experiments</button>
    </div>
    {simulation ? <Simulation /> : <Controlled />}
  </>
}
