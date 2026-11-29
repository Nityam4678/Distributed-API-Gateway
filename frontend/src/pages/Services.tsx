import { useSearchParams } from "react-router-dom"
import { Box, LockKeyhole, Network } from "lucide-react"
import { Badge, Panel } from "../components/common"
import { PageHead } from "../components/telemetry"
import { services } from "../services/demo"

export default function Services() {
  const [params, setParams] = useSearchParams()
  const current =
    services.find((service) => service.name.toLowerCase() === params.get("service")) ?? services[0]
  return (
    <>
      <PageHead
        section="Infrastructure"
        title="Microservices"
        detail="Inspect registered upstreams and their gateway middleware policies."
      />
      <div className="wide-split">
        <Panel title="Service registry" subtitle="Five configured upstream targets">
          <div className="service-list">
            {services.map((s) => (
              <button
                key={s.name}
                onClick={() => setParams({ service: s.name.toLowerCase() })}
                aria-pressed={s === current}
              >
                <span className={"instrument " + (s.bundled ? "cyan" : "violet")}>
                  <Box size={19} />
                </span>
                <span>
                  <strong>{s.name}</strong>
                  <code>/api/v1{s.prefix}</code>
                </span>
                <Badge tone={s.bundled ? "green" : "violet"}>
                  {s.bundled ? "Bundled" : "External"}
                </Badge>
              </button>
            ))}
          </div>
        </Panel>
        <Panel title={current.name + " service"} subtitle="Registry configuration">
          <dl className="facts">
            <div>
              <dt>Upstream port</dt>
              <dd>{current.port}</dd>
            </div>
            <div>
              <dt>JWT</dt>
              <dd>{current.jwt ? "Required" : "Public route"}</dd>
            </div>
            <div>
              <dt>Rate limited</dt>
              <dd>{current.limited ? "Yes" : "No"}</dd>
            </div>
          </dl>
          <div className="inspector">
            <LockKeyhole size={18} />
            <h3>Request pipeline</h3>
            <p>
              {[
                current.jwt ? "JWT validation" : "",
                current.limited ? "Rate limiter" : "",
                "Cache",
                "Proxy",
              ]
                .filter(Boolean)
                .join(" → ")}
            </p>
          </div>
          <div className="inspector">
            <Network size={17} />
            <p>
              {current.bundled
                ? "Catalog runs in the default Compose stack."
                : "The registry points to an upstream supplied outside the default Compose stack."}
            </p>
          </div>
        </Panel>
      </div>
    </>
  )
}
