import type { ObservabilityEndpoints } from "../types/telemetry"

export class ObservabilityError extends Error {
  constructor(readonly status: number) {
    super(status === 401 ? "The monitoring access token is invalid or expired."
      : status === 403 ? "This account lacks monitoring permission."
      : "The gateway could not return observability data.")
  }
}

export async function readObservability<K extends keyof ObservabilityEndpoints>(
  path: K, token: string, parameters = "", signal?: AbortSignal, id?: string,
): Promise<ObservabilityEndpoints[K]> {
  const prefix = import.meta.env.VITE_GATEWAY_API_PREFIX || "/api/v1"
  const endpoint = path === "requestTrace" ? "requests/" + encodeURIComponent(id ?? "") + "/trace" : path
  const localPath = new URL(prefix + "/observability/" + endpoint + parameters, window.location.origin)
  if (localPath.origin !== window.location.origin) throw new ObservabilityError(0)
  const timeout = AbortSignal.timeout(6500)
  const response = await fetch(localPath, {
    headers: { Accept: "application/json", Authorization: "Bearer " + token },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw new ObservabilityError(response.status)
  const result = await response.json()
  if (!result.success || !result.data) throw new ObservabilityError(0)
  return result.data
}
