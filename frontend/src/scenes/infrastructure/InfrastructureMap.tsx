import { useId } from "react"
import { byId, statusColors, statusName, type GraphProps, type NodeId } from "./graph"

const layout: Record<NodeId, [number, number]> = {
  clients: [86, 238],
  nginx: [253, 238],
  gateway: [417, 122],
  api1: [417, 238],
  api2: [417, 354],
  redis: [634, 446],
  mongodb: [634, 522],
  catalog: [840, 78],
  auth: [840, 168],
  users: [840, 258],
  orders: [840, 348],
  payments: [840, 438],
  prometheus: [253, 448],
  grafana: [86, 448],
}

const zones = [
  [86, 137, "API traffic"],
  [253, 137, "Ingress"],
  [417, 52, "Gateway instances"],
  [840, 30, "Upstream registry"],
  [170, 509, "Observability"],
  [634, 391, "Storage"],
] as const

export function InfrastructureMap({ nodes, links, selected, select, labels }: GraphProps) {
  const id = useId()
  return (
    <div className="nx-map-scroll" tabIndex={0} aria-label="Scrollable topology map">
      <svg className="nx-graph" viewBox="0 0 940 565" role="group" aria-label="Infrastructure topology map">
        <defs>
          <pattern id={id} width="26" height="26" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#7292b1" opacity=".23" />
          </pattern>
        </defs>
        <rect width="940" height="565" fill={`url(#${id})`} />
        {labels && zones.map(([x, y, name]) => (
          <text className="nx-graph-zone" key={name} x={x} y={y} textAnchor="middle">{name}</text>
        ))}
        {links.map(({ id, from, to, kind }) => {
          const [ax, ay] = layout[from]
          const [bx, by] = layout[to]
          const direction = bx >= ax ? 1 : -1
          const x1 = ax + 65 * direction
          const x2 = bx - 65 * direction
          const midpoint = (x1 + x2) / 2
          const active = from === selected || to === selected
          return (
            <path
              key={id}
              d={`M ${x1} ${ay} C ${midpoint} ${ay}, ${midpoint} ${by}, ${x2} ${by}`}
              fill="none"
              stroke={kind === "Monitoring" ? "#ddaf75" : byId[to].color}
              strokeWidth={active ? 2.2 : 1.1}
              strokeOpacity={active ? .85 : .27}
              strokeDasharray={nodes.find((node) => node.id === to)?.status === "undeployed" || kind === "Monitoring" ? "4 5" : undefined}
            />
          )
        })}
        {nodes.map((node) => {
          const [x, y] = layout[node.id]
          const status = node.status
          const active = node.id === selected
          return (
            <g
              key={node.id}
              className="nx-graph-node"
              transform={`translate(${x} ${y})`}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              aria-label={`${node.name}, ${statusName(status)}`}
              onClick={() => select(node.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault()
                  select(node.id)
                }
              }}
            >
              <title>{`${node.name} · ${node.instance} · ${statusName(status)}`}</title>
              <rect className="nx-graph-card" x="-65" y="-26" width="130" height="52" rx="9"
                fill={node.alternative ? "#103332" : active ? "#143044" : "#101c2d"}
                stroke={node.alternative ? statusColors.healthy : node.color} strokeOpacity={active || node.alternative ? 1 : .44} />
              <rect x="-65" y="-11" width="3" height="22" rx="1.5" fill={node.color} />
              {labels && <text x="-51" y="-3" className="nx-graph-title">{node.name}</text>}
              <circle cx="-48" cy={labels ? 12 : 0} r="3" fill={statusColors[status]} />
              <text x="-39" y={labels ? 15 : 3} className="nx-graph-status">{statusName(status)}</text>
              {active && <circle cx="51" cy="-12" r="3" fill={node.color} />}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
