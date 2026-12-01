import { Component, useId, useRef, useEffect, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowUpRight, CircleAlert, FlaskConical, Layers3, SearchX, X } from "lucide-react"
import { Skeleton } from "./ui/skeleton"
import { Button } from "./ui/button"
import type { Tone } from "../types/telemetry"

export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="Nexus home">
      <span className="brand-icon">
        <Layers3 size={24} />
      </span>
      <span>
        Nexus<span className="brand-period">.</span>
      </span>
    </Link>
  )
}
export function Badge({ children, tone = "cyan" }: { children: ReactNode; tone?: Tone }) {
  return <span className={"badge " + tone}>{children}</span>
}
export function MockTag() {
  return (
    <Badge tone="violet">
      <FlaskConical size={12} /> Mock data
    </Badge>
  )
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={"panel " + className}>
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}
export function PanelLink({ to, label }: { to: string; label: string }) {
  return (
    <Link className="icon-link" to={to} aria-label={label} title={label}>
      <ArrowUpRight size={17} />
    </Link>
  )
}
export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty">
      <SearchX />
      <h3>{title}</h3>
      <p>{detail}</p>
    </div>
  )
}
export function Loading() {
  return (
    <div className="loading" role="status" aria-label="Loading view">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-40 w-full" />
      <span className="sr-only">Loading view</span>
    </div>
  )
}
export class ErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed)
      return (
        this.props.fallback ?? (
          <div className="empty" role="alert">
            <CircleAlert />
            <h2>Unable to display this view</h2>
            <Button onClick={() => window.location.reload()}>Reload workspace</Button>
          </div>
        )
      )
    return this.props.children
  }
}
export function Dialog({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = ref.current!
    const previous = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [])
  return (
    <dialog
      className={drawer ? "trace-drawer" : undefined}
      aria-labelledby={id}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close dialog">
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Tip({ text, children }: { text: string; children: ReactNode }) {
  const id = useId()
  return (
    <span className="tip" tabIndex={0} aria-describedby={id}>
      {children}
      <span role="tooltip" id={id}>
        {text}
      </span>
    </span>
  )
}
