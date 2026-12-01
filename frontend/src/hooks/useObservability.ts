import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useMonitoringSession } from "../stores/monitoringSession"
import { useWorkspace } from "../stores/workspace"
import { ObservabilityError, readObservability } from "../services/observability"
import type { ObservabilityEndpoints } from "../types/telemetry"

export function useObservability<K extends keyof ObservabilityEndpoints>(endpoint: K, enabled = true, filters: Record<string, string> = {}, id?: string) {
  const token = useMonitoringSession((state) => state.token)
  const generation = useMonitoringSession((state) => state.generation)
  const range = useWorkspace((state) => state.range)
  const queryClient = useQueryClient()
  const params = new URLSearchParams()
  if (!["health", "services", "requestTrace", "cache/ttl", "database", "database/compare"].includes(endpoint)) params.set("range", range)
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
  params.sort()
  const rangeTag = params.size ? "?" + params : ""
  const interval = endpoint === "traffic" ? 6_000 : endpoint === "timeseries" || endpoint === "cache/ttl" ? 30_000 : 15_000
  const onDemand = endpoint === "database/compare" || endpoint === "requestTrace"

  const query = useQuery({
    queryKey: ["observability", generation, endpoint, rangeTag, id],
    enabled: Boolean(token) && enabled,
    queryFn: async ({ signal }) => {
      try {
        return await readObservability(endpoint, token!, rangeTag, signal, id)
      } catch (error) {
        if (error instanceof ObservabilityError && (error.status === 401 || error.status === 403)) {
          useMonitoringSession.getState().end(generation)
          queryClient.removeQueries({ queryKey: ["observability", generation] })
        }
        throw error
      }
    },
    refetchInterval: onDemand ? false : interval,
    staleTime: interval / 2,
    gcTime: 60_000,
    refetchOnWindowFocus: !onDemand,
    retry: (count, error) => count < 2 &&
      (!(error instanceof ObservabilityError) || error.status === 0 || error.status >= 500),
    retryDelay: (attempt) => 750 * 2 ** attempt,
  })
  return { ...query, authorized: Boolean(token), freshFor: interval * 2 }
}
