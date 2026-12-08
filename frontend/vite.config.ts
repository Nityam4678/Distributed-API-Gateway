import { defineConfig, loadEnv } from "vite"
import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  const prefix = env.VITE_GATEWAY_API_PREFIX || "/api/v1"
  return {
    plugins: [react()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { host: "127.0.0.1", strictPort: true, proxy: {
      [prefix + "/observability"]: { target: env.GATEWAY_PROXY_TARGET || "http://127.0.0.1:3000" },
      "/telemetry/socket.io/": { target: env.TELEMETRY_PROXY_TARGET || "http://127.0.0.1:80", ws: true },
    } },
  }
})
