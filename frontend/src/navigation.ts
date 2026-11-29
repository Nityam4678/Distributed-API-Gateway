import {
  Activity,
  Box,
  Boxes,
  Database,
  Gauge,
  Layers3,
  LayoutDashboard,
  ListTree,
  Network,
  ScrollText,
  Settings2,
  ShieldCheck,
} from "lucide-react"
import { services } from "./services/demo"

export const sections = [
  {
    label: "Workspace",
    items: [
      { slug: "overview", label: "Overview", icon: LayoutDashboard },
      { slug: "infrastructure", label: "3D Infrastructure", icon: Box },
      { slug: "requests", label: "Live requests", icon: Activity },
    ],
  },
  {
    label: "Infrastructure",
    items: [
      { slug: "microservices", label: "Microservices", icon: Boxes },
      { slug: "load-balancing", label: "Load balancing", icon: Network },
      { slug: "rate-limiting", label: "Rate limiting", icon: ShieldCheck },
      { slug: "cache", label: "Redis cache", icon: Layers3 },
      { slug: "database", label: "Database", icon: Database },
    ],
  },
  {
    label: "Operations",
    items: [
      { slug: "logs", label: "Logs explorer", icon: ScrollText },
      { slug: "performance", label: "Performance testing", icon: Gauge },
      { slug: "settings", label: "Settings", icon: Settings2 },
    ],
  },
]
export const destinations = sections.flatMap((section) => section.items)
export const searchEntries = [
  ...destinations,
  ...services.map((service) => ({
    slug: "microservices?service=" + service.name.toLowerCase(),
    label: service.name + " service",
    icon: Box,
  })),
  { slug: "welcome", label: "Nexus home", icon: ListTree },
]
export function pageUrl(slug: string) {
  return slug === "welcome" ? "/" : "/" + slug
}
