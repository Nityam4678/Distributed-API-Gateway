import { lazy, Suspense, useEffect, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Activity, Box, FlaskConical, Play, Send, Square, Terminal } from "lucide-react"
import { Link, useSearchParams } from "react-router-dom"
import { Badge, EmptyState, Loading, Panel } from "../components/common"
import { metricText } from "../components/observability"
import { PageHead } from "../components/telemetry"
import { TraceWaterfall } from "../components/traceWaterfall"
import { CompareTests, JobStatus, TestMetrics } from "../components/trafficLabResults"
import { Button } from "../components/ui/button"
import { useObservability } from "../hooks/useObservability"
import { useLiveTelemetry } from "../hooks/useLiveTelemetry"
import { readObservability } from "../services/observability"
import { labError, LabError, labRequest, pending, type Job, type LabConfig, type PlaygroundResponse, type TestConfig } from "../services/trafficLab"
import { useMonitoringSession } from "../stores/monitoringSession"
import type { RequestTelemetryEvent, TelemetryEvent } from "../types/liveTelemetry"

const Infrastructure = lazy(() => import("./Infrastructure"))
type Settings = Extract<LabConfig, { enabled: true }>
type Session = { token: string; generation: number }

function RequestTrace({ id, traceId, live, session }: { id: string; traceId: string | null; live: TelemetryEvent[]; session: Session }) {
  const [expired, setExpired] = useState(false)
  const [observed, setObserved] = useState<RequestTelemetryEvent[]>([])
  useEffect(() => {
    const timer = window.setTimeout(() => setExpired(true), 15_000)
    return () => window.clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (!traceId) return
    const matching = live.filter((event): event is RequestTelemetryEvent => event.type !== "service.status_changed" && event.requestId === traceId)
    if (!matching.length) return
    setObserved((previous) => {
      const events = new Map(previous.map((event) => [event.eventId, event]))
      matching.forEach((event) => events.set(event.eventId, event))
      return events.size === previous.length ? previous : [...events.values()].sort((a, b) => a.sequence - b.sequence).slice(0, 24)
    })
  }, [traceId, live])
  const request = useQuery({
    queryKey: ["traffic-lab", session.generation, "trace-lookup", id],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ requestId: traceId || id, range: "1h", limit: "10" })
      const result = await readObservability("requests", session.token, "?" + params, signal)
      return result.items[0] ?? null
    },
    refetchInterval: (query) => !query.state.data && !expired ? 1500 : false,
    gcTime: 0, retry: false,
  })
  const row = request.data
  const trace = useObservability("requestTrace", Boolean(row?.traceId), {}, row?.id)
  const merged = new Map(observed.map((event) => [event.eventId, event]))
  trace.data?.events.forEach((event) => merged.set(event.eventId, event))
  return <section className="lab-trace" aria-label="Request correlation">
    <Button asChild><Link to={"/requests?requestId=" + encodeURIComponent(traceId || id)}>Locate in request explorer</Link></Button>
    {merged.size || trace.data ? <TraceWaterfall events={[...merged.values()].sort((a, b) => a.sequence - b.sequence)} />
      : <p className="muted" role="status">{trace.isError || row && !row.traceId || expired
        ? "Trace unavailable. Capture depends on telemetry sampling and delivery."
        : "Looking up the recorded request and trace…"}</p>}
  </section>
}

