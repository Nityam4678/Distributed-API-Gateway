import { useState } from "react"
import { Button } from "./ui/button"
import { Panel, Badge } from "./common"

export type Algorithm = "fixed-window" | "sliding-window" | "token-bucket"

const lesson = {
  "fixed-window": { name: "Fixed window", detail: "The first request starts a five-second window. All attempts in that window count until it expires." },
  "sliding-window": { name: "Sliding window", detail: "All attempts in the previous five seconds count toward the limit." },
  "token-bucket": { name: "Token bucket", detail: "Admitted requests spend one token. Tokens refill continuously up to capacity." },
} as const

type Attempt = { second: number; allowed: boolean }
export function limiterState(algorithm: Algorithm, now: number, attempts: Attempt[]) {
  const allowed = attempts.filter(({ allowed }) => allowed).map(({ second }) => second)
  if (algorithm === "fixed-window") {
    let start = -Infinity
    let count = 0
    for (const { second } of attempts) {
      if (second >= start + 5) { start = second; count = 0 }
      count++
    }
    return now >= start + 5 ? 3 : Math.max(0, 3 - count)
  }
  if (algorithm === "sliding-window") return Math.max(0, 3 - attempts.filter(({ second }) => now - second < 5).length)
  let tokens = 3
  let previous = 0
  for (const second of allowed) {
    tokens = Math.min(3, tokens + (second - previous) * .6) - 1
    previous = second
  }
  return Math.min(3, tokens + (now - previous) * .6)
}

export function LimiterSimulation() {
  const [algorithm, setAlgorithm] = useState<Algorithm>("fixed-window")
  const [now, setNow] = useState(0)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const available = limiterState(algorithm, now, attempts)
  return (
    <Panel title="Algorithm simulator" subtitle="Example limit of 3 requests per 5 seconds">
      <div className="filters record-filters">
        <label>Algorithm <select value={algorithm} onChange={(event) => {
          setAlgorithm(event.target.value as Algorithm); setNow(0); setAttempts([])
        }}>
          {Object.entries(lesson).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </div>
      <div className="inspector">
        <p>{lesson[algorithm].detail}</p>
        <div className="limiter-meter" role="meter" aria-label="Simulated quota available" aria-valuemin={0} aria-valuemax={3} aria-valuenow={available}>
          {[0, 1, 2].map((index) => <span key={index}><i style={{ width: Math.min(1, Math.max(0, available - index)) * 100 + "%" }} /></span>)}
        </div>
        <p aria-live="polite">Time {now} s · {available.toFixed(1)} {algorithm === "token-bucket" ? "tokens" : "requests"} available</p>
        <div className="trace-actions">
          <Button disabled={attempts.length >= 40} onClick={() => setAttempts([...attempts, { second: now, allowed: available + 1e-9 >= 1 }])}>Send request</Button>
          <Button onClick={() => setNow(now + 1)}>Advance 1 second</Button>
          <Button onClick={() => { setNow(0); setAttempts([]) }}>Reset</Button>
        </div>
        <div className="limiter-history">{attempts.slice(-10).map(({ second, allowed }, index) => (
          <Badge key={index} tone={allowed ? "green" : "amber"}>{second}s · {allowed ? "Allowed" : "Blocked"}</Badge>
        ))}</div>
      </div>
    </Panel>
  )
}
