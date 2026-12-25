import { execFile, spawn, type ChildProcess } from "node:child_process"
import { constants as fsConstants } from "node:fs"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { expandHomeDir, rqbitUrlFromConfig, type ShoalServerConfig } from "./config.ts"

const execFileAsync = promisify(execFile)

export type SupervisorState =
  | "stopped"
  | "starting"
  | "running"
  | "error"
  | "external"
  | "missing-binary"

export interface SupervisorStatus {
  state: SupervisorState
  managed: boolean
  pid: number | null
  binaryPath: string | null
  version: string | null
  rqbitUrl: string
  startedAt: string | null
  restartCount: number
  lastError: string | null
  recentLogs: string[]
}

const BACKOFF_DELAYS_MS = [1000, 2000, 5000, 10000]
const STABLE_UPTIME_MS = 30000
const MAX_LOG_LINES = 200
const READY_TIMEOUT_MS = 10000
const READY_POLL_INTERVAL_MS = 200
const STOP_TIMEOUT_MS = 5000

async function isExecutableFile(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath)
    if (!stat.isFile()) return false
    await fs.access(filePath, fsConstants.X_OK)
    return true
  } catch {
    return false
  }
}

export async function discoverRqbitBinary(explicitBin?: string): Promise<string | null> {
  const candidates: string[] = []
  const pathDirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean)

  if (explicitBin && explicitBin.trim().length > 0) {
    const expanded = expandHomeDir(explicitBin.trim())
    candidates.push(expanded)
    if (!expanded.includes(path.sep)) {
      for (const dir of pathDirs) {
        candidates.push(path.join(dir, expanded))
      }
    }
  }

  for (const dir of pathDirs) {
    candidates.push(path.join(dir, "rqbit"))
  }

  const home = os.homedir()
  candidates.push(
    "/opt/homebrew/bin/rqbit",
    "/usr/local/bin/rqbit",
    path.join(home, ".shoal", "bin", "rqbit"),
    path.join(home, ".cargo", "bin", "rqbit"),
  )

  const seen = new Set<string>()
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue
    seen.add(candidate)
    if (await isExecutableFile(candidate)) {
      return candidate
    }
  }

  return null
}

export async function probeRqbitVersion(binaryPath: string): Promise<string | null> {
  try {
    const { stdout, stderr } = await execFileAsync(binaryPath, ["--version"], {
      timeout: 3000,
    })
    const output = (stdout || stderr).trim()
    if (!output) return null
    return output.split(/\r?\n/)[0].trim() || null
  } catch {
    return null
  }
}

