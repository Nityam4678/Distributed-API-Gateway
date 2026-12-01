import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react"
import { Badge, Dialog, EmptyState, Panel } from "../components/common"
import { PageHead } from "../components/telemetry"
import { DataState, displayMetric } from "../components/observability"
import { Button } from "../components/ui/button"
import { useObservability } from "../hooks/useObservability"
import { useLiveTelemetry } from "../hooks/useLiveTelemetry"
import { LiveTelemetryPanel } from "../components/liveTelemetry"
import { TraceWaterfall } from "../components/traceWaterfall"
import { useWorkspace } from "../stores/workspace"
import type { DashboardRecord } from "../types/telemetry"
import type { TelemetryEvent } from "../types/liveTelemetry"

const services = ["catalog", "auth", "users", "orders", "payments"]
const filters = {
  method: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
  instance: ["gateway", "api1", "api2"],
  service: services,
  status: ["2xx", "3xx", "4xx", "5xx"],
  cache: ["hit", "miss", "error", "bypass"],
  level: ["http", "error", "warn", "info", "debug", "verbose", "silly"],
} as const

const value = (text: string | null | undefined) => text ?? "Unavailable"
const correlationId = (row: DashboardRecord) => row.traceId || row.requestId

export function csvCell(value: unknown) {
  const text = String(value ?? "")
  return '"' + (/^[\x00-\x20]*[=+\-@\t\r\n]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"'
}

function exportPage(rows: DashboardRecord[]) {
  const header = ["Request ID", "HTTP request ID", "Method", "Route", "Service", "Gateway", "Status", "Cache", "Latency ms", "Timestamp"]
  const columns = rows.map((row) => [correlationId(row), row.requestId, row.method, row.route, row.service, row.instance, row.status, row.cacheStatus, row.duration, row.time])
  const csv = [header, ...columns].map((line) => line.map(csvCell).join(",")).join("\r\n")
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = "nexus-requests.csv"
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function RecordDrawer({ row, logs, live, close }: { row: DashboardRecord; logs: boolean; live: TelemetryEvent[]; close: () => void }) {
  const query = useObservability("requestTrace", !logs, {}, row.id)
  const id = correlationId(row)
  const merged = new Map((query.data?.events ?? []).map((event) => [event.eventId, event]))
  for (const event of live) {
    if (event.type !== "service.status_changed" && event.requestId === row.traceId) merged.set(event.eventId, event)
  }
  const steps = [...merged.values()].sort((first, second) => first.sequence - second.sequence)
  return (
    <Dialog title={logs ? "Log details" : "Request details"} close={close} drawer>
      <dl className="facts">
        <div><dt>Request ID</dt><dd className="mono">{value(id)}</dd></div>
        {row.traceId && row.requestId && <div><dt>HTTP request ID</dt><dd className="mono">{row.requestId}</dd></div>}
        <div><dt>Timestamp</dt><dd>{row.time ? new Date(row.time).toLocaleString() : "Unavailable"}</dd></div>
        <div><dt>Route</dt><dd>{value(row.method)} {row.route}</dd></div>
        <div><dt>Service</dt><dd>{value(row.service)}</dd></div>
        <div><dt>Gateway</dt><dd>{value(row.instance)}</dd></div>
        <div><dt>HTTP status</dt><dd>{row.status ?? "Unavailable"}</dd></div>
        <div><dt>Cache status</dt><dd>{value(row.cacheStatus)}</dd></div>
        <div><dt>Latency</dt><dd>{row.duration == null ? "Unavailable" : displayMetric(row.duration, 2) + " ms"}</dd></div>
      </dl>
      {id && <div className="trace-actions"><Link onClick={close} to={(logs ? "/requests" : "/logs") + "?requestId=" + encodeURIComponent(id)}>
        {logs ? "View correlated requests" : "View correlated logs"}
      </Link></div>}
      {!logs && <>
        {(query.isPending || query.isError) && <DataState query={query} />}
        <TraceWaterfall events={steps} />
      </>}
    </Dialog>
  )
}

function RecordsTable({ logs, live = [] }: { logs: boolean; live?: TelemetryEvent[] }) {
  const [params, setParams] = useSearchParams()
  const requestId = params.get("requestId") || ""
  const range = useWorkspace((state) => state.range)
  const [detail, setDetail] = useState<DashboardRecord | null>(null)
  const [page, setPage] = useState(1)
  const [term, setTerm] = useState("")
  const [search, setSearch] = useState("")
  const [criteria, setCriteria] = useState<Record<string, string>>({})
  const [sort, setSort] = useState("time")
  const [order, setOrder] = useState("desc")
  const [limit, setLimit] = useState("20")

  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(term.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(timer)
  }, [term])
  useEffect(() => { setPage(1); setDetail(null) }, [range, requestId])
  const query = useObservability(logs ? "logs" : "requests", true, { ...criteria, q: search, requestId, page: String(page), limit, sort, order })
  const rows = query.data?.items ?? []
  const pages = query.data?.pages
  useEffect(() => {
    if (pages !== undefined && page > Math.max(1, pages)) setPage(Math.max(1, pages))
  }, [page, pages])

  function sortBy(field: string) {
    setOrder(field === sort && order === "desc" ? "asc" : "desc")
    setSort(field)
    setPage(1)
  }

  function sortable(field: string, label: string) {
    return <th aria-sort={sort === field ? order === "asc" ? "ascending" : "descending" : undefined}>
      <button type="button" className="text-link" onClick={() => sortBy(field)}>{label}{sort === field ? order === "asc" ? " ↑" : " ↓" : ""}</button>
    </th>
  }

  return (
    <Panel title={logs ? "Gateway logs" : "Request history"} subtitle="MongoDB records within the selected window"
      action={!logs && <Button disabled={!rows.length} onClick={() => exportPage(rows)}><Download size={14} /> Export page CSV</Button>}>
      <DataState query={query} />
      {query.authorized && <>
        <div className="filters record-filters">
          <label className="input-wrap"><Search size={15} />
            <input aria-label="Search records" maxLength={80} type="search" value={term} onChange={(event) => setTerm(event.target.value)}
              placeholder="Search request ID, route, or service" />
          </label>
          {Object.entries(filters).filter(([key]) => key !== (logs ? "cache" : "level")).map(([key, options]) => (
            <label key={key}>{key === "level" ? "Severity" : key[0].toUpperCase() + key.slice(1)} <select value={criteria[key] ?? ""} onChange={(event) => {
              setCriteria((current) => ({ ...current, [key]: event.target.value }))
              setPage(1)
            }}><option value="">All</option>{options.map((option) => <option key={option}>{option}</option>)}</select></label>
          ))}
          {requestId && <Button onClick={() => setParams({})}>Clear request ID filter</Button>}
        </div>
        {requestId && <p className="telemetry-notice">Request ID <code>{requestId}</code></p>}
        {rows.length > 0 && <div className="table-scroll"><table>
          <thead><tr>{sortable("time", "Timestamp")}<th>Request ID</th><th>Method</th><th>Route</th><th>Service</th><th>Gateway</th>
            {sortable("status", "Status")}<th>{logs ? "Severity" : "Cache"}</th>{sortable("duration", "Latency")}<th>Details</th></tr></thead>
          <tbody>{rows.map((row) => (
            <tr key={row.id}>
              <td>{row.time ? new Date(row.time).toLocaleString() : "Unavailable"}</td>
              <td><code className="record-id" title={correlationId(row) ?? undefined}>{value(correlationId(row))}</code></td>
              <td>{value(row.method)}</td><td><code>{row.route}</code></td><td>{value(row.service)}</td><td>{value(row.instance)}</td>
              <td>{row.status == null ? "Unavailable" : <Badge tone={row.status >= 500 ? "red" : row.status >= 400 ? "amber" : "green"}>{row.status}</Badge>}</td>
              <td>{logs && row.level ? <Badge tone={row.level === "error" || (row.status ?? 0) >= 500 ? "red" : row.level === "warn" || (row.status ?? 0) >= 400 ? "amber" : "cyan"}>{row.level}</Badge>
                : value(logs ? row.level : row.cacheStatus)}</td>
              <td>{row.duration == null ? "Unavailable" : displayMetric(row.duration, 2) + " ms"}</td>
              <td><button type="button" className="text-link" onClick={() => setDetail(row)} aria-label={"Inspect " + (correlationId(row) ?? row.id)}>Inspect</button></td>
            </tr>
          ))}</tbody>
        </table></div>}
        {query.data && rows.length === 0 && <EmptyState title="No matching records" detail="Try another time window or change your filters." />}
        {query.data && <div className="console-foot record-pagination">
          <span>{query.data.total.toLocaleString()} matches · Page {page} of {Math.max(1, query.data.pages)}</span>
          <label>Rows <select value={limit} onChange={(event) => { setLimit(event.target.value); setPage(1) }}>
            <option>10</option><option>20</option><option>50</option>
          </select></label>
          <Button disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /> Previous</Button>
          <Button disabled={page >= query.data.pages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={14} /></Button>
        </div>}
      </>}
      {detail && query.authorized && <RecordDrawer key={detail.id} row={detail} logs={logs} live={live} close={() => setDetail(null)} />}
    </Panel>
  )
}

function Requests() {
  const feed = useLiveTelemetry()
  return <>
    <PageHead section="Operations" title="Request explorer" detail="Search gateway requests and inspect observed lifecycle traces." range />
    <RecordsTable logs={false} live={feed.events} />
    <LiveTelemetryPanel feed={feed} />
  </>
}

export default function Explorer({ logs = false }: { logs?: boolean }) {
  return logs ? <>
    <PageHead section="Operations" title="Logs explorer" detail="Search MongoDB-backed events and correlate them by request ID." range />
    <RecordsTable logs />
  </> : <Requests />
}
