import { useWorkspace } from "../stores/workspace"
import { environments } from "../services/demo"
import { PageHead } from "../components/telemetry"
import { Panel } from "../components/common"
import type { Environment } from "../types/telemetry"

export default function Settings() {
  const state = useWorkspace()
  return (
    <>
      <PageHead
        section="Workspace"
        title="Settings"
        detail="Manage the demo workspace preferences saved in this browser."
      />
      <Panel title="Workspace preferences">
        <div className="settings-row">
          <div>
            <h3>Environment</h3>
            <p>Select the fixture used across monitoring pages.</p>
          </div>
          <select
            aria-label="Preferred environment"
            value={state.environment}
            onChange={(e) => state.setEnvironment(e.target.value as Environment)}
          >
            {environments.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </div>
        <div className="settings-row">
          <div>
            <h3>Reduce motion</h3>
            <p>Minimize transitions and background animation.</p>
          </div>
          <button
            role="switch"
            aria-checked={state.reducedMotion}
            aria-label="Reduce motion"
            className="switch"
            onClick={() => state.setMotion(!state.reducedMotion)}
          >
            <i />
          </button>
        </div>
        <div className="settings-row">
          <div>
            <h3>Compact sidebar</h3>
            <p>Show navigation icons on larger screens.</p>
          </div>
          <button
            role="switch"
            aria-checked={state.collapsed}
            aria-label="Compact sidebar"
            className="switch"
            onClick={state.toggleSidebar}
          >
            <i />
          </button>
        </div>
      </Panel>
    </>
  )
}
