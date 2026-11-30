import { create } from "zustand"

type MonitoringSession = {
  token: string | null
  generation: number
  start: (token: string) => void
  end: (generation?: number) => void
}

export const useMonitoringSession = create<MonitoringSession>((set) => ({
  token: null,
  generation: 0,
  start: (token) => set((state) => ({ token, generation: state.generation + 1 })),
  end: (generation) => set((state) => generation === undefined || generation === state.generation
    ? { token: null, generation: state.generation + 1 }
    : state),
}))
