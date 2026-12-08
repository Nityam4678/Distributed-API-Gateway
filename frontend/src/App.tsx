import { lazy, Suspense, useEffect } from "react"
import { MotionConfig } from "framer-motion"
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom"
import { EmptyState, ErrorBoundary, Loading } from "./components/common"
import { useWorkspace } from "./stores/workspace"
import Landing from "./pages/Landing"
const WorkspaceLayout = lazy(() => import("./layouts/WorkspaceLayout"))
const Auth = lazy(() => import("./pages/Auth"))
const Overview = lazy(() => import("./pages/Overview"))
const Infrastructure = lazy(() => import("./pages/Infrastructure"))
const Explorer = lazy(() => import("./pages/Explorer"))
const Services = lazy(() => import("./pages/Services"))
const Settings = lazy(() => import("./pages/Settings"))
const TrafficLab = lazy(() => import("./pages/TrafficLab"))
const ChaosLab = lazy(() => import("./pages/ChaosLab"))
const operations = () => import("./pages/Operations")
const Balancing = lazy(() => operations().then((m) => ({ default: m.Balancing })))
const Limits = lazy(() => operations().then((m) => ({ default: m.Limits })))
const Cache = lazy(() => operations().then((m) => ({ default: m.Cache })))
const Database = lazy(() => operations().then((m) => ({ default: m.DatabasePage })))
const Performance = lazy(() => operations().then((m) => ({ default: m.Performance })))
function PublicTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "Gateway observability",
      "/login": "Demo login",
      "/register": "Create a demo profile",
    }
    if (titles[pathname]) {
      document.title = titles[pathname] + " · Nexus"
      window.scrollTo(0, 0)
    }
  }, [pathname])
  return null
}
export default function App() {
  const reduced = useWorkspace((s) => s.reducedMotion)
  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduced)
  }, [reduced])
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion={reduced ? "always" : "user"}>
        <BrowserRouter>
          <PublicTitle />
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route index element={<Landing />} />
              <Route path="login" element={<Auth key="login" />} />
              <Route path="register" element={<Auth key="register" register />} />
              <Route element={<WorkspaceLayout />}>
                <Route path="overview" element={<Overview />} />
                <Route path="infrastructure" element={<Infrastructure />} />
                <Route path="requests" element={<Explorer key="requests" />} />
                <Route path="microservices" element={<Services />} />
                <Route path="load-balancing" element={<Balancing />} />
                <Route path="rate-limiting" element={<Limits />} />
                <Route path="cache" element={<Cache />} />
                <Route path="database" element={<Database />} />
                <Route path="logs" element={<Explorer key="logs" logs />} />
                <Route path="performance" element={<Performance />} />
                <Route path="traffic-lab" element={<TrafficLab />} />
                <Route path="chaos-lab" element={<ChaosLab />} />
                <Route path="settings" element={<Settings />} />
                <Route
                  path="*"
                  element={
                    <div className="panel">
                      <EmptyState
                        title="Page not found"
                        detail="This workspace route does not exist."
                      />
                      <Link className="btn btn-secondary" to="/overview">
                        Return to overview
                      </Link>
                    </div>
                  }
                />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  )
}
