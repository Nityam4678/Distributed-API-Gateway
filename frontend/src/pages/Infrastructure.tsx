import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useReducedMotion } from "framer-motion"
import {
  Box, FlaskConical, GitBranch, Maximize, Minimize, Pause, Play, RotateCcw, SlidersHorizontal,
} from "lucide-react"
import { ErrorBoundary, Loading } from "../components/common"
import { PageHead } from "../components/telemetry"
import { InfrastructureMap } from "../scenes/infrastructure/InfrastructureMap"
import { NodeInspector } from "../scenes/infrastructure/NodeInspector"
import { demoEvents, eventColors, eventLabels, type EventKind } from "../scenes/infrastructure/events"
import {
  components, edges, layers, statusColors, type NodeId, type Quality, type Source, type View,
} from "../scenes/infrastructure/graph"
import type { CameraCommand } from "../scenes/OrbitScene"
import { useWorkspace } from "../stores/workspace"
import "./infrastructure.css"

const OrbitScene = lazy(() => import("../scenes/OrbitScene"))
const views: View[] = ["Perspective", "Isometric", "Top"]
const qualities: Quality[] = ["Economy", "Balanced", "High"]
const eventKinds = Object.keys(eventColors) as EventKind[]

function hasWebGL() {
  try {
    const context = document.createElement("canvas").getContext("webgl2")
    context?.getExtension("WEBGL_lose_context")?.loseContext()
    return !!context
  } catch {
    return false
  }
}

