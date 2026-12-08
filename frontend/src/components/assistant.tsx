import { useEffect, useRef, useState, type FormEvent } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { Crosshair, MessageSquareText, Send, Square, X } from "lucide-react"
import { Button } from "./ui/button"
import { Badge } from "./common"
import { askAssistant, type AnswerPassage, type AssistantEvent, type Evidence, type Section } from "../services/assistant"
import { useMonitoringSession } from "../stores/monitoringSession"
import { useAssistantTopology } from "../stores/assistantTopology"
import { useWorkspace } from "../stores/workspace"
import { byId } from "../scenes/infrastructure/graph"
import { useObservability } from "../hooks/useObservability"
import type { NodeId } from "../types/telemetry"

const questions = [
  "Why has request latency increased?", "Which gateway sees the most traffic?", "Why are requests returning HTTP 429?",
  "Is Redis caching improving performance?", "Which service appears unavailable?", "Compare my last two load tests.",
  "Explain the infrastructure architecture.",
]
const kinds = { observation: "Gateway reading", documentation: "Documentation", log: "Sanitized logs", benchmark: "Benchmark", incident: "Incident report" }
const sourceLinks: Record<string, string> = { "/health": "/microservices", "/topology": "/infrastructure", "/metrics": "/overview", "/instances": "/load-balancing",
  "/rate-limits": "/rate-limiting", "/cache": "/cache", "/timeseries": "/overview", "/traffic": "/requests", "/traffic-lab?view=tests": "/traffic-lab?view=tests" }

type Turn = { id: number; question: string; sections: Section[]; nodes: NodeId[]; summary?: AnswerPassage[]; progress?: string; error?: string }

function EvidenceCard({ evidence }: { evidence: Evidence }) {
  const source = Object.hasOwn(sourceLinks, evidence.source) ? sourceLinks[evidence.source] : null
  return <div className="assistant-evidence">
    <strong>{evidence.heading} <span className="muted">[{evidence.id}]</span></strong>
    <p className={evidence.kind === "documentation" || evidence.kind === "incident" ? "assistant-excerpt" : undefined}>{evidence.text}</p>
    <small>{kinds[evidence.kind]} · {source ? <Link to={source}>{evidence.source}</Link> : <code>{evidence.source}</code>}
      {evidence.lines && ` · lines ${evidence.lines[0]}–${evidence.lines[1]}`}
      {evidence.at && <> · <time dateTime={evidence.at}>{new Date(evidence.at).toLocaleString()}</time></>}</small>
  </div>
}