function Playground({ settings, session }: { settings: Settings; session: Session }) {
  const [routeId, setRoute] = useState(settings.routes[0].id)
  const route = settings.routes.find(({ id }) => id === routeId) ?? settings.routes[0]
  const [method, setMethod] = useState(route.methods[0])
  const [query, setQuery] = useState<Record<string, string>>({})
  const [body, setBody] = useState('{\n  "message": "Hello from Nexus"\n}')
  const [authorization, setAuthorization] = useState("none")
  const [serviceToken, setServiceToken] = useState("")
  const [result, setResult] = useState<PlaygroundResponse>()
  const [error, setError] = useState("")
  const [sending, setSending] = useState(false)
  const [tab, setTab] = useState<"body" | "headers">("body")
  const { events: live } = useLiveTelemetry()
  async function send(event: FormEvent) {
    event.preventDefault()
    setError("")
    setResult(undefined)
    let json: unknown
    if (method === "POST") {
      try { json = JSON.parse(body) } catch { setError("The request body must be valid JSON."); return }
    }
    const token = !route.auth ? undefined : authorization === "monitoring" ? session.token : authorization === "custom" ? serviceToken.trim() : undefined
    if (route.auth && authorization === "custom" && !token) { setError("Enter a bearer token or choose another authentication mode."); return }
    setSending(true)
    setServiceToken("")
    try {
      setResult(await labRequest("playground", session.token, { route: route.id, method, query: Object.fromEntries(Object.entries(query).filter(([, value]) => value !== "")), body: json, token }))
      setTab("body")
    } catch (error) { setError(labError(error)) } finally { setSending(false) }
  }
  let preview = result?.body
  if (preview && result?.headers["content-type"]?.includes("json")) {
    try { preview = JSON.stringify(JSON.parse(preview), null, 2) } catch { /* Show the original preview. */ }
  }
  return <div className="lab-workbench">
    <Panel title="Request builder" subtitle="Requests go through the local Nginx gateway.">
      <form className="lab-form" onSubmit={send}>
        <div className="lab-method-route">
          <label>Method<select value={method} onChange={(event) => {
            const verb = event.target.value
            const next = settings.routes.find((item) => item.methods.includes(verb))
            if (next && !route.methods.includes(verb)) { setRoute(next.id); setQuery({}) }
            setMethod(verb)
          }}>
            {Array.from(new Set(settings.routes.flatMap((item) => item.methods))).map((verb) => <option key={verb}>{verb}</option>)}
          </select></label>
          <label>Registered route<select value={route.id} onChange={(event) => {
            const next = settings.routes.find((item) => item.id === event.target.value)!
            setRoute(next.id); setMethod(next.methods[0]); setQuery({}); setError("")
          }}>{settings.routes.map((item) => <option key={item.id} value={item.id}>{item.path}</option>)}</select></label>
        </div>
        <div className="lab-field-row">
          {Object.entries(route.query).map(([name, max]) => <label key={name}>{name === "page" ? "Page" : "Limit"} (optional)
            <input type="number" min={1} max={max} step={1} value={query[name] ?? ""}
              onChange={(event) => { const input = event.target.value; setQuery((previous) => ({ ...previous, [name]: input })) }} />
          </label>)}
        </div>
        {method === "POST" && <label>JSON request body<textarea spellCheck={false} maxLength={1024} rows={6} value={body}
          onChange={(event) => setBody(event.target.value)} aria-describedby="lab-body-help" />
          <small id="lab-body-help">Include a message of up to 240 characters.</small></label>}
        {route.auth && <label>Authentication<select value={authorization} onChange={(event) => { setAuthorization(event.target.value); setServiceToken("") }}>
          <option value="none">No bearer token</option><option value="monitoring">Use monitoring access token</option><option value="custom">Enter a bearer token</option>
        </select><small>The echo route requires a gateway access token.</small></label>}
        {route.auth && authorization === "custom" && <label>Bearer token<input type="password" autoComplete="off" value={serviceToken} maxLength={4096}
          onChange={(event) => setServiceToken(event.target.value)} /></label>}
        {error && <p role="alert" className="lab-error">{error}</p>}
        <Button type="submit" variant="primary" disabled={sending}><Send size={15} /> {sending ? "Sending request" : "Send request"}</Button>
      </form>
    </Panel>
    <Panel title="Response" subtitle="Status, elapsed time, and available headers from the gateway.">
      {sending && <Loading />}
      {!result && !sending && <EmptyState title="No response yet" detail="Send a request to inspect the response and find its trace." />}
      {result && <>
        <div className="lab-response-line">
          <Badge tone={result.status >= 400 ? "red" : "green"}>HTTP {result.status}</Badge>
          <span>{metricText(result.latencyMs, " ms", 2)}</span>
          <code>{result.requestId ?? "Request ID unavailable"}</code>
        </div>
        <div className="lab-switch" aria-label="Response view">
          <button type="button" aria-pressed={tab === "body"} onClick={() => setTab("body")}>Body</button>
          <button type="button" aria-pressed={tab === "headers"} onClick={() => setTab("headers")}>Headers</button>
        </div>
        {tab === "body" ? <><pre className="lab-preview">{preview || "No response body"}</pre>
          {result.truncated && <p className="muted">Preview truncated to 16 KiB.</p>}</>
          : <div className="table-scroll"><table><thead><tr><th>Header</th><th>Value</th></tr></thead><tbody>
            {Object.entries(result.headers).map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}
          </tbody></table></div>}
        {result.requestId && <RequestTrace key={result.traceId || result.requestId} id={result.requestId}
          traceId={result.traceId} live={live} session={session} />}
      </>}
    </Panel>
  </div>
}

