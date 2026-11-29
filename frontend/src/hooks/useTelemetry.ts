import { useQuery } from "@tanstack/react-query"
import { useWorkspace } from "../stores/workspace"
import { demoSnapshot } from "../services/demo"

export function useTelemetry() {
  const environment = useWorkspace((s) => s.environment)
  const range = useWorkspace((s) => s.range)
  return useQuery({
    queryKey: ["mock-telemetry", environment, range],
    queryFn: () => demoSnapshot(environment, range),
    staleTime: Infinity,
    throwOnError: true,
  })
}
