import { create } from "zustand"
import type { NodeId } from "../types/telemetry"

type Target = { node: NodeId; generation: number }
export const useAssistantTopology = create<{
  context: Target | null; focus: Target | null
  setContext: (context: Target) => void; setFocus: (focus: Target | null) => void
}>((set) => ({ context: null, focus: null, setContext: (context) => set({ context }), setFocus: (focus) => set({ focus }) }))
