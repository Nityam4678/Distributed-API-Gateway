import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useReducedMotion } from "framer-motion"
import {
  Activity, Box, GitBranch, Maximize, Minimize, Pause, Play, RotateCcw, SlidersHorizontal,
} from "lucide-react"
import { ErrorBoundary, Loading } from "../components/common"
import { PageHead } from "../components/telemetry"
import { InfrastructureMap } from "../scenes/infrastructure/InfrastructureMap"
import { NodeInspector } from "../scenes/infrastructure/NodeInspector"
import { trafficFeed, eventColors, eventLabels, type EventKind } from "../scenes/infrastructure/events"
import {
  byId, layers, statusColors, statusName, type NodeId, type Quality, type View,
} from "../scenes/infrastructure/graph"
import type { CameraCommand } from "../scenes/OrbitScene"
import { useWorkspace } from "../stores/workspace"
import { DataState } from "../components/observability"
import { useObservability } from "../hooks/useObservability"
import { useLiveTelemetry } from "../hooks/useLiveTelemetry"
import { LiveTelemetryPanel, StreamIndicator } from "../components/liveTelemetry"
import { useTraceReplay } from "../stores/traceReplay"
import { useMonitoringSession } from "../stores/monitoringSession"
import { useAssistantTopology } from "../stores/assistantTopology"
import { Button } from "../components/ui/button"
import type { ObservabilityEndpoints } from "../types/telemetry"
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

export default function Infrastructure({ embedded = false }: { embedded?: boolean }) {
  const query = useObservability("topology")
  return (
    <>
      {!embedded && <PageHead section="Infrastructure" title="3D infrastructure"
        detail="Explore observed health, request paths, and service dependencies." range />}
      <DataState query={query} source={query.data?.source} />
      {query.authorized && query.data && <LiveInfrastructure topology={query.data} embedded={embedded} />}
    </>
  )
}

