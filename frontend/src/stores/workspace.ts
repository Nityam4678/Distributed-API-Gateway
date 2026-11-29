import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { Environment, TimeRange } from "../types/telemetry"

type State = {
  environment: Environment
  range: TimeRange
  collapsed: boolean
  reducedMotion: boolean
  name: string
  notificationsRead: boolean
  setEnvironment: (value: Environment) => void
  setRange: (value: TimeRange) => void
  toggleSidebar: () => void
  setMotion: (value: boolean) => void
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
      name: "",
      notificationsRead: false,
      setEnvironment: (environment) => set({ environment }),
      setRange: (range) => set({ range }),
      toggleSidebar: () => set((s) => ({ collapsed: !s.collapsed })),
      setMotion: (reducedMotion) => set({ reducedMotion }),
      setName: (name) => set({ name }),
      markRead: () => set({ notificationsRead: true }),
    }),
    { name: "nexus-demo-preferences-v1" },
  ),
)
