import { Link } from "react-router-dom"
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Boxes,
  ChevronRight,
  GitBranch,
  Radio,
  Route,
  ShieldCheck,
} from "lucide-react"
import { motion } from "framer-motion"
import { Brand, Badge } from "../components/common"
import { Button } from "../components/ui/button"
import { TopologyDiagram } from "../scenes/TopologyDiagram"

export default function Landing() {
  return (
    <div className="landing">
      <header className="public-bar">
        <Brand />
        <nav aria-label="Public navigation">
          <Link to="/infrastructure">Infrastructure</Link>
          <Link to="/requests">Request explorer</Link>
        </nav>
        <Button asChild>
          <Link to="/login">
            Log in <ArrowUpRight size={14} />
          </Link>
        </Button>
      </header>
      <main className="landing-main">
        <section className="hero">
          <motion.div
            className="hero-copy"
            initial={{ opacity: 0.6, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <div className="eyebrow">
              <span className="marker" /> Gateway observability
            </div>
            <h1>
              Your gateway,
              <br />
              <em>in focus.</em>
            </h1>
            <p>
              Trace requests, explore service connections, and inspect the health of your
              distributed API gateway in one workspace.
            </p>
            <div className="actions">
              <Button variant="primary" asChild>
                <Link to="/overview">
                  Open dashboard <ArrowRight size={16} />
                </Link>
              </Button>
              <Button asChild>
                <Link to="/infrastructure">
                  <Box size={16} /> Explore topology
                </Link>
              </Button>
            </div>
          </motion.div>
          <div className="hero-console">
            <div className="console-bar">
              <span>
                <GitBranch size={15} /> Infrastructure topology
              </span>
              <Badge tone="violet">Architecture preview</Badge>
            </div>
            <div className="map-surface">
              <TopologyDiagram />
            </div>
            <div className="console-foot">
              <span>
                <span className="dot cyan" /> Gateway cluster
              </span>
              <span className="mono">ISOMETRIC VIEW</span>
            </div>
          </div>
        </section>
        <section className="landing-tools">
          <div className="eyebrow">
            <span className="marker" /> Workspace
          </div>
          <h2>Explore the gateway</h2>
          <div className="tool-grid">
            {[
              {
                to: "/requests",
                icon: Route,
                color: "cyan",
                title: "Request explorer",
                text: "Follow a request across gateway instances and inspect its status and latency.",
              },
              {
                to: "/microservices",
                icon: Boxes,
                color: "violet",
                title: "Service registry",
                text: "Inspect upstream routes, authentication policies, and deployment details.",
              },
              {
                to: "/rate-limiting",
                icon: ShieldCheck,
                color: "green",
                title: "Traffic controls",
                text: "Compare Redis rate-limit strategies and inspect blocked requests.",
              },
            ].map((t) => (
              <Link key={t.to} to={t.to} className={"tool-card " + t.color}>
                <div className="tool-top">
                  <span className="instrument">
                    <t.icon size={21} />
                  </span>
                  <ArrowUpRight size={17} />
                </div>
                <h3>{t.title}</h3>
                <p>{t.text}</p>
              </Link>
            ))}
          </div>
        </section>
      </main>
      <footer className="public-foot">
        <span>
          <Radio size={14} /> Nexus Observability
        </span>
        <Link to="/register">
          Create a demo profile <ChevronRight size={14} />
        </Link>
      </footer>
    </div>
  )
}