function LiveInfrastructure({ topology, embedded }: { topology: ObservabilityEndpoints["topology"]; embedded: boolean }) {
  const components = useMemo(() => {
    const pool = new Set(["gateway", "api1", "api2"])
    const impaired = topology.nodes.some(({ id, status }) => pool.has(id) && (status === "degraded" || status === "offline"))
    return topology.nodes.map((node) => ({ ...byId[node.id], ...node,
      color: node.status === "degraded" || node.status === "offline" ? statusColors[node.status] : byId[node.id].color,
      alternative: impaired && pool.has(node.id) && node.status === "healthy" }))
  }, [topology.nodes])
  const edges = topology.edges
  const [selected, setSelected] = useState<NodeId | null>("gateway")
  const [orbit, setOrbit] = useState(() => hasWebGL())
  const [unavailable, setUnavailable] = useState(!orbit)
  const [command, setCommand] = useState<CameraCommand>({ view: "Perspective", focus: null })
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
  const systemMotion = useReducedMotion()
  const reducedMotion = preferredMotion || systemMotion === true
  const visibleNodes = useMemo(() => components.filter((node) => !hidden.has(node.id)), [components, hidden])
  const visibleLinks = useMemo(
    () => connections ? edges.filter(({ from, to }) => !hidden.has(from) && !hidden.has(to)) : [],
    [connections, edges, hidden],
  )
  const canAnimate = orbit && trafficEnabled && !reducedMotion && visibleLinks.length > 0
  const feed = useMemo(trafficFeed, [])
  const visible = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes])
  const replayVisibility = useRef(visible)
  const generation = useMonitoringSession((state) => state.generation)
  const assistantFocus = useAssistantTopology((state) => state.focus)
  const setAssistantFocus = useAssistantTopology((state) => state.setFocus)
  const setAssistantContext = useAssistantTopology((state) => state.setContext)
  const replay = useTraceReplay((state) => !embedded && state.replay?.generation === generation ? state.replay : null)
  const resetReplay = useTraceReplay((state) => state.setReplay)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const live = useLiveTelemetry((events) => {
    if (canAnimate && !replay) feed.update(events, visible)
  })
  const recovery = live.events.find((event) => event.type === "service.status_changed" && event.status === "healthy" &&
    (event.previousStatus === "offline" || event.previousStatus === "degraded") && Date.now() - event.timestamp < 30_000 &&
    components.some(({ id, status }) => id === event.destinationNode && status === "healthy"))
  const traffic = canAnimate && (replay || !live.paused && live.stream === "live") ? feed : null

  useEffect(() => { replayVisibility.current = visible }, [visible])

  useEffect(() => {
    if (!replay || !playing || !canAnimate) return
    const timed = replay.events.filter((event) => event.durationMs != null)
    const maximum = Math.max(0, ...timed.map(({ durationMs }) => durationMs!))
    const scale = Math.max(1, maximum / 20_000)
    const timers: number[] = []
    let start: number | undefined
    const wait = () => {
      if (!feed.ready()) return
      window.clearTimeout(deadline)
      window.clearInterval(poll)
      start = performance.now()
      for (const event of timed) {
        timers.push(window.setTimeout(() => {
          setProgress(event.type)
          feed.update([event], replayVisibility.current)
        }, event.durationMs! / scale))
      }
      timers.push(window.setTimeout(() => {
        setPlaying(false)
        setProgress("Replay complete")
      }, maximum / scale + 1100))
    }
    setProgress("Preparing replay")
    const poll = window.setInterval(wait, 50)
    const deadline = window.setTimeout(() => {
      if (start === undefined) {
        setPlaying(false)
        setProgress("Replay unavailable")
      }
    }, 5000)
    return () => {
      window.clearInterval(poll)
      window.clearTimeout(deadline)
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [replay, playing, canAnimate, feed])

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

  useEffect(() => {
    if (!embedded && selected && components.some(({ id }) => id === selected)) setAssistantContext({ node: selected, generation })
  }, [components, embedded, generation, selected, setAssistantContext])
  useEffect(() => {
    if (embedded || !assistantFocus || assistantFocus.generation !== generation) return
    if (!components.some(({ id }) => id === assistantFocus.node)) return
    select(assistantFocus.node)
    setAssistantFocus(null)
  }, [assistantFocus, components, embedded, generation, select, setAssistantFocus])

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

  const graph = { nodes: visibleNodes, links: visibleLinks, selected, select, labels }
  const map = <InfrastructureMap {...graph} />
  const fallback = <MapFallback onShow={fallbackToMap}>{map}</MapFallback>
  const activeNode = components.find((node) => node.id === selected)

  return (
    <>
      {replay && <div className="trace-replay-bar">
        <div><strong>Request replay</strong><code>{replay.id}</code>
          <small role="status">{reducedMotion ? "Replay paused by the reduced-motion setting" : !orbit ? "Switch to 3D to replay" : !canAnimate ? "Enable traffic animation and connections to replay" : progress ?? "Observed events · Long traces play at increased speed"}</small>
        </div>
        <Button disabled={!canAnimate} onClick={() => { setPlaying(!playing); if (playing) setProgress("Replay stopped") }}>
          {playing ? "Stop replay" : "Play observed trace"}
        </Button>
        <Button onClick={() => { setPlaying(false); setProgress(null); resetReplay(null) }}>Return to live</Button>
      </div>}
      <div ref={stage} className={`nx-layout${expanded ? " nx-expanded" : ""}`}>
        <section className="panel nx-theater" aria-label="Topology viewer">
          <div className="nx-theater-head">
            <div>
              <h2>Gateway topology</h2>
              <p>{visibleNodes.length} of {components.length} nodes <span>·</span> {visibleLinks.length} connections</p>
            </div>
            <small className="muted">Health checked {new Date(topology.observedAt).toLocaleTimeString()}</small>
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
          {components.some(({ alternative }) => alternative) && <p className="nx-notice" role="status">
            Healthy alternatives {components.filter(({ alternative }) => alternative).map(({ name }) => name).join(", ")}. Request paths reflect observed events.
          </p>}
          {recovery?.type === "service.status_changed" && <p className="nx-notice" role="status">
            Health checks confirmed recovery for {byId[recovery.destinationNode].name} at {new Date(recovery.timestamp).toLocaleTimeString()}.
          </p>}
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
              <Activity size={14} />
              <StreamIndicator state={live.stream} />
              {orbit && (
                <button className="nx-icon-button" disabled={reducedMotion || visibleLinks.length === 0}
                  aria-label={trafficEnabled ? "Pause traffic animation" : "Resume traffic animation"}
                  title={trafficEnabled ? "Pause traffic animation" : "Resume traffic animation"}
                  onClick={() => setTraffic((enabled) => !enabled)}>
                  {trafficEnabled ? <Pause size={13} /> : <Play size={13} />}
                </button>
              )}
            </div>
            {orbit && (
              <ul className="nx-event-legend" aria-label="Request colors">
                {eventKinds.map((kind) => (
                  <li key={kind}><i style={{ background: eventColors[kind] }} />{eventLabels[kind]}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="nx-theater-foot">
            <span>{orbit ? "Drag to orbit · Scroll to zoom · Right-drag to pan" : "Select a component to inspect it"}</span>
            <ul className="nx-state-legend" aria-label="Observed health states">
              {Object.entries(statusColors).map(([status, color]) => <li key={status}><i style={{ background: color }} />{statusName(status as keyof typeof statusColors)}</li>)}
            </ul>
          </div>
        </section>
        <NodeInspector node={activeNode} nodes={components} links={edges} reducedMotion={reducedMotion} select={select}
          clear={() => setSelected(null)} />
      </div>
      <LiveTelemetryPanel feed={live} />
    </>
  )
}

function MapFallback({ onShow, children }: { onShow: () => void; children: React.ReactNode }) {
  useEffect(onShow, [onShow])
  return children
}
