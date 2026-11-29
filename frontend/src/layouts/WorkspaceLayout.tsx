import { Suspense, useEffect, useState } from "react"
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
import {
  Activity,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Command,
  FlaskConical,
  Home,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Server,
  Settings2,
} from "lucide-react"
import { Brand, Dialog, EmptyState, ErrorBoundary, Loading } from "../components/common"
import { destinations, pageUrl, searchEntries, sections } from "../navigation"
import { environments } from "../services/demo"
import { useWorkspace } from "../stores/workspace"
import type { Environment } from "../types/telemetry"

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
  const [popup, setPopup] = useState<"search" | "notifications" | "profile" | "menu" | null>(null)
  const [term, setTerm] = useState("")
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
            <label className="env-select">
              <span className="dot green" />
              <select
                aria-label="Demo environment"
                value={state.environment}
                onChange={(e) => state.setEnvironment(e.target.value as Environment)}
              >
                {environments.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <ChevronDown size={13} />
            </label>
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
            <span className="dot green" /> Demo system operational
          </span>
          <span>
            Nexus Console <b>/</b> Phase 01
          </span>
        </footer>
      </div>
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
          <div className="modal-meta">
            <FlaskConical size={15} /> Demo notifications
          </div>
          <div className="event">
            <Activity />
            <div>
              <b>Gateway sample loaded</b>
              <p>The demo traffic window is ready to inspect.</p>
            </div>
          </div>
          <div className="event">
            <Server />
            <div>
              <b>Registry snapshot available</b>
              <p>Five upstream routes are configured.</p>
            </div>
          </div>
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
