import { useSearchParams } from "react-router-dom"
import { Box, LockKeyhole } from "lucide-react"
import { Panel } from "../components/common"
import { PageHead } from "../components/telemetry"
import { DataState, HealthBadge } from "../components/observability"
import { useObservability } from "../hooks/useObservability"
import { byId } from "../scenes/infrastructure/graph"

export default function Services() {
  const [params, setParams] = useSearchParams()
  const query = useObservability("services")
  const services = query.data?.services ?? []
  const current = services.find((service) => service.id === params.get("service")) ?? services[0]
  return (
    <>
      <PageHead section="Infrastructure" title="Microservices"
        detail="Inspect registered upstreams, health checks, and gateway middleware policies." />
      <DataState query={query} />
      {current && (
        <div className="wide-split">
          <Panel title="Service registry">
            <div className="service-list">
              {services.map((service) => (
                <button key={service.id} onClick={() => setParams({ service: service.id })} aria-pressed={service === current}>
                  <span className="instrument cyan"><Box size={19} /></span>
                  <span><strong>{byId[service.id].name}</strong><code>{service.prefix}</code></span>
                  <HealthBadge status={service.status} />
                </button>
              ))}
            </div>
          </Panel>
          <Panel title={byId[current.id].name} subtitle="Registry configuration">
            <dl className="facts">
              <div><dt>Route</dt><dd>{current.prefix}</dd></div>
              <div><dt>JWT</dt><dd>{current.requiresAuth ? "Required" : "Public route"}</dd></div>
              <div><dt>Rate limited</dt><dd>{current.rateLimited ? "Yes" : "No"}</dd></div>
              <div><dt>Deployment source</dt><dd>{current.bundled ? "Compose" : "External registry"}</dd></div>
            </dl>
            <div className="inspector">
              <LockKeyhole size={18} />
              <h3>Request pipeline</h3>
              <p>{[current.requiresAuth && "JWT validation", current.rateLimited && "Rate limiter", "Cache", "Proxy"].filter(Boolean).join(" → ")}</p>
            </div>
          </Panel>
        </div>
      )}
    </>
  )
}