export default function Infrastructure() {
  const [selected, setSelected] = useState<NodeId | null>("gateway")
  const [orbit, setOrbit] = useState(() => hasWebGL())
  const [unavailable, setUnavailable] = useState(!orbit)
  const [command, setCommand] = useState<CameraCommand>({ view: "Perspective", focus: null })
  const [source, setSource] = useState<Source>("demo")
  const [trafficEnabled, setTraffic] = useState(true)
  const [connections, setConnections] = useState(true)
  const [labels, setLabels] = useState(true)
  const [hidden, setHidden] = useState<Set<NodeId>>(() => new Set())
  const [fullscreen, setFullscreen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const quality = useWorkspace((s) => s.graphicsQuality)
  const setQuality = useWorkspace((s) => s.setGraphicsQuality)
  const preferredMotion = useWorkspace((s) => s.reducedMotion)
  const setMotion = useWorkspace((s) => s.setMotion)
  const environment = useWorkspace((s) => s.environment)
  const systemMotion = useReducedMotion()
  const reducedMotion = preferredMotion || systemMotion === true
  const demo = useMemo(() => demoEvents(), [])
  const visibleNodes = useMemo(() => components.filter((node) => !hidden.has(node.id)), [hidden])
  const visibleLinks = useMemo(
    () => connections ? edges.filter(({ from, to }) => !hidden.has(from) && !hidden.has(to)) : [],
    [connections, hidden],
  )
  const traffic = source === "demo" && trafficEnabled && !reducedMotion && visibleLinks.length > 0 ? demo : null

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === stage.current)
    document.addEventListener("fullscreenchange", update)
    return () => document.removeEventListener("fullscreenchange", update)
  }, [])

  useEffect(() => {
    if (!expanded) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [expanded])

  const fallbackToMap = useCallback(() => {
    setOrbit(false)
    setUnavailable(true)
  }, [])

  function openOrbit() {
    if (orbit) return
    if (!hasWebGL()) {
      fallbackToMap()
      return
    }
    setUnavailable(false)
    setOrbit(true)
  }

  function changeVisibility(id: NodeId, visible: boolean) {
    setHidden((current) => {
      const next = new Set(current)
      if (visible) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const select = useCallback((id: NodeId) => {
    setSelected(id)
    setHidden((current) => {
      if (!current.has(id)) return current
      const next = new Set(current)
      next.delete(id)
      return next
    })
    setCommand((previous) => ({ ...previous, focus: id }))
  }, [])

  function moveCamera(view = command.view) {
    setCommand({ view, focus: null })
  }

  async function toggleFullscreen() {
    if (expanded) {
      setExpanded(false)
    } else if (fullscreen) {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen()
    } else {
      try {
        if (!stage.current?.requestFullscreen) {
          setExpanded(true)
          return
        }
        await stage.current.requestFullscreen()
      } catch {
        setExpanded(true)
      }
    }
  }

  const graph = { nodes: visibleNodes, links: visibleLinks, selected, select, source, labels }
  const map = <InfrastructureMap {...graph} />
  const fallback = <MapFallback onShow={fallbackToMap}>{map}</MapFallback>
  const activeNode = components.find((node) => node.id === selected)

  return (
    <>
      <PageHead section="Infrastructure" title="3D infrastructure"
        detail="Explore the gateway’s traffic paths, deployment states, and service dependencies." />
      <div ref={stage} className={`nx-layout${expanded ? " nx-expanded" : ""}`}>
        <section className="panel nx-theater" aria-label="Topology viewer">
          <div className="nx-theater-head">
            <div>
              <h2>Gateway topology</h2>
              <p>{visibleNodes.length} of {components.length} nodes <span>·</span> {visibleLinks.length} connections</p>
            </div>
            <label className="nx-control nx-source">
              Data
              <select value={source} onChange={(e) => setSource(e.target.value as Source)}>
                <option value="demo">Demo deployment</option>
                <option value="configuration">Configuration only</option>
              </select>
            </label>
          </div>
          <div className="nx-toolbar" aria-label="Topology controls">
            <div className="segmented" aria-label="Topology mode">
              <button aria-pressed={orbit} onClick={openOrbit}><Box size={14} />3D</button>
              <button aria-pressed={!orbit} onClick={() => setOrbit(false)}><GitBranch size={14} />Map</button>
            </div>
            <label className="nx-control">
              View
              <select value={command.view} disabled={!orbit} onChange={(e) => moveCamera(e.target.value as View)}>
                {views.map((view) => <option key={view}>{view}</option>)}
              </select>
            </label>
            <label className="nx-control">
              Quality
              <select value={quality} disabled={!orbit} onChange={(e) => setQuality(e.target.value as Quality)}>
                {qualities.map((level) => <option key={level}>{level}</option>)}
              </select>
            </label>
            <div className="nx-toolbar-actions">
              <details className="nx-filters">
                <summary><SlidersHorizontal size={14} /> Visibility</summary>
                <div className="nx-filter-menu">
                  <label><input type="checkbox" checked={connections} onChange={(e) => setConnections(e.target.checked)} /> Connections</label>
                  <label><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Node labels</label>
                  <label title={systemMotion ? "Enabled by your device preferences" : undefined}>
                    <input type="checkbox" checked={reducedMotion} disabled={systemMotion === true}
                      onChange={(e) => setMotion(e.target.checked)} /> Reduce motion
                  </label>
                  <div className="nx-filter-heading"><span>Nodes</span><button onClick={() => setHidden(new Set())}>Show all</button></div>
                  {layers.map((layer) => (
                    <fieldset key={layer}>
                      <legend>{layer}</legend>
                      {components.filter((node) => node.layer === layer).map((node) => (
                        <label key={node.id}>
                          <input type="checkbox" checked={!hidden.has(node.id)} onChange={(e) => changeVisibility(node.id, e.target.checked)} />
                          {node.name}
                        </label>
                      ))}
                    </fieldset>
                  ))}
                </div>
              </details>
              <button className="nx-icon-button" onClick={() => moveCamera()} disabled={!orbit}
                aria-label="Reset camera" title="Reset camera"><RotateCcw size={15} /></button>
              <button className="nx-icon-button" onClick={() => void toggleFullscreen()}
                aria-label={fullscreen || expanded ? "Exit fullscreen" : "Fullscreen"}
                title={fullscreen || expanded ? "Exit fullscreen" : "Fullscreen"}>
                {fullscreen || expanded ? <Minimize size={16} /> : <Maximize size={16} />}
              </button>
            </div>
          </div>

          {unavailable && <p className="nx-notice" role="status">WebGL 2 is unavailable. You can inspect every component on the 2D map.</p>}
          <div className="nx-stage">
            {orbit ? (
              <ErrorBoundary fallback={fallback}>
                <Suspense fallback={<Loading />}>
                  <OrbitScene {...graph} command={command} quality={quality} reducedMotion={reducedMotion}
                    onUnavailable={fallbackToMap} traffic={traffic} fallback={fallback} />
                </Suspense>
              </ErrorBoundary>
            ) : map}
            {visibleNodes.length === 0 && <p className="nx-stage-message">All nodes are hidden. Use Visibility to show them.</p>}
            {orbit && activeNode && !hidden.has(activeNode.id) && (
              <a className="nx-stage-selection" href="#nx-node-inspector"><i style={{ background: activeNode.color }} />{activeNode.name}</a>
            )}
          </div>
          <div className="nx-traffic-bar">
            <div className="nx-traffic">
              <FlaskConical size={14} />
              <span>{source === "demo" ? (orbit ? "Demo request traffic" : "Demo request colors") : "Configuration snapshot"}</span>
              {source === "demo" && orbit && (
                <button className="nx-icon-button" disabled={reducedMotion || visibleLinks.length === 0}
                  aria-label={trafficEnabled ? "Pause demo traffic" : "Resume demo traffic"}
                  title={trafficEnabled ? "Pause demo traffic" : "Resume demo traffic"}
                  onClick={() => setTraffic((enabled) => !enabled)}>
                  {trafficEnabled ? <Pause size={13} /> : <Play size={13} />}
                </button>
              )}
            </div>
            {source === "demo" && (
              <ul className="nx-event-legend" aria-label="Request colors">
                {eventKinds.map((kind) => (
                  <li key={kind}><i style={{ background: eventColors[kind] }} />{eventLabels[kind]}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="nx-theater-foot">
            <span>{orbit ? "Drag to orbit · Scroll to zoom · Right-drag to pan" : "Select a component to inspect it"}</span>
            <ul className="nx-state-legend" aria-label={source === "demo" ? "Demo deployment statuses" : "Configuration statuses"}>
              {Object.entries(statusColors).map(([status, color]) => <li key={status}><i style={{ background: color }} />{status}</li>)}
            </ul>
          </div>
        </section>
        <NodeInspector node={activeNode} source={source} environment={environment} reducedMotion={reducedMotion} select={select}
          clear={() => setSelected(null)} />
      </div>
    </>
  )
}

function MapFallback({ onShow, children }: { onShow: () => void; children: React.ReactNode }) {
  useEffect(onShow, [onShow])
  return children
}