export default function AssistantPanel({ open, close }: { open: boolean; close: () => void }) {
  const token = useMonitoringSession((state) => state.token)
  const generation = useMonitoringSession((state) => state.generation)
  const range = useWorkspace((state) => state.range)
  const topology = useObservability("topology", open)
  const context = useAssistantTopology((state) => state.context)
  const focus = useAssistantTopology((state) => state.setFocus)
  const location = useLocation()
  const navigate = useNavigate()
  const [nodeOverride, setNodeOverride] = useState<NodeId | "">()
  const [question, setQuestion] = useState("")
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController>(null)
  const turnCounter = useRef(0)
  const feed = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const suggestedNode = location.pathname === "/infrastructure" && context?.generation === generation ? context.node : null
  const contextIds = topology.data?.nodes.map(({ id }) => id).filter((id) => Object.hasOwn(byId, id)) ?? []
  const choice = (nodeOverride ?? suggestedNode) || null
  const node = choice && contextIds.includes(choice) ? choice : null

  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => { if (open) heading.current?.focus() }, [open])
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [turns])

  async function send(event: FormEvent) {
    event.preventDefault()
    const text = question.trim()
    if (!token || !text || active.current) return
    const controller = new AbortController()
    active.current = controller
    const id = ++turnCounter.current
    const previous = turns.slice(-4).map(({ question }) => question)
    setQuestion(""); setBusy(true)
    setTurns((current) => [...current.slice(-11), { id, question: text, sections: [], nodes: [], progress: "Connecting to the gateway" }])
    const update = (change: (turn: Turn) => Turn) => setTurns((current) => current.map((turn) => turn.id === id ? change(turn) : turn))
    function updateFrom(part: AssistantEvent) {
      if (part.type === "section") update((turn) => ({ ...turn, sections: [...turn.sections, part] }))
      if (part.type === "summary") update((turn) => ({ ...turn, summary: part.passages }))
      if (part.type === "status") update((turn) => ({ ...turn, progress: part.text }))
      if (part.type === "error") update((turn) => ({ ...turn, progress: undefined, error: part.text }))
      if (part.type === "done") update((turn) => ({ ...turn, progress: undefined, nodes: part.nodes.filter((id) => Object.hasOwn(byId, id)) }))
    }
    try { await askAssistant({ question: text, history: previous, node, range }, token, controller.signal, updateFrom) }
    catch (error) { update((turn) => ({ ...turn, progress: undefined, error: controller.signal.aborted ? "Response stopped." :
      error instanceof Error ? error.message : "The assistant could not read evidence." })) }
    finally { active.current = null; setBusy(false) }
  }

  if (!open) return null
  return <aside className="assistant-panel" id="nexus-assistant" aria-labelledby="assistant-title" onKeyDown={(event) => { if (event.key === "Escape") close() }}>
    <header className="assistant-header">
      <MessageSquareText size={18} />
      <h2 id="assistant-title" tabIndex={-1} ref={heading}>Observability assistant</h2>
      <Badge tone="cyan">Read-only</Badge>
      <Button type="button" variant="ghost" aria-label="Close assistant" onClick={close}><X size={17} /></Button>
    </header>
    {!token ? <div className="assistant-locked"><p>Connect a monitoring administrator token to ask about the gateway.</p>
      <Button asChild><Link to="/settings" onClick={close}>Open monitoring settings</Link></Button></div> : <>
      <label className="assistant-context">Service context<select value={node || ""} onChange={(event) => setNodeOverride(event.target.value as NodeId | "")}>
        <option value="">Entire gateway</option>{contextIds.map((id) => <option key={id} value={id}>{byId[id].name}</option>)}
      </select></label>
      <div className="assistant-feed" role="log" aria-label="Assistant conversation" aria-live="polite" ref={feed}>
        {!turns.length && <div className="assistant-questions" aria-label="Suggested questions">{questions.map((text) =>
          <button type="button" key={text} onClick={() => setQuestion(text)}>{text}</button>)}</div>}
        {turns.map((turn) => <article key={turn.id} className="assistant-turn">
          <p className="assistant-question">{turn.question}</p>
          {turn.summary && <section className="assistant-section">
            <h3>Answer from the evidence</h3>
            {turn.summary.map((passage) => <p key={passage.id}>
              {passage.kind === "documentation" ? <q>{passage.text}</q> : passage.text}{" "}
              <small className="muted">[{passage.evidence}]{passage.at && <> · <time dateTime={passage.at}>{new Date(passage.at).toLocaleString()}</time></>}</small>
            </p>)}
          </section>}
          {turn.sections.map((section, i) => <section key={i} className="assistant-section">
            <h3>{section.title}</h3>
            {section.evidence?.map((evidence) => <EvidenceCard key={evidence.id} evidence={evidence} />)}
            {section.hypotheses?.map((item) => <p key={item.id}>{item.text} <small className="muted">[{item.evidence.join(", ")}]</small></p>)}
            {section.notes && <ul>{section.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
          </section>)}
          {turn.progress && <p className="muted" role="status">{turn.progress}…</p>}
          {turn.error && <p className="lab-error" role="status">{turn.error}</p>}
          {turn.nodes.length > 0 && <div className="assistant-nodes">{turn.nodes.map((id) => <Button key={id} onClick={() => {
            focus({ node: id, generation }); close(); navigate("/infrastructure")
          }}><Crosshair size={14} />{byId[id].name}</Button>)}</div>}
        </article>)}
      </div>
      <form className="assistant-compose" onSubmit={send}>
        <textarea aria-label="Ask the observability assistant" placeholder="Ask about latency, traffic, or service health" rows={2} maxLength={700}
          value={question} onChange={(event) => setQuestion(event.target.value)} />
        {busy ? <Button type="button" onClick={() => active.current?.abort()}><Square size={15} /> Stop</Button>
          : <Button type="submit" variant="primary" disabled={!question.trim()}><Send size={15} /> Ask</Button>}
        <Button type="button" variant="ghost" disabled={busy || !turns.length} onClick={() => setTurns([])}>Clear history</Button>
      </form>
    </>}
  </aside>
}
