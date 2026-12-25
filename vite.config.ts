import tailwindcss from "@tailwindcss/vite"
import solid from "@solidjs/vite-plugin"
import { defineConfig, type Plugin } from "vite"
import { handleShoalApiRequest } from "./server/middleware.ts"

function shoalCompanionPlugin(): Plugin {
  return {
    name: "shoal-companion-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.startsWith("/api/shoal") || req.url?.startsWith("/api/rqbit")) {
          const handled = await handleShoalApiRequest(req, res)
          if (handled) return
        }
        next()
      })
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
