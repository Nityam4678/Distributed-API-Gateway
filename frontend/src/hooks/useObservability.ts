import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useMonitoringSession } from "../stores/monitoringSession"
import { useWorkspace } from "../stores/workspace"
import { ObservabilityError, readObservability } from "../services/observability"
import type { ObservabilityEndpoints } from "../types/telemetry"

export function useObservability<K extends keyof ObservabilityEndpoints>(endpoint: K, enabled = true) {
  const token = useMonitoringSession((state) => state.token)
  const generation = useMonitoringSession((state) => state.generation)
  const range = useWorkspace((state) => state.range)
  const queryClient = useQueryClient()
  const rangeTag = ["health", "services"].includes(endpoint) ? "" : "?range=" + range
  const interval = endpoint === "traffic" ? 6_000 : endpoint === "timeseries" ? 30_000 : 15_000

  const query = useQuery({
    queryKey: ["observability", generation, endpoint, rangeTag],
    enabled: Boolean(token) && enabled,
    queryFn: async ({ signal }) => {
      try {
        return await readObservability(endpoint, token!, rangeTag, signal)
      } catch (error) {
        if (error instanceof ObservabilityError && (error.status === 401 || error.status === 403)) {
          useMonitoringSession.getState().end(generation)
          queryClient.removeQueries({ queryKey: ["observability", generation] })
        }
        throw error
      }
    },
    refetchInterval: interval,
    staleTime: interval / 2,
    gcTime: 60_000,
    refetchOnWindowFocus: true,
    retry: (count, error) => count < 2 &&
      (!(error instanceof ObservabilityError) || error.status === 0 || error.status >= 500),
    retryDelay: (attempt) => 750 * 2 ** attempt,
  })
  return { ...query, authorized: Boolean(token), freshFor: interval * 2 }
}
