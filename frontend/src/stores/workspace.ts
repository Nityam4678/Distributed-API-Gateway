import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { TimeRange } from "../types/telemetry"
import type { Quality } from "../scenes/infrastructure/graph"

type State = {
  range: TimeRange
  collapsed: boolean
  reducedMotion: boolean
  graphicsQuality: Quality
  name: string
  notificationsRead: boolean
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
      range: "1h",
      collapsed: false,
      reducedMotion: false,
      graphicsQuality: "Balanced",
      name: "",
      notificationsRead: false,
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
