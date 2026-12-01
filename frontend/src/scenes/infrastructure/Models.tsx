import { useLayoutEffect, useMemo, useRef } from "react"
import { Html } from "@react-three/drei"
import { Color, InstancedMesh, Object3D } from "three"
import { modelParts, type Part, type Shape } from "./modelGeometry"
import { statusColors, statusName, type GraphProps, type NodeId } from "./graph"

function Geometry({ shape }: { shape: Shape }) {
  switch (shape) {
    case "box": return <boxGeometry />
    case "platform": return <cylinderGeometry args={[.5, .52, 1, 6]} />
    case "drum": return <cylinderGeometry args={[.5, .5, 1, 20]} />
    case "ring": return <torusGeometry args={[.5, .10, 8, 24]} />
    case "orb": return <sphereGeometry args={[.5, 12, 8]} />
    case "cone": return <coneGeometry args={[.5, 1, 12]} />
    case "crystal": return <octahedronGeometry args={[.5]} />
  }
}

type ModelInteraction = {
  select: (id: NodeId) => void
  hover: (id: NodeId | null) => void
}

function Batch({ parts, select, hover }: ModelInteraction & { parts: Part[] }) {
  const mesh = useRef<InstancedMesh>(null!)
  const { shape, glow } = parts[0]
  useLayoutEffect(() => {
    const transform = new Object3D()
    const color = new Color()
    for (const [index, part] of parts.entries()) {
      transform.position.set(...part.position)
      transform.scale.set(...part.scale)
      transform.rotation.set(...part.rotation)
      transform.updateMatrix()
      mesh.current.setMatrixAt(index, transform.matrix)
      mesh.current.setColorAt(index, color.set(part.color).multiplyScalar(glow ? 1.65 : 1))
    }
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [parts, glow])
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, parts.length]}
      onClick={(event) => {
        if (event.instanceId !== undefined && event.delta < 5) {
          event.stopPropagation()
          select(parts[event.instanceId].node)
        }
      }}
      onPointerMove={(event) => {
        if (event.instanceId !== undefined) {
          event.stopPropagation()
          hover(parts[event.instanceId].node)
        }
      }}
      onPointerOut={() => hover(null)}
    >
      <Geometry shape={shape} />
      {glow ? <meshBasicMaterial toneMapped={false} /> : <meshStandardMaterial roughness={.44} metalness={.34} />}
    </instancedMesh>
  )
}

export function Models({ nodes, select, selected, labels, hovered, hover }:
  GraphProps & ModelInteraction & { hovered: NodeId | null }) {
  const groups = useMemo(() => {
    const batches = new Map<string, Part[]>()
    for (const node of nodes) {
      for (const part of modelParts(node)) {
        const key = part.shape + part.glow
        const batch = batches.get(key) ?? []
        batch.push(part)
        batches.set(key, batch)
      }
    }
    return [...batches]
  }, [nodes])

  return (
    <>
      {groups.map(([key, parts]) => <Batch key={key} parts={parts} select={select} hover={hover} />)}
      {nodes.map((node) => {
        const active = selected === node.id
        const over = hovered === node.id
        const status = node.status
        return (
          <group key={node.id} position={node.position}>
            {(active || node.alternative) && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.09, 0]}>
                <ringGeometry args={[1.13, 1.19, 48]} />
                <meshBasicMaterial color={node.alternative ? statusColors.healthy : node.color} toneMapped={false} />
              </mesh>
            )}
            {(labels || over || active) && (
              <Html position={[0, node.layer === "Gateways" ? 1.98 : 1.52, 0]} center zIndexRange={[8, 1]}>
                <button
                  className={"node-tag" + (active ? " chosen" : "")}
                  style={{ borderColor: node.color + "88" }}
                  aria-pressed={active}
                  aria-label={`Inspect ${node.name}, ${statusName(status)}`}
                  onPointerEnter={() => hover(node.id)}
                  onPointerLeave={() => hover(null)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation()
                    select(node.id)
                  }}
                >
                  <i style={{ background: statusColors[status] }} />
                  {node.name}
                  {(over || status === "offline" || status === "degraded" || node.alternative) &&
                    <small>{node.alternative ? "Healthy alternative" : statusName(status)}</small>}
                </button>
              </Html>
            )}
          </group>
        )
      })}
    </>
  )
}
