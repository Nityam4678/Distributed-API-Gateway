import { motion } from "framer-motion"
import { Activity, ArrowUpRight, Clock3, Cpu, HardDrive, Server, X } from "lucide-react"
import { statusColors, statusName, type ComponentNode, type Edge, type NodeId } from "./graph"
import { displayMetric } from "../../components/observability"

type InspectorProps = {
  node?: ComponentNode
  nodes: ComponentNode[]
  links: Edge[]
  reducedMotion: boolean
  select: (id: NodeId) => void
  clear: () => void
}

export function NodeInspector({ node, nodes, links, reducedMotion, select, clear }: InspectorProps) {
  const status = node?.status
  const metrics = node?.metrics
  const requestCount = metrics?.requests == null ? null : displayMetric(metrics.requests, 0)
  const connected = nodes.filter(({ id }) => links.some(({ from, to }) =>
    (from === node?.id && to === id) || (to === node?.id && from === id)))
  const facts = [
    { icon: Activity, title: "Window requests", value: requestCount },
    { icon: Clock3, title: "Latency (p95)", value: metrics?.latency == null ? null : `${displayMetric(metrics.latency)} ms` },
    { icon: Cpu, title: "CPU", value: metrics?.cpu == null ? null : `${displayMetric(metrics.cpu)}%` },
    { icon: HardDrive, title: "Memory", value: metrics?.memoryBytes == null ? null : `${displayMetric(metrics.memoryBytes / 1024 ** 2)} MiB` },
  ]

  return (
    <aside id="nx-node-inspector" className="panel nx-inspector" aria-label="Node inspector">
      <div className="nx-inspector-head">
        <div><Server size={16} /><h2>Node inspector</h2></div>
        {node && <button className="nx-icon-button" aria-label="Clear selection" title="Clear selection" onClick={clear}><X size={16} /></button>}
      </div>
      <div className="nx-picker">
        <label htmlFor="nx-node-picker">Infrastructure component</label>
        <select id="nx-node-picker" value={node?.id ?? ""} onChange={(e) => select(e.target.value as NodeId)}>
          <option value="" disabled>Select a component</option>
          {nodes.map((component) => <option key={component.id} value={component.id}>{component.name}</option>)}
        </select>
      </div>
      {node && status ? (
        <motion.div
          key={node.id}
          className="nx-inspector-content"
          initial={reducedMotion ? false : { opacity: 0, y: 9 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0 : .19 }}
          aria-live="polite"
        >
          <div className="nx-node-heading">
            <span className="nx-node-layer">{node.layer}</span>
            <h3>{node.name}</h3>
            <span className="nx-status" style={{ color: statusColors[status] }}><i />{statusName(status)}</span>
          </div>
          <p className="nx-node-description">{node.description}</p>
          <dl className="nx-instance">
            <div><dt>Instance</dt><dd>{node.instance}</dd></div>
            <div><dt>Defined by</dt><dd>{node.origin}</dd></div>
          </dl>
          <div className="nx-telemetry-head">
            <h4>Telemetry</h4><span>{metrics ? "Prometheus" : "No instance metrics"}</span>
          </div>
          <dl className="nx-metrics">
            {facts.map(({ icon: Icon, title, value }) => (
              <div key={title}><dt><Icon size={13} /> {title}</dt><dd aria-label={value ?? "Unavailable"}>{value ?? "—"}</dd></div>
            ))}
          </dl>
          <h4 className="nx-connections-title">Connected services</h4>
          <ul className="nx-neighbors">
            {connected.map((neighbor) => (
              <li key={neighbor.id}>
                <button onClick={() => select(neighbor.id)}>
                  <i style={{ background: neighbor.color }} />
                  {neighbor.name}<ArrowUpRight size={12} />
                </button>
              </li>
            ))}
          </ul>
        </motion.div>
      ) : (
        <p className="nx-empty-inspector">Select a node on the topology or choose one from the list to inspect its status and connections.</p>
      )}
    </aside>
  )
}