export function buildRqbitArgs(config: ShoalServerConfig): string[] {
  const args: string[] = [
    "--http-api-listen-addr",
    config.rqbitListenAddr,
    "--listen-port",
    String(config.rqbitListenPort),
  ]

  const bindDevice = config.bindDevice.trim()
  if (bindDevice) {
    args.push("--bind-device", bindDevice)
  }

  if (config.ipv4Only) {
    args.push("--ipv4-only")
  }

  if (config.disableUpnp) {
    args.push("--disable-upnp-port-forward")
  }

  if (config.peerLimit !== null && config.peerLimit > 0) {
    args.push("--peer-limit", String(config.peerLimit))
  }

  if (config.extraArgs.length > 0) {
    args.push(...config.extraArgs)
  }

  args.push("server", "start")

  if (config.fastresume) {
    args.push("--fastresume")
  }

  args.push(
    "--persistence-location",
    path.join(config.dataDir, "rqbit-session"),
    path.resolve(config.downloadDir),
  )

  return args
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class RqbitSupervisor {
  private config: ShoalServerConfig
  private state: SupervisorState = "stopped"
  private child: ChildProcess | null = null
  private pid: number | null = null
  private binaryPath: string | null = null
  private version: string | null = null
  private startedAt: string | null = null
  private restartCount = 0
  private lastError: string | null = null
  private recentLogs: string[] = []
  private stopping = false
  private backoffIndex = 0
  private backoffTimer: ReturnType<typeof setTimeout> | null = null
  private stableTimer: ReturnType<typeof setTimeout> | null = null
  private generation = 0

  constructor(config: ShoalServerConfig) {
    this.config = {
      ...config,
      extraArgs: [...config.extraArgs],
    }
  }

  getConfig(): ShoalServerConfig {
    return {
      ...this.config,
      extraArgs: [...this.config.extraArgs],
    }
  }

  getStatus(): SupervisorStatus {
    return {
      state: this.state,
      managed: this.config.managedRqbit,
      pid: this.pid,
      binaryPath: this.binaryPath,
      version: this.version,
      rqbitUrl: rqbitUrlFromConfig(this.config),
      startedAt: this.startedAt,
      restartCount: this.restartCount,
      lastError: this.lastError,
      recentLogs: [...this.recentLogs],
    }
  }

  private pushLog(line: string): void {
    const trimmed = line.replace(/\r$/, "")
    if (!trimmed) return
    this.recentLogs.push(trimmed)
    if (this.recentLogs.length > MAX_LOG_LINES) {
      this.recentLogs.splice(0, this.recentLogs.length - MAX_LOG_LINES)
    }
  }

  private attachStreamLogger(stream: NodeJS.ReadableStream | null, prefix: string): void {
    if (!stream) return
    let buffer = ""
    stream.setEncoding("utf8")
    stream.on("data", (chunk: string) => {
      buffer += chunk
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        this.pushLog(prefix ? `[${prefix}] ${line}` : line)
      }
    })
    stream.on("end", () => {
      if (buffer.trim()) {
        this.pushLog(prefix ? `[${prefix}] ${buffer}` : buffer)
      }
      buffer = ""
    })
  }

  private clearTimers(): void {
    if (this.backoffTimer) {
      clearTimeout(this.backoffTimer)
      this.backoffTimer = null
    }
    if (this.stableTimer) {
      clearTimeout(this.stableTimer)
      this.stableTimer = null
    }
  }

  private scheduleRestart(expectedGen: number): void {
    if (this.stopping || this.generation !== expectedGen || !this.config.managedRqbit) return
    const waitMs = BACKOFF_DELAYS_MS[Math.min(this.backoffIndex, BACKOFF_DELAYS_MS.length - 1)]
    this.backoffIndex = Math.min(this.backoffIndex + 1, BACKOFF_DELAYS_MS.length - 1)
    this.pushLog(`[supervisor] Scheduling rqbit restart in ${waitMs}ms (attempt #${this.restartCount}).`)

    this.backoffTimer = setTimeout(() => {
      this.backoffTimer = null
      if (this.stopping || this.generation !== expectedGen) return
      void this.start()
    }, waitMs)
  }

  private async waitForReady(rqbitUrl: string, child: ChildProcess, expectedGen: number): Promise<boolean> {
    const deadline = Date.now() + READY_TIMEOUT_MS
    const probeUrl = `${rqbitUrl}/torrents`

    while (Date.now() < deadline) {
      if (this.stopping || this.generation !== expectedGen || this.child !== child) {
        return false
      }

      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 1500)
        try {
          const response = await fetch(probeUrl, {
            signal: controller.signal,
            headers: { Connection: "close" },
          })
          await response.body?.cancel().catch(() => {})
          if (response.ok) return true
        } finally {
          clearTimeout(timer)
        }
      } catch {
        // Server not ready yet; keep polling until deadline.
      }

      await delay(READY_POLL_INTERVAL_MS)
    }

    return false
  }

  async start(): Promise<SupervisorStatus> {
    this.clearTimers()
    this.stopping = false
    const currentGen = ++this.generation

    if (!this.config.managedRqbit) {
      this.state = "external"
      this.pid = null
      this.startedAt = null
      this.lastError = null
      return this.getStatus()
    }

    const binaryPath = await discoverRqbitBinary(this.config.rqbitBin)
    if (this.stopping || this.generation !== currentGen) return this.getStatus()

    if (!binaryPath) {
      this.state = "missing-binary"
      this.binaryPath = null
      this.version = null
      this.pid = null
      this.startedAt = null
      this.lastError =
        "rqbit binary not found. Install rqbit via `brew install rqbit` or configure rqbitBin / SHOAL_RQBIT_BIN."
      this.pushLog(`[supervisor] ${this.lastError}`)
      return this.getStatus()
    }

    this.binaryPath = binaryPath

    const downloadDir = path.resolve(this.config.downloadDir)
    const sessionDir = path.join(this.config.dataDir, "rqbit-session")
    try {
      await fs.mkdir(downloadDir, { recursive: true })
      await fs.mkdir(sessionDir, { recursive: true })
    } catch (err) {
      this.state = "error"
      this.lastError = `Failed to prepare directories: ${err instanceof Error ? err.message : String(err)}`
      this.pushLog(`[supervisor] ${this.lastError}`)
      return this.getStatus()
    }

    if (this.stopping || this.generation !== currentGen) return this.getStatus()

    this.version = await probeRqbitVersion(binaryPath)
    if (this.stopping || this.generation !== currentGen) return this.getStatus()

    const args = buildRqbitArgs(this.config)
    const rqbitUrl = rqbitUrlFromConfig(this.config)

    this.state = "starting"
    this.lastError = null
    this.pushLog(`[supervisor] Starting rqbit: ${binaryPath} ${args.join(" ")}`)

    let child: ChildProcess
    try {
      const childEnv = { ...process.env }
      // Prevent an inherited shell auth variable from locking out Shoal's local managed rqbit.
      delete childEnv.RQBIT_HTTP_BASIC_AUTH_USERPASS
      child = spawn(binaryPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: childEnv,
      })
    } catch (err) {
      this.state = "error"
      this.lastError = `Failed to spawn rqbit: ${err instanceof Error ? err.message : String(err)}`
      this.pushLog(`[supervisor] ${this.lastError}`)
      return this.getStatus()
    }

    this.child = child
    this.pid = child.pid ?? null
    this.startedAt = new Date().toISOString()

    this.attachStreamLogger(child.stdout, "")
    this.attachStreamLogger(child.stderr, "stderr")

    child.on("error", (err) => {
      if (this.child !== child) return
      this.lastError = `rqbit process error: ${err.message}`
      this.pushLog(`[supervisor] ${this.lastError}`)
    })

    child.on("exit", (code, signal) => {
      if (this.child !== child) return
      this.child = null
      this.pid = null
      if (this.stableTimer) {
        clearTimeout(this.stableTimer)
        this.stableTimer = null
      }

      if (this.stopping || this.generation !== currentGen) {
        this.state = "stopped"
        this.startedAt = null
        return
      }

      const reason = signal ? `signal ${signal}` : `code ${code ?? "unknown"}`
      this.lastError = `rqbit exited unexpectedly with ${reason}.`
      this.state = "error"
      this.restartCount += 1
      this.pushLog(`[supervisor] ${this.lastError}`)
      this.scheduleRestart(currentGen)
    })

    const ready = await this.waitForReady(rqbitUrl, child, currentGen)
    if (this.stopping || this.generation !== currentGen || this.child !== child) {
      return this.getStatus()
    }

    if (ready) {
      this.state = "running"
      this.lastError = null
      this.pushLog(`[supervisor] rqbit is ready at ${rqbitUrl}.`)
      this.stableTimer = setTimeout(() => {
        this.backoffIndex = 0
        this.stableTimer = null
      }, STABLE_UPTIME_MS)
    } else {
      this.state = "error"
      this.lastError = `Timed out waiting for rqbit HTTP API at ${rqbitUrl} after ${READY_TIMEOUT_MS / 1000}s.`
      this.pushLog(`[supervisor] ${this.lastError}`)
    }

    return this.getStatus()
  }

  async stop(): Promise<void> {
    this.stopping = true
    this.generation += 1
    this.clearTimers()

    const child = this.child
    if (!child) {
      if (this.state !== "external" && this.state !== "missing-binary") {
        this.state = "stopped"
      }
      this.pid = null
      this.startedAt = null
      return
    }

    const exited = new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        resolve()
        return
      }
      child.once("exit", () => resolve())
    })

    this.pushLog(`[supervisor] Stopping rqbit (pid ${child.pid ?? "unknown"})...`)
    try {
      child.kill("SIGTERM")
    } catch {
      // Process may already have exited.
    }

    const timeoutToken = Symbol("timeout")
    const result = await Promise.race([
      exited,
      delay(STOP_TIMEOUT_MS).then(() => timeoutToken),
    ])

    if (result === timeoutToken) {
      this.pushLog(`[supervisor] rqbit did not exit within ${STOP_TIMEOUT_MS}ms; sending SIGKILL.`)
      try {
        child.kill("SIGKILL")
      } catch {
        // Ignore if already dead.
      }
      await Promise.race([exited, delay(2000)])
    }

    if (this.child === child) {
      this.child = null
    }
    this.pid = null
    this.startedAt = null
    this.state = "stopped"
  }

  async restart(nextConfig?: ShoalServerConfig): Promise<SupervisorStatus> {
    await this.stop()
    if (nextConfig) {
      this.config = {
        ...nextConfig,
        extraArgs: [...nextConfig.extraArgs],
      }
    }
    this.backoffIndex = 0
    return this.start()
  }
}
