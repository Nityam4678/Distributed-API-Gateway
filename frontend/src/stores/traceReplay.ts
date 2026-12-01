import { create } from "zustand"
import type { RequestTelemetryEvent } from "../types/liveTelemetry"

type Replay = { id: string; generation: number; events: RequestTelemetryEvent[] }
export const useTraceReplay = create<{ replay: Replay | null; setReplay: (replay: Replay | null) => void }>((set) => ({
  replay: null,
  setReplay: (replay) => set({ replay }),
}))
