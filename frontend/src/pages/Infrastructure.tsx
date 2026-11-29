import { lazy, Suspense, useState } from "react"
import { Box, GitBranch, RotateCcw } from "lucide-react"
import { Badge, ErrorBoundary, Loading, Panel } from "../components/common"
import { PageHead } from "../components/telemetry"
import { TopologyDiagram } from "../scenes/TopologyDiagram"
import { nodes, nodeInfo, type NodeId } from "../scenes/topology"
const OrbitScene = lazy(() => import("../scenes/OrbitScene"))
export default function Infrastructure() {
  const [selected, setSelected] = useState<NodeId>("gateway")
  const [orbit, setOrbit] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [reset, setReset] = useState(0)
  function openOrbit() {
    if (orbit) return
    const canvas = document.createElement("canvas")
    const context = window.WebGL2RenderingContext && canvas.getContext("webgl2")
    if (!context) {
      setUnavailable(true)
      return
    }
    context.getExtension("WEBGL_lose_context")?.loseContext()
    setUnavailable(false)
    setOrbit(true)
  }
  const node = nodeInfo(selected)
  const diagram = <TopologyDiagram selected={selected} onSelect={setSelected} />
  return (
    <>
      <PageHead
        section="Infrastructure"
        title="3D infrastructure"
        detail="Explore the gateway’s logical topology and inspect each component."
      />
      <div className="wide-split">
        <Panel
          className="map-card"
          title="Gateway topology"
          action={
            <div className="segmented">
              <button aria-pressed={!orbit} onClick={() => setOrbit(false)}>
                <GitBranch size={14} /> Map
              </button>
              <button aria-pressed={orbit} onClick={openOrbit}>
                <Box size={14} /> 3D
              </button>
            </div>
          }
        >
          <div className={"map-surface scene-stage" + (orbit ? " orbit" : "")}>
            {unavailable && (
              <p role="status">WebGL 2 is unavailable. You can inspect each node on the map.</p>
            )}
            {orbit ? (
              <ErrorBoundary
                fallback={
                  <>
                    <p role="status">WebGL unavailable. Showing the interactive map.</p>
                    {diagram}
                  </>
                }
              >
                <Suspense fallback={<Loading />}>
                  <OrbitScene
                    key={reset}
                    selected={selected}
                    select={setSelected}
                    fallback={<p>WebGL unavailable. Select Map to explore the topology.</p>}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (
              diagram
            )}
          </div>
          <div className="console-foot">
            <span>
              {orbit ? "Drag to orbit · Scroll to zoom" : "Select a component to inspect it"}
            </span>
            {orbit && (
              <button onClick={() => setReset((v) => v + 1)}>
                <RotateCcw size={13} /> Reset view
              </button>
            )}
          </div>
        </Panel>
        <Panel title="Node inspector" subtitle="Logical components">
          <div className="node-list">
            {nodes.map((n) => (
              <button aria-pressed={n.id === selected} key={n.id} onClick={() => setSelected(n.id)}>
                <span className="dot" style={{ background: n.color }} />
                {n.title}
              </button>
            ))}
          </div>
          <div className="inspector">
            <Badge>Selected node</Badge>
            <h3>{node.title}</h3>
            <p>{node.detail}</p>
          </div>
        </Panel>
      </div>
    </>
  )
}
