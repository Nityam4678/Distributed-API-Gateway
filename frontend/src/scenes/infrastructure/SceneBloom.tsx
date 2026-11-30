import { useEffect, useMemo, useRef, type ComponentRef } from "react"
import { useThree } from "@react-three/fiber"
import { Bloom, EffectComposer } from "@react-three/postprocessing"
import type { Quality } from "./graph"

export function SceneBloom({ quality }: { quality: Exclude<Quality, "Economy"> }) {
  const camera = useThree((state) => state.camera)
  const renderer = useThree((state) => state.gl)
  const original = useMemo(() => ({ autoClear: renderer.autoClear, toneMapping: renderer.toneMapping }), [renderer])
  const composer = useRef<ComponentRef<typeof EffectComposer>>(null)
  const mounted = useRef<ComponentRef<typeof EffectComposer> | null>(null)

  useEffect(() => {
    const instance = composer.current
    mounted.current = instance
    return () => {
      mounted.current = null
      queueMicrotask(() => {
        // Strict Mode can replay the effect using the same composer.
        if (instance && mounted.current !== instance) instance.dispose()
      })
    }
  }, [camera, quality])

  useEffect(() => {
    return () => {
      renderer.autoClear = original.autoClear
      renderer.toneMapping = original.toneMapping
    }
  }, [original, renderer])

  const high = quality === "High"
  return (
    <EffectComposer ref={composer} camera={camera} multisampling={high ? 4 : 0}>
      <Bloom
        intensity={high ? .46 : .37}
        luminanceThreshold={.82}
        luminanceSmoothing={.18}
        mipmapBlur={high}
        radius={.65}
      />
    </EffectComposer>
  )
}
