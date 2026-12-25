import fs from "node:fs/promises"
import http from "node:http"
import path from "node:path"
import { ShoalAutomationEngine } from "./automation.ts"
import { loadServerConfig, rqbitUrlFromConfig, type ShoalServerConfig } from "./config.ts"
import {
  abortActiveProxyRequests,
  handleMoveTorrent,
  handleShoalApiRequest,
  initWatchFolder,
  readShoalState,
  setShoalRuntimeContext,
  stopWatchFolder,
  updateShoalState,
  writeShoalState,
} from "./middleware.ts"
import { RqbitSupervisor } from "./supervisor.ts"

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
}

async function resolveDistDir(): Promise<string> {
  const candidates = [
    path.resolve(import.meta.dir, "../../web/dist"),
    path.resolve(process.cwd(), "apps/web/dist"),
    path.resolve(process.cwd(), "dist"),
  ]
  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate)
      if (stat.isDirectory()) return candidate
    } catch {
      // Try next candidate.
    }
  }
  return candidates[0]
}

export async function startShoalServer(overrides?: Partial<ShoalServerConfig>): Promise<http.Server> {
  const effectiveOverrides: Partial<ShoalServerConfig> = { ...overrides }
  if (effectiveOverrides.port === undefined && !process.env.SHOAL_PORT && process.env.PORT) {
    const envPort = Number(process.env.PORT)
    if (Number.isInteger(envPort) && envPort >= 1 && envPort <= 65535) {
      effectiveOverrides.port = envPort
    }
  }

  const config = await loadServerConfig(effectiveOverrides)
  await fs.mkdir(config.dataDir, { recursive: true })

  const supervisor = new RqbitSupervisor(config)
  const automation = new ShoalAutomationEngine({
    getRqbitUrl: () => supervisor.getStatus().rqbitUrl || rqbitUrlFromConfig(supervisor.getConfig()),
    readState: readShoalState,
    writeState: writeShoalState,
    updateState: updateShoalState,
    moveTorrent: handleMoveTorrent,
  })

  setShoalRuntimeContext({
    dataDir: config.dataDir,
    defaultRqbitUrl: rqbitUrlFromConfig(config),
    supervisor,
    automation,
  })

  const supervisorStatus = await supervisor.start()
  automation.start()
  await initWatchFolder()

  const distDir = path.resolve(await resolveDistDir())
  const realDistDir = await fs.realpath(distDir).catch(() => distDir)

  const server = http.createServer(async (req, res) => {
    const handled = await handleShoalApiRequest(req, res)
    if (handled) return

    const method = (req.method || "GET").toUpperCase()
    if (method !== "GET" && method !== "HEAD") {
      res.statusCode = 405
      res.setHeader("Allow", "GET, HEAD")
      res.end("Method Not Allowed")
      return
    }

    const rawPath = (req.url || "/").split("?")[0]
    let decodedPath: string
    try {
      decodedPath = decodeURIComponent(rawPath)
    } catch {
      res.statusCode = 400
      res.end("Bad Request")
      return
    }

    const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "")
    let filePath = path.resolve(distDir, relativePath)
    if (filePath !== distDir && !filePath.startsWith(distDir + path.sep)) {
      res.statusCode = 403
      res.end("Forbidden")
      return
    }

    try {
      let stat = await fs.stat(filePath)
      if (stat.isDirectory()) {
        filePath = path.join(filePath, "index.html")
        stat = await fs.stat(filePath)
      }
      const realFile = await fs.realpath(filePath)
      if (realFile !== realDistDir && !realFile.startsWith(realDistDir + path.sep)) {
        res.statusCode = 403
        res.end("Forbidden")
        return
      }
      const ext = path.extname(filePath)
      res.statusCode = 200
      res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream")
      if (method === "HEAD") {
        res.setHeader("Content-Length", String(stat.size))
        res.end()
        return
      }
      const content = await fs.readFile(filePath)
      res.end(content)
    } catch {
      try {
        const indexPath = path.join(distDir, "index.html")
        const indexHtml = await fs.readFile(indexPath)
        res.statusCode = 200
        res.setHeader("Content-Type", "text/html; charset=utf-8")
        if (method === "HEAD") {
          res.setHeader("Content-Length", String(indexHtml.length))
          res.end()
          return
        }
        res.end(indexHtml)
      } catch {
        res.statusCode = 404
        res.end("Build Shoal first with `bun run build`.")
      }
    }
  })

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject)
      server.listen(config.port, config.host, () => {
        server.off("error", reject)
        resolve()
      })
    })
  } catch (err) {
    stopWatchFolder()
    automation.stop()
    await supervisor.stop().catch(() => {})
    throw err
  }

  const displayHost = config.host === "0.0.0.0" || config.host === "::" ? "localhost" : config.host
  const engineSummary = !config.managedRqbit
    ? `external (${rqbitUrlFromConfig(config)})`
    : supervisorStatus.version
      ? `${supervisorStatus.state} (${supervisorStatus.version})`
      : supervisorStatus.state

  console.log(`Shoal server listening on http://${displayHost}:${config.port} (bound ${config.host}:${config.port})`)
  console.log(`  rqbit engine: ${engineSummary}`)
  console.log(`  download dir: ${config.downloadDir}`)
  if (config.bindDevice) {
    console.log(`  bind device:  ${config.bindDevice}`)
  }
  console.log(`  automation:   active (24/7 auto-move & seed limits)`)

  let shuttingDown = false
  const shutdown = async (signal: NodeJS.Signals) => {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`\nReceived ${signal}, shutting down Shoal...`)
    stopWatchFolder()
    automation.stop()
    abortActiveProxyRequests()
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        server.closeAllConnections?.()
        resolve()
      }, 2000)
      timer.unref?.()
      server.close(() => {
        clearTimeout(timer)
        resolve()
      })
      server.closeIdleConnections?.()
      server.closeAllConnections?.()
    })
    await supervisor.stop()
    process.exit(0)
  }

  process.on("SIGINT", () => {
    void shutdown("SIGINT")
  })
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM")
  })

  return server
}

if (import.meta.main) {
  startShoalServer().catch((err) => {
    console.error(`[shoal] Fatal startup error: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
