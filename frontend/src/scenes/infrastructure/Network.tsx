import { useLayoutEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import {
  BufferAttribute, Color, DynamicDrawUsage, InstancedMesh, Object3D, QuadraticBezierCurve3, Vector3,
} from "three"
import { byId, type Edge, type NodeId } from "./graph"
import { eventColors, PacketPool, type TrafficSource } from "./events"

function curvesFor(links: Edge[]) {
  return links.map((edge) => {
    const start = new Vector3(...byId[edge.from].position)
    const end = new Vector3(...byId[edge.to].position)
    start.y = end.y = -.1
    const mid = start.clone().lerp(end, .5)
    mid.y += .18 + Math.min(start.distanceTo(end) * .035, .65)
    mid.z += (start.x - end.x) * .065
    return new QuadraticBezierCurve3(start, mid, end)
  })
}

type PacketsProps = {
  links: Edge[]
  curves: QuadraticBezierCurve3[]
  capacity: number
  source: TrafficSource
}

function Packets({ links, curves, capacity, source }: PacketsProps) {
  const mesh = useRef<InstancedMesh>(null!)
  const pool = useMemo(() => new PacketPool(links, capacity), [links, capacity])
  const transform = useMemo(() => new Object3D(), [])
  const color = useMemo(() => new Color(), [])
  const invalidate = useThree((state) => state.invalidate)

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.current.count = 0
    const unsubscribe = source.subscribe((event) => {
      pool.accept(event, performance.now())
      if (!document.hidden) invalidate()
    })
    const refresh = () => { if (!document.hidden) invalidate() }
    document.addEventListener("visibilitychange", refresh)
    return () => {
      unsubscribe()
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [pool, source, invalidate])

  useFrame(() => {
    const target = mesh.current
    const now = performance.now()
    let used = 0
    for (const packet of pool.slots) {
      if (!packet.node && packet.edgeIndex < 0) continue
      const progress = (now - packet.start) / (packet.node ? 550 : 1080)
      if (progress >= 1) {
        packet.edgeIndex = -1
        packet.node = null
        continue
      }
      if (packet.node) {
        transform.position.set(...byId[packet.node].position)
        transform.position.y = 1.3 + progress * .5
        transform.scale.setScalar(1 + (1 - progress) * 2.8)
      } else {
        curves[packet.edgeIndex].getPoint(packet.reverse ? 1 - progress : progress, transform.position)
        transform.scale.setScalar(1)
      }
      transform.updateMatrix()
      target.setMatrixAt(used, transform.matrix)
      target.setColorAt(used, color.set(eventColors[packet.kind]).multiplyScalar(2.5))
      used++
    }
    if (used || target.count) {
      target.count = used
      target.instanceMatrix.needsUpdate = true
      if (target.instanceColor) target.instanceColor.needsUpdate = true
    }
    if (used && !document.hidden) invalidate()
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, capacity]} frustumCulled={false}>
      <sphereGeometry args={[.085, 8, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

type NetworkProps = { links: Edge[]; selected: NodeId | null; traffic: TrafficSource | null; capacity: number }

export function Network({ links, selected, traffic, capacity }: NetworkProps) {
  const curves = useMemo(() => curvesFor(links), [links])
  const colorBuffer = useRef<BufferAttribute>(null)
  const paths = useMemo(() => {
    const positions: number[] = []
    const ranges = curves.map((curve, index) => {
      const edge = links[index]
      const dotted = edge.kind === "Monitoring"
      const start = positions.length
      const points = curve.getPoints(36)
      for (let step = 0; step < points.length - 1; step++) {
        if (dotted && step % 3 === 2) continue
        const from = points[step]
        const to = points[step + 1]
        positions.push(from.x, from.y, from.z, to.x, to.y, to.z)
      }
      return { edge, start, end: positions.length }
    })
    return { ranges, positions: new Float32Array(positions), colors: new Float32Array(positions.length) }
  }, [curves, links])

  useLayoutEffect(() => {
    const color = new Color()
    for (const { edge, start, end } of paths.ranges) {
      const focused = edge.from === selected || edge.to === selected
      color.set(edge.kind === "Monitoring" ? "#d9a678" : byId[edge.to].color).multiplyScalar(focused ? 1.9 : .58)
      for (let index = start; index < end; index += 3) color.toArray(paths.colors, index)
    }
    if (colorBuffer.current) colorBuffer.current.needsUpdate = true
  }, [paths, selected])

  if (links.length === 0) return null

  return (
    <>
      <lineSegments>
        <bufferGeometry key={links.map(({ id }) => id).join(",")}>
          <bufferAttribute attach="attributes-position" args={[paths.positions, 3]} />
          <bufferAttribute ref={colorBuffer} attach="attributes-color" args={[paths.colors, 3]} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors toneMapped={false} />
      </lineSegments>
      {traffic && <Packets key={capacity} links={links} curves={curves} capacity={capacity} source={traffic} />}
    </>
  )
}
