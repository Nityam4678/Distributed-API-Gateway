import type { ComponentRef, ReactNode } from "react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { Grid, OrbitControls } from "@react-three/drei"
import { MathUtils, OrthographicCamera, PerspectiveCamera, Spherical, Vector3 } from "three"
import { SceneBloom } from "./infrastructure/SceneBloom"
import { Models } from "./infrastructure/Models"
import { Network } from "./infrastructure/Network"
import { budgets, byId, type GraphProps, type NodeId, type Quality, type View } from "./infrastructure/graph"
import type { TrafficSource } from "./infrastructure/events"

export type CameraCommand = { view: View; focus: NodeId | null }

type SceneProps = GraphProps & {
  command: CameraCommand
  reducedMotion: boolean
  quality: Quality
  traffic: TrafficSource | null
  onUnavailable: () => void
}

const directions: Record<View, Vector3> = {
  Perspective: new Vector3(.28, .72, 1),
  Isometric: new Vector3(1, 1, 1),
  Top: new Vector3(0, 1, .001),
}
const fieldOfView = 41
const halfFov = MathUtils.degToRad(fieldOfView / 2)
const frustumHeight = 20

function CameraRig({
  command,
  reducedMotion,
}: Pick<SceneProps, "command" | "reducedMotion">) {
  const size = useThree((state) => state.size)
  const set = useThree((state) => state.set)
  const invalidate = useThree((state) => state.invalidate)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const cameras = useMemo(() => ({
    perspective: new PerspectiveCamera(fieldOfView, 1, .1, 180),
    ortho: Object.assign(new OrthographicCamera(-10, 10, 10, -10, .1, 180), { manual: true }),
  }), [])
  const camera = command.view === "Perspective" ? cameras.perspective : cameras.ortho
  const lastCamera = useRef<typeof camera | null>(null)
  const initialized = useRef(false)
  const animating = useRef(false)
  const pivot = useRef(new Vector3())
  const goal = useMemo(() => ({
    target: new Vector3(),
    orbit: new Spherical(),
    zoom: 1,
  }), [])
  const scratch = useMemo(() => ({
    offset: new Vector3(),
    orbit: new Spherical(),
  }), [])
  const aspect = size.width / Math.max(size.height, 1)

  useLayoutEffect(() => {
    if (!controls.current || !aspect) return
    const orbitControls = controls.current
    cameras.perspective.aspect = aspect
    cameras.perspective.updateProjectionMatrix()
    cameras.ortho.left = -(frustumHeight * aspect) / 2
    cameras.ortho.right = -cameras.ortho.left

    const previous = lastCamera.current
    if (previous && previous !== camera) {
      camera.position.copy(previous.position)
      if (camera === cameras.ortho) {
        const previousHeight = previous.position.distanceTo(pivot.current) * 2 * Math.tan(halfFov)
        camera.zoom = frustumHeight / previousHeight
      } else {
        const distance = frustumHeight / (2 * previous.zoom * Math.tan(halfFov))
        camera.position.sub(pivot.current).setLength(distance).add(pivot.current)
      }
    }
    camera.updateProjectionMatrix()
    lastCamera.current = camera
    orbitControls.target.copy(pivot.current)
    set({ camera })

    const position = command.focus && byId[command.focus].position
    const height = position ? Math.max(4.6, 4.6 / aspect) : Math.max(16, 23 / aspect)
    goal.target.set(position ? position[0] : -.25, position ? .5 : .22, position ? position[2] : 0)
    goal.orbit.setFromVector3(directions[command.view])
    goal.orbit.radius = camera === cameras.ortho ? 36 : height / (2 * Math.tan(halfFov))
    goal.zoom = camera === cameras.ortho ? frustumHeight / height : 1

    if (!initialized.current || reducedMotion) {
      orbitControls.target.copy(goal.target)
      pivot.current.copy(goal.target)
      camera.position.setFromSpherical(goal.orbit).add(goal.target)
      camera.zoom = goal.zoom
      camera.updateProjectionMatrix()
      orbitControls.update()
      initialized.current = true
      animating.current = false
    } else {
      animating.current = true
    }
    invalidate()
  }, [aspect, camera, cameras, command, goal, invalidate, reducedMotion, set])

  useFrame((_, delta) => {
    if (!animating.current || !controls.current) return
    const control = controls.current
    scratch.orbit.setFromVector3(scratch.offset.copy(camera.position).sub(control.target))
    const turn = Math.atan2(
      Math.sin(goal.orbit.theta - scratch.orbit.theta),
      Math.cos(goal.orbit.theta - scratch.orbit.theta),
    )
    const done =
      control.target.distanceToSquared(goal.target) < .0001 &&
      Math.abs(goal.orbit.radius - scratch.orbit.radius) < .015 &&
      Math.abs(goal.orbit.phi - scratch.orbit.phi) < .002 &&
      Math.abs(turn) < .002 &&
      Math.abs(goal.zoom - camera.zoom) < .002
    const weight = done ? 1 : 1 - Math.exp(-9 * Math.min(delta, .05))
    control.target.lerp(goal.target, weight)
    scratch.orbit.theta += turn * weight
    scratch.orbit.phi = MathUtils.lerp(scratch.orbit.phi, goal.orbit.phi, weight)
    scratch.orbit.radius = MathUtils.lerp(scratch.orbit.radius, goal.orbit.radius, weight)
    camera.position.setFromSpherical(scratch.orbit).add(control.target)
    if (camera === cameras.ortho) {
      camera.zoom = MathUtils.lerp(camera.zoom, goal.zoom, weight)
      camera.updateProjectionMatrix()
    }
    control.update()
    animating.current = !done
    if (!done) invalidate()
  })

  return (
    <OrbitControls
      ref={controls}
      camera={camera}
      enableDamping={!reducedMotion}
      dampingFactor={.13}
      minDistance={3}
      maxDistance={180}
      minZoom={.2}
      maxZoom={9}
      maxPolarAngle={Math.PI * .48}
      onChange={() => {
        if (controls.current) pivot.current.copy(controls.current.target)
      }}
      onStart={() => { animating.current = false }}
    />
  )
}

