import { useEffect, useRef, useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useWorkspace } from "../stores/workspace"
import { useMonitoringSession } from "../stores/monitoringSession"
import { PageHead } from "../components/telemetry"
import { Panel } from "../components/common"
import { readObservability } from "../services/observability"
import { Button } from "../components/ui/button"

export default function Settings() {
  const state = useWorkspace()
  const session = useMonitoringSession()
  const queries = useQueryClient()
  const [input, setInput] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function connect(event: FormEvent) {
    event.preventDefault()
    const token = input.trim()
    if (!token || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setError("")
    setBusy(true)
    try {
      await readObservability("health", token, "", controller.signal)
      if (controller.signal.aborted || session.generation !== useMonitoringSession.getState().generation) return
      session.start(token)
      queries.removeQueries({ queryKey: ["observability", session.generation] })
      setInput("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect to the gateway.")
    } finally {
      pending.current = null
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead section="Workspace" title="Settings" detail="Manage monitoring access and workspace preferences." />
      <Panel title="Monitoring access" subtitle="Access tokens are held in memory for this browser tab.">
        <div className="settings-row">
          <div><h3>Gateway admin access</h3><p>{session.token ? "Connected for this tab" : "Enter a gateway admin access token."}</p></div>
          {session.token ? (
            <Button onClick={() => {
              session.end()
              queries.removeQueries({ queryKey: ["observability"] })
            }}>Disconnect</Button>
          ) : (
            <form className="actions" onSubmit={connect}>
              <label className="input-wrap">
                <input aria-label="Admin access token" type="password" autoComplete="off" maxLength={4096}
                  value={input} onChange={(event) => setInput(event.target.value)} required />
              </label>
              <Button type="submit" disabled={busy}>{busy ? "Connecting…" : "Connect"}</Button>
              {error && <p role="alert">{error}</p>}
            </form>
          )}
        </div>
      </Panel>
      <Panel title="Workspace preferences">
        <div className="settings-row">
          <div><h3>Reduce motion</h3><p>Minimize transitions and background animation.</p></div>
          <button role="switch" aria-checked={state.reducedMotion} aria-label="Reduce motion" className="switch"
            onClick={() => state.setMotion(!state.reducedMotion)}><i /></button>
        </div>
        <div className="settings-row">
          <div><h3>Compact sidebar</h3><p>Show navigation icons on larger screens.</p></div>
          <button role="switch" aria-checked={state.collapsed} aria-label="Compact sidebar" className="switch"
            onClick={() => state.toggleSidebar()}><i /></button>
        </div>
      </Panel>
    </>
  )
}
