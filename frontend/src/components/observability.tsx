import { Link } from "react-router-dom"
import { Badge, EmptyState, Loading } from "./common"
import type { Source, Status, Tone } from "../types/telemetry"

type RequestState = { authorized: boolean; isPending: boolean; isError: boolean; dataUpdatedAt: number; freshFor: number; fetchStatus: "fetching" | "paused" | "idle" }

export function DataState({ query, source }: { query: RequestState; source?: Source }) {
  if (!query.authorized) return (
    <div className="panel">
      <EmptyState title="Monitoring access required" detail="Connect with a gateway admin access token to view telemetry." />
      <div className="console-foot"><Link to="/settings">Open monitoring settings</Link></div>
    </div>
  )
  if (query.isPending) return <Loading />
  if (query.isError && !query.dataUpdatedAt) return <p className="telemetry-notice" role="status">Unable to load telemetry. The workspace will retry automatically.</p>
  const stale = query.isError || query.fetchStatus === "paused" || Date.now() - query.dataUpdatedAt > query.freshFor
  if (stale) return <p className="telemetry-notice" role="status">Showing older data from {new Date(query.dataUpdatedAt).toLocaleTimeString()}.</p>
  if (source?.state === "unavailable") return <p className="telemetry-notice" role="status">The telemetry source is unavailable.</p>
  if (source?.state === "no-samples") return <p className="telemetry-notice" role="status">No samples in this view yet.</p>
  if (source?.partial) return <p className="telemetry-notice" role="status">Partial coverage. One or more gateway targets have no current scrape.</p>
  return null
}

const tones: Record<Status, Tone> = { healthy: "green", degraded: "amber", offline: "red", undeployed: "violet", unknown: "cyan" }
export function HealthBadge({ status }: { status: Status }) {
  return <Badge tone={tones[status]}>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>
}

export function metricText(value: number | null | undefined, unit = "", digits = 1) {
  return value == null ? "Unavailable" : displayMetric(value, digits) + unit
}

export function displayMetric(value: number | null | undefined, digits = 1) {
  return value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: digits })
}
