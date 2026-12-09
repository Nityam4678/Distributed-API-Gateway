import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
import {
  Bell,
  Check,
  ChevronRight,
  CircleUserRound,
  Command,
  Home,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
} from "lucide-react"
import { Brand, Dialog, EmptyState, ErrorBoundary, Loading } from "../components/common"
import { destinations, pageUrl, searchEntries, sections } from "../navigation"
import { useWorkspace } from "../stores/workspace"
import { useObservability } from "../hooks/useObservability"
import { DataState, HealthBadge } from "../components/observability"
import { useMonitoringSession } from "../stores/monitoringSession"

const AssistantPanel = lazy(() => import("../components/assistant"))

function Navigation({ close }: { close?: () => void }) {
  return (
    <nav aria-label="Workspace pages">
      {sections.map((group) => (
        <div key={group.label} className="nav-group">
          <div className="nav-group-label">{group.label}</div>
          {group.items.map(({ slug, label, icon: Icon }) => (
            <NavLink
              key={slug}
              to={pageUrl(slug)}
              onClick={close}
              title={label}
              aria-label={label}
              className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}
            >
              <Icon size={17} />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}
export default function WorkspaceLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const state = useWorkspace()
  const queries = useQueryClient()
  const generation = useMonitoringSession((session) => session.generation)
  const [assistant, setAssistant] = useState({ open: false, visited: false })
  const assistantTrigger = useRef<HTMLButtonElement>(null)
  function closeAssistant() {
    setAssistant({ open: false, visited: true })
    assistantTrigger.current?.focus()
  }
  const [popup, setPopup] = useState<"search" | "notifications" | "profile" | "menu" | null>(null)
  const [term, setTerm] = useState("")
  const health = useObservability("health", popup === "notifications")
  const page = destinations.find((d) => pageUrl(d.slug) === pathname)?.label || "Workspace"
  const close = () => setPopup(null)
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setTerm("")
        setPopup((p) => (p === "search" ? null : "search"))
      }
    }
    window.addEventListener("keydown", shortcut)
    return () => window.removeEventListener("keydown", shortcut)
  }, [])
  useEffect(() => {
    document.title = page + " · Nexus"
    window.scrollTo(0, 0)
  }, [page])
  const matches = searchEntries.filter((d) =>
    d.label.toLowerCase().includes(term.trim().toLowerCase()),
  )
  return (
    <div className={"workspace" + (state.collapsed ? " compact" : "")}>
      <a className="skip" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar">
        <div className="brand-row">
          <Brand />
        </div>
        <Navigation />
        <div className="sidebar-foot">
          <button
            onClick={state.toggleSidebar}
            aria-label={state.collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {state.collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            <span>Collapse sidebar</span>
          </button>
        </div>
      </aside>
      <div className="work-body">
        <header className="topbar">
          <button
            className="icon-btn mobile-menu"
            aria-label="Open navigation"
            onClick={() => setPopup("menu")}
          >
            <Menu size={20} />
          </button>
          <div className="crumb">
            <Home size={14} />
            <ChevronRight size={12} />
            <span>{page}</span>
          </div>
          <div className="top-tools">
            <button type="button" className="icon-btn assistant-trigger" ref={assistantTrigger}
              aria-label="Observability assistant" title="Observability assistant" aria-expanded={assistant.open}
              aria-controls={assistant.open ? "nexus-assistant" : undefined} onClick={() => setAssistant({ open: !assistant.open, visited: true })}>
              <MessageSquareText size={18} />
            </button>
            <button
              className="search-btn"
              onClick={() => {
                setTerm("")
                setPopup("search")
              }}
              aria-label="Search workspace"
            >
              <Search size={15} />
              <span>Search workspace</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className="icon-btn notify"
              aria-label="Notifications"
              onClick={() => setPopup("notifications")}
            >
              <Bell size={17} />
              {!state.notificationsRead && <i />}
            </button>
            <button
              className="avatar"
              onClick={() => setPopup("profile")}
              aria-label="User profile"
            >
              {(state.name || "Demo operator")
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0])
                .join("")
                .toUpperCase()}
            </button>
          </div>
        </header>
        <main id="main-content" className="content">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
        <footer className="workspace-footer">
          <span>
            {health.authorized ? "Monitoring session connected" : "Monitoring session disconnected"}
          </span>
          <span>
            Nexus Console
          </span>
        </footer>
      </div>
      {assistant.visited && <Suspense fallback={null}>
        <AssistantPanel key={generation} open={assistant.open} close={closeAssistant} />
      </Suspense>}
      {popup === "menu" && (
        <Dialog title="Navigation" close={close}>
          <Navigation close={close} />
          <Link to="/" onClick={close}>
            Nexus home
          </Link>
        </Dialog>
      )}
      {popup === "search" && (
        <Dialog title="Search workspace" close={close}>
          <label className="input-wrap">
            <Search size={16} />
            <input
              autoFocus
              value={term}
              placeholder="Find a page or service…"
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) {
                  navigate(pageUrl(matches[0].slug))
                  close()
                }
              }}
            />
          </label>
          <div className="search-list">
            {matches.map((d) => (
              <Link to={pageUrl(d.slug)} onClick={close} key={d.slug}>
                <d.icon size={16} />
                {d.label}
                <ChevronRight size={14} />
              </Link>
            ))}
            {!matches.length && (
              <EmptyState title="No results found" detail="Try a service or workspace page name." />
            )}
          </div>
          <small className="muted">
            <Command size={12} /> Enter opens the first result
          </small>
        </Dialog>
      )}
      {popup === "notifications" && (
        <Dialog title="Notification center" close={close}>
          <DataState query={health} />
          {health.data?.nodes.filter(({ status }) => status === "offline" || status === "degraded").map((node) => (
            <div className="event" key={node.id}><b>{node.instance}</b><HealthBadge status={node.status} /></div>
          ))}
          {health.data && !health.data.nodes.some(({ status }) => status === "offline" || status === "degraded") &&
            <p>No offline or degraded components were reported.</p>}
          <button
            className="btn btn-secondary"
            disabled={state.notificationsRead}
            onClick={state.markRead}
          >
            <Check size={15} />
            {state.notificationsRead ? "All marked as read" : "Mark all as read"}
          </button>
        </Dialog>
      )}
      {popup === "profile" && (
        <Dialog title="User profile" close={close}>
          <div className="event">
            <CircleUserRound />
            <div>
              <b>{state.name || "Demo operator"}</b>
              <p>Local demo workspace</p>
            </div>
          </div>
          <div className="actions">
            <Link to="/settings" className="btn btn-secondary" onClick={close}>
              <Settings2 size={15} /> Settings
            </Link>
            {state.name ? (
              <button
                className="btn btn-secondary"
                onClick={() => {
                  useMonitoringSession.getState().end()
                  queries.clear()
                  state.setName("")
                  close()
                  navigate("/")
                }}
              >
                Leave demo profile
              </button>
            ) : (
              <Link className="btn btn-primary" to="/login" onClick={close}>
                Demo login
              </Link>
            )}
          </div>
        </Dialog>
      )}
    </div>
  )
}
