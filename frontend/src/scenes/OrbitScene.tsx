import { Canvas } from "@react-three/fiber"
import { Edges, Line, OrbitControls } from "@react-three/drei"
import { MOUSE } from "three"
import { nodes, type NodeId } from "./topology"

const positions: Record<NodeId, [number, number, number]> = {
  gateway: [0, 0, 0],
  edge: [-3, 0, 0],
  catalog: [0, 0, -3],
  redis: [3, 0, 0],
  mongo: [0, 0, 3],
}
function Scene({ selected, select }: { selected: NodeId; select: (id: NodeId) => void }) {
  return (
    <>
      <ambientLight intensity={1.9} />
      <directionalLight position={[4, 8, 2]} intensity={3} />
      <gridHelper args={[18, 36, "#294157", "#192b3f"]} position={[0, -0.46, 0]} />
      {nodes.map((n) => {
        const pos = positions[n.id]
        const size = n.id === "gateway" ? 1.6 : 0.9
        return (
          <group key={n.id}>
            {n.id !== "gateway" && (
              <Line
                points={[
                  [0, -0.28, 0],
                  [pos[0], -0.28, pos[2]],
                ]}
                color={n.color}
                lineWidth={2}
              />
            )}
            <group
              position={pos}
              onClick={(e) => {
                e.stopPropagation()
                select(n.id)
              }}
            >
              {[0, 1, 2].map((i) => (
                <mesh key={i} position={[0, i * 0.23 - 0.22, 0]}>
                  <boxGeometry args={[size, 0.17, size]} />
                  <meshStandardMaterial
                    color={n.id === selected ? n.color : "#243348"}
                    emissive={n.color}
                    emissiveIntensity={0.12}
                  />
                  <Edges color={n.color} />
                </mesh>
              ))}
            </group>
          </group>
        )
      })}
      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={4}
        maxDistance={16}
        maxPolarAngle={Math.PI * 0.47}
        mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
      />
    </>
  )
}
export default function OrbitScene({
  selected,
  select,
  fallback,
}: {
  selected: NodeId
  select: (id: NodeId) => void
  fallback: React.ReactNode
}) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.6]}
      camera={{ position: [7, 7, 8], fov: 43 }}
      fallback={fallback}
    >
      <Scene selected={selected} select={select} />
    </Canvas>
  )
}