function LoadTests({ settings, session }: { settings: Settings; session: Session }) {
  const routes = settings.routes.filter((route) => route.load)
  const [values, setValues] = useState({ route: routes[0].id, vus: "10", duration: "15", ramp: "3", intervalMs: "200", maxRps: "50" })
  const [params, setParams] = useSearchParams()
  const [action, setAction] = useState<"start" | "cancel">()
  const [error, setError] = useState("")
  const [scene, showScene] = useState(false)
  const client = useQueryClient()
  const queryKey = ["traffic-lab", session.generation, "jobs"] as const
  const query = useQuery({ queryKey, queryFn: ({ signal }) => labRequest<Job[]>("jobs", session.token, undefined, signal),
    refetchInterval: (query) => (query.state.data || []).some(pending) ? 1000 : 5000, retry: 1, gcTime: 0 })
  const jobs = query.data ?? []
  const selected = jobs.find(({ id }) => id === params.get("job")) ?? jobs[0]
  const select = (id: string) => setParams({ view: "tests", job: id }, { replace: true })
  async function run(event: FormEvent) {
    event.preventDefault()
    setError("")
    setAction("start")
    const config: TestConfig = { route: values.route, vus: Number(values.vus), duration: Number(values.duration),
      ramp: Number(values.ramp), intervalMs: Number(values.intervalMs), maxRps: Number(values.maxRps) }
    try {
      const job = await labRequest<Job>("jobs", session.token, config)
      client.setQueryData<Job[]>(queryKey, (existing) => [job, ...(existing ?? []).filter(({ id }) => id !== job.id)])
      select(job.id)
    } catch (error) { setError(labError(error)) } finally { setAction(undefined); void query.refetch() }
  }
  async function cancel(id: string) {
    setError("")
    setAction("cancel")
    try { await labRequest("jobs/" + encodeURIComponent(id) + "/cancel", session.token, {}) }
    catch (error) { setError(labError(error)) } finally { setAction(undefined); void query.refetch() }
  }
  const inputs = [
    ["vus", "Virtual users", 1, settings.limits.vus], ["duration", "Duration (seconds)", 5, settings.limits.duration],
    ["ramp", "Ramp-up (seconds)", 0, Math.max(0, Number(values.duration) - 1)],
    ["intervalMs", "Request interval per VU (ms)", settings.limits.intervalMs, 10_000], ["maxRps", "Maximum request rate", 1, settings.limits.maxRps],
  ] as const
  return <>
    <div className="lab-workbench">
      <Panel title="Configure load test" subtitle="One k6 process runs at a time. Duration includes ramp-up.">
        <form className="lab-form" onSubmit={run}>
          <label>Approved target<select value={values.route} onChange={(event) => setValues({ ...values, route: event.target.value })}>
            {routes.map((route) => <option key={route.id} value={route.id}>GET {route.path}</option>)}
          </select></label>
          <div className="preset-list" aria-label="Virtual user presets">
            {settings.presets.map((vus) => <button key={vus} type="button" disabled={vus > settings.limits.vus}
              aria-pressed={Number(values.vus) === vus} onClick={() => setValues({ ...values, vus: String(vus) })}>{vus.toLocaleString()} VUs</button>)}
          </div>
          <small className="muted">{settings.expanded ? "Expanded local limits enabled." : "500 VUs and above require expanded local limits."}</small>
          <div className="lab-field-row">{inputs.map(([name, label, min, max]) => <label key={name}>{label}
            <input required type="number" min={min} max={max} step={1} value={values[name]}
              onChange={(event) => setValues({ ...values, [name]: event.target.value })} />
          </label>)}</div>
          <Button type="submit" variant="primary" disabled={Boolean(action) || jobs.some(pending)}><Play size={15} />
            {action === "start" ? "Queueing test" : "Start load test"}</Button>
        </form>
      </Panel>
      <Panel title="Your runs" subtitle="Inspect and cancel jobs submitted by this monitoring account.">
        {error && <p className="lab-error" role="alert">{error}</p>}
        {query.isPending && <Loading />}
        {query.isError && <p className="lab-error" role="status">{labError(query.error)}</p>}
        {!query.isPending && !query.isError && jobs.length === 0 && <EmptyState title="No runs yet" detail="Start a load test to populate this history." />}
        {jobs.length > 0 && <label className="lab-run-select">Load-test job<select value={selected?.id ?? ""} onChange={(event) => select(event.target.value)}>
          {jobs.map((job) => <option key={job.id} value={job.id}>{new Date(job.createdAt).toLocaleString()} · {job.config.vus.toLocaleString()} VUs · {job.state}</option>)}
        </select></label>}
        {selected && <>
          <div className="lab-response-line"><JobStatus state={selected.state} /><code>{selected.id}</code></div>
          <p className="muted">{selected.config.vus.toLocaleString()} configured VUs · {selected.config.duration}s duration · {selected.config.ramp}s ramp · {selected.config.intervalMs}ms interval · {selected.config.maxRps} req/s cap</p>
          {selected.message && <p className="telemetry-notice" role="status">{selected.message}</p>}
          {pending(selected) && <Button type="button" disabled={Boolean(action)} onClick={() => void cancel(selected.id)}>
            <Square size={13} /> {action === "cancel" ? "Cancelling" : "Cancel test"}</Button>}
        </>}
      </Panel>
    </div>
    {selected && <Panel title={selected.finishedAt ? "Run results" : "Live k6 measurements"} subtitle="Measurements from this job, including recorded response markers.">
      <TestMetrics job={selected} />
    </Panel>}
    <Panel title="Live 3D traffic" subtitle="The scene shows sampled telemetry from the entire gateway, including traffic generated here."
      action={<Button type="button" aria-expanded={scene} onClick={() => showScene(!scene)}><Box size={15} /> {scene ? "Hide 3D scene" : "Show 3D scene"}</Button>}>
      {scene ? <Suspense fallback={<Loading />}><Infrastructure embedded /></Suspense>
        : <Button asChild variant="ghost"><Link to="/infrastructure">Open full infrastructure view</Link></Button>}
    </Panel>
    <CompareTests jobs={jobs} reports={settings.reports} />
  </>
}

