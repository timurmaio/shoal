import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import solid from "@solidjs/vite-plugin"
import { defineConfig, type Plugin } from "vite"
import { handleShoalApiRequest, setShoalRuntimeContext } from "@shoal/server/middleware"

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, "../..")

function shoalCompanionPlugin(): Plugin {
  const ensureDataDir = () => {
    setShoalRuntimeContext({
      dataDir: process.env.SHOAL_DATA_DIR || WORKSPACE_ROOT,
    })
  }

  const middleware: Parameters<NonNullable<Plugin["configureServer"]>>[0]["middlewares"]["use"] extends (
    fn: infer F
  ) => unknown
    ? F
    : never = async (req, res, next) => {
    if (req.url?.startsWith("/api/shoal") || req.url?.startsWith("/api/rqbit")) {
      const handled = await handleShoalApiRequest(req, res)
      if (handled) return
    }
    next()
  }

  return {
    name: "shoal-companion-api",
    configureServer(server) {
      ensureDataDir()
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      ensureDataDir()
      server.middlewares.use(middleware)
    },
  }
}

export default defineConfig({
  plugins: [tailwindcss(), solid(), shoalCompanionPlugin()],
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
  },
  server: {
    port: 3031,
  },
})