function AdaptiveResolution({ quality, active }: { quality: Quality; active: boolean }) {
  const { setDpr } = useThree()
  const cap = budgets[quality].dpr
  const resolution = useRef(1)
  const sample = useRef({ elapsed: 0, frames: 0 })
  useEffect(() => {
    resolution.current = Math.min(window.devicePixelRatio || 1, cap)
    sample.current = { elapsed: 0, frames: 0 }
    setDpr(resolution.current)
  }, [active, cap, setDpr])

  useFrame((_, delta) => {
    if (!active || delta > .25) return
    const measurements = sample.current
    measurements.elapsed += delta
    measurements.frames++
    if (measurements.elapsed < 1.4) return
    const fps = measurements.frames / measurements.elapsed
    measurements.elapsed = 0
    measurements.frames = 0
    const ceiling = Math.min(window.devicePixelRatio || 1, cap)
    const next = Math.min(ceiling, Math.max(.65, resolution.current + (fps < 38 ? -.2 : fps > 55 ? .1 : 0)))
    if (Math.abs(next - resolution.current) > .01) {
      resolution.current = next
      setDpr(next)
    }
  })
  return null
}

function ContextMonitor({ onUnavailable }: Pick<SceneProps, "onUnavailable">) {
  const gl = useThree((state) => state.gl)
  useEffect(() => {
    const canvas = gl.domElement
    canvas.addEventListener("webglcontextlost", onUnavailable)
    return () => canvas.removeEventListener("webglcontextlost", onUnavailable)
  }, [gl, onUnavailable])
  return null
}

function Scene(props: SceneProps) {
  const { selected, links, quality, traffic, onUnavailable } = props
  const [hovered, setHovered] = useState<NodeId | null>(null)
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    gl.domElement.style.cursor = hovered ? "pointer" : "grab"
    return () => { gl.domElement.style.cursor = "" }
  }, [gl, hovered])
  useEffect(() => {
    const canvas = gl.domElement
    const clearHover = () => setHovered(null)
    canvas.addEventListener("pointerleave", clearHover)
    return () => canvas.removeEventListener("pointerleave", clearHover)
  }, [gl])

  return (
    <>
      <color attach="background" args={["#080f1a"]} />
      <fog attach="fog" args={["#080f1a", 30, 90]} />
      <ambientLight intensity={1.3} />
      <directionalLight color="#c8dfff" position={[4, 12, 7]} intensity={2.4} />
      <directionalLight color="#7965fa" position={[-8, 4, -6]} intensity={1.1} />
      <Grid
        args={[1, 1]}
        position={[0, -.56, 0]}
        cellSize={.75}
        cellThickness={.6}
        cellColor="#254050"
        sectionSize={3}
        sectionThickness={1}
        sectionColor="#365267"
        fadeDistance={40}
        fadeStrength={1.2}
        infiniteGrid
      />
      <CameraRig command={props.command} reducedMotion={props.reducedMotion} />
      <Models {...props} hovered={hovered} hover={setHovered} />
      <Network links={links} selected={selected} traffic={traffic} capacity={budgets[quality].packets} />
      <AdaptiveResolution quality={quality} active={traffic !== null} />
      <ContextMonitor onUnavailable={onUnavailable} />
      {quality !== "Economy" && <SceneBloom quality={quality} />}
    </>
  )
}

export default function OrbitScene({ fallback, ...props }: SceneProps & { fallback: ReactNode }) {
  return (
    <Canvas
      frameloop={props.traffic && props.links.length ? "always" : "demand"}
      gl={{ antialias: props.quality === "Economy", powerPreference: "high-performance" }}
      dpr={1}
      fallback={fallback}
      aria-label="Interactive 3D infrastructure topology"
      className="nx-orbit"
    >
      <Scene {...props} />
    </Canvas>
  )
}