export default function TrafficLab() {
  const token = useMonitoringSession((state) => state.token)
  const generation = useMonitoringSession((state) => state.generation)
  const [params, setParams] = useSearchParams()
  const tests = params.get("view") === "tests"
  const config = useQuery({ queryKey: ["traffic-lab", generation, "config"], enabled: Boolean(token), gcTime: 0, staleTime: 30_000,
    queryFn: ({ signal }) => labRequest<LabConfig>("config", token!, undefined, signal),
    retry: (count, error) => count < 1 && (!(error instanceof LabError) || error.status >= 500) })
  return <>
    <PageHead section="Operations" title="Traffic Laboratory" detail="Send controlled requests through Nginx and inspect their effect on the gateway." />
    {!token ? <Panel title="Monitoring access required"><p className="muted">Connect a gateway administrator token to use the lab.</p>
      <Button asChild><Link to="/settings">Open monitoring settings</Link></Button></Panel>
      : config.isPending ? <Loading /> : config.isError ? <Panel title="Traffic Laboratory unavailable">
        <p className="lab-error" role="alert">{labError(config.error)}</p>
        <Button onClick={() => void config.refetch()}>Retry</Button>
      </Panel> : !config.data?.enabled ? <Panel title="Local test environment required"><FlaskConical size={24} />
        <p className="muted">Enable the local Traffic Laboratory Compose overlay to send requests or start a test.</p>
        <Button asChild><Link to="/performance">View recorded benchmark reports</Link></Button></Panel> : <>
        <div className="lab-switch lab-navigation" aria-label="Traffic Laboratory section">
          <button type="button" aria-pressed={!tests} onClick={() => setParams({})}><Terminal size={16} /> API playground</button>
          <button type="button" aria-pressed={tests} onClick={() => setParams({ view: "tests" })}><Activity size={16} /> Load tests</button>
          <Badge tone={config.data.expanded ? "amber" : "cyan"}>Local test environment</Badge>
        </div>
        {tests ? <LoadTests key={generation} settings={config.data} session={{ token, generation }} />
          : <Playground key={generation} settings={config.data} session={{ token, generation }} />}
      </>}
  </>
}
