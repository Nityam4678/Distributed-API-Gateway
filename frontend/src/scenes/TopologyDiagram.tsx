import { useId } from "react"
import { nodes, type NodeId } from "./topology"

function ServerStack({ size: w, color, core }: { size: number; color: string; core: boolean }) {
  const h = w * 0.48
  const tile = `0,${-h} ${w},0 0,${h} ${-w},0`
  return (
    <g strokeLinejoin="round">
      <ellipse cy={h + 18} rx={w * 1.24} ry={h} fill={color} opacity=".09" />
      {[2, 1, 0].map((i) => (
        <g key={i} transform={`translate(0,${i * (core ? 9 : 6)})`}>
          <path
            d={`M${-w} 0 0 ${h} ${w} 0v6L0 ${h + 6} ${-w} 6Z`}
            fill="#111e33"
            stroke={color}
            strokeOpacity=".63"
            strokeWidth=".9"
          />
          <polygon
            points={tile}
            fill={core ? "#123b50" : "#1c293f"}
            stroke={color}
            strokeWidth={i === 0 ? 1.6 : 1}
          />
          {[0.56, 0.69, 0.82].map((x) => (
            <circle key={x} cx={w * x} cy={h * (1 - x) + 3} r="1" fill={color} />
          ))}
        </g>
      ))}
      <g
        transform="scale(1 .53) rotate(45)"
        stroke={color}
        strokeWidth={core ? 2 : 1.5}
        fill="none"
      >
        <rect x={-w * 0.37} y={-w * 0.37} width={w * 0.74} height={w * 0.74} rx="2" />
        <rect
          x={-w * 0.21}
          y={-w * 0.21}
          width={w * 0.42}
          height={w * 0.42}
          rx="1"
          fill={color}
          fillOpacity=".22"
        />
        {[-0.21, 0, 0.21].map((k) => (
          <path
            key={k}
            d={`M${k * w} ${-w * 0.48}v${w * 0.1}m0 ${w * 0.76}v${w * 0.1}M${-w * 0.48} ${k * w}h${w * 0.1}m${w * 0.76} 0h${w * 0.1}`}
          />
        ))}
      </g>
    </g>
  )
}

export function TopologyDiagram({
  selected,
  onSelect,
}: {
  selected?: NodeId
  onSelect?: (id: NodeId) => void
}) {
  const grid = useId()
  const links = [
    ["M131 118l55 27 42-20 77 37", "#a68aff"],
    ["M305 164l71-34 40 18 61-30", "#38dafe"],
    ["M305 171l88 43 25-12 52 25", "#b098ff"],
    ["M305 171l-85 42-30-14-57 28", "#39d5be"],
  ]
  return (
    <svg
      className="topology-svg"
      viewBox="0 0 610 320"
      role={onSelect ? "group" : "img"}
      aria-label="Gateway topology. Nginx connects to the gateway pool, which connects to Catalog, Redis and MongoDB."
    >
      <defs>
        <pattern id={grid} width="44" height="22" patternUnits="userSpaceOnUse">
          <path
            d="M0 11 22 0 44 11 22 22Z"
            fill="none"
            stroke="#60819e"
            strokeOpacity=".16"
            strokeWidth=".8"
          />
        </pattern>
      </defs>
      <rect width="610" height="320" fill={`url(#${grid})`} />
      <g transform="translate(305 168) scale(1 .48)" fill="none" stroke="#42cdee">
        <circle r="110" strokeOpacity=".23" strokeDasharray="4 5" />
        <circle r="125" strokeOpacity=".1" />
        <circle r="199" strokeOpacity=".13" strokeDasharray="2 8" />
      </g>
      {links.map(([d, color]) => (
        <g key={d} fill="none" stroke={color}>
          <path d={d} strokeWidth="7" opacity=".065" />
          <path d={d} strokeWidth="1.9" opacity=".84" />
        </g>
      ))}
      {nodes.map((n) => (
        <g
          key={n.id}
          transform={`translate(${n.x} ${n.y})`}
          onClick={onSelect && (() => onSelect(n.id))}
          role={onSelect ? "button" : undefined}
          tabIndex={onSelect ? 0 : undefined}
          aria-label={onSelect ? n.title : undefined}
          onKeyDown={(e) => {
            if (onSelect && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault()
              onSelect(n.id)
            }
          }}
          className={onSelect ? "pick-node" : undefined}
        >
          {n.id === selected && (
            <ellipse
              cy="14"
              rx={n.size * 1.5}
              ry={n.size * 0.76}
              fill={n.color}
              fillOpacity=".08"
              stroke={n.color}
              strokeDasharray="3 4"
            />
          )}
          <ServerStack color={n.color} size={n.size} core={n.id === "gateway"} />
          <g transform={`translate(0 ${n.size * 0.5 + (n.id === "gateway" ? 36 : 27)})`}>
            <rect
              x={-n.label.length * 3.7 - 8}
              y="-11"
              width={n.label.length * 7.4 + 16}
              height="18"
              rx="3"
              fill="#0b1422"
              stroke={n.color}
              strokeOpacity=".32"
            />
            <text
              textAnchor="middle"
              y="2"
              fill={n.color}
              fontSize="9.5"
              fontFamily="monospace"
              letterSpacing="1.1"
            >
              {n.label}
            </text>
          </g>
        </g>
      ))}
    </svg>
  )
}
