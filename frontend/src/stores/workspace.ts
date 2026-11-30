import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { Environment, TimeRange } from "../types/telemetry"
import type { Quality } from "../scenes/infrastructure/graph"

type State = {
  environment: Environment
  range: TimeRange
  collapsed: boolean
  reducedMotion: boolean
  graphicsQuality: Quality
  name: string
  notificationsRead: boolean
  setEnvironment: (value: Environment) => void
  setRange: (value: TimeRange) => void
  toggleSidebar: () => void
  setMotion: (value: boolean) => void
  setGraphicsQuality: (value: Quality) => void
  setName: (value: string) => void
  markRead: () => void
}

export const useWorkspace = create<State>()(
  persist(
    (set) => ({
      environment: "Production",
      range: "1h",
      collapsed: false,
      reducedMotion: false,
      graphicsQuality: "Balanced",
      name: "",
      notificationsRead: false,
      setEnvironment: (environment) => set({ environment }),
      setRange: (range) => set({ range }),
      toggleSidebar: () => set((s) => ({ collapsed: !s.collapsed })),
      setMotion: (reducedMotion) => set({ reducedMotion }),
      setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),
      setName: (name) => set({ name }),
      markRead: () => set({ notificationsRead: true }),
    }),
    { name: "nexus-demo-preferences-v1" },
  ),
)
