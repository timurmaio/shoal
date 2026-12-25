export type EngineState =
  | "stopped"
  | "starting"
  | "running"
  | "error"
  | "external"
  | "missing-binary"

export interface NetworkInterfaceInfo {
  name: string
  addresses: string[]
  familySummary: string
}

export interface EngineConfig {
  host: string
  port: number
  dataDir: string
  downloadDir: string
  managedRqbit: boolean
  rqbitBin: string
  rqbitListenAddr: string
  rqbitListenPort: number
  bindDevice: string
  fastresume: boolean
  disableUpnp: boolean
  ipv4Only: boolean
  peerLimit: number | null
  extraArgs?: string[]
}

export interface EngineStatusResponse {
  ok: boolean
  state: EngineState
  managed: boolean
  pid: number | null
  binaryPath: string | null
  version: string | null
  rqbitUrl: string
  startedAt: string | null
  restartCount: number
  lastError: string | null
  recentLogs: string[]
  config: EngineConfig
  interfaces: NetworkInterfaceInfo[]
  launchAgent?: {
    supported: boolean
    installed: boolean
    loaded: boolean
  }
}

export type AutomationActionKind =
  | "tag-match"
  | "auto-move"
  | "seed-limit-pause"
  | "seed-limit-forget"
  | "error"

export interface AutomationActionRecord {
  id: string
  kind: AutomationActionKind
  torrentName: string
  infoHash: string
  detail: string
  timestamp: string
}

export interface AutomationStatusResponse {
  ok: boolean
  running: boolean
  pollIntervalMs: number
  lastTickAt: string | null
  activeMoveHashes: string[]
  recentActions: AutomationActionRecord[]
  lastError: string | null
}

const ENGINE_STATUS_TIMEOUT_MS = 15_000
const ENGINE_MUTATION_TIMEOUT_MS = 30_000

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(ms)
    : undefined
}

function parseJsonObject<T>(text: string): T | null {
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
    return parsed as T
  } catch {
    return null
  }
}

async function readErrorMessage(res: Response): Promise<string> {
  const fallback = `Request failed (HTTP ${res.status})`
  try {
    const text = await res.text()
    if (!text) return fallback
    const data = parseJsonObject<{ error?: string; message?: string; human_readable?: string }>(
      text
    )
    if (data) {
      return data.error || data.human_readable || data.message || text
    }
    return text
  } catch {
    return fallback
  }
}

async function readJsonPayload<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new Error(await readErrorMessage(res))
  }
  const text = await res.text()
  if (!text) {
    throw new Error(`Empty response (HTTP ${res.status})`)
  }
  const data = parseJsonObject<T & { ok?: boolean; error?: string }>(text)
  if (!data) {
    throw new Error(`Unexpected non-JSON response (HTTP ${res.status})`)
  }
  if (data.ok === false) {
    throw new Error(data.error || `Request failed (HTTP ${res.status})`)
  }
  return data
}

export async function fetchEngineStatus(): Promise<EngineStatusResponse | null> {
  try {
    const res = await fetch("/api/shoal/engine", {
      signal: timeoutSignal(ENGINE_STATUS_TIMEOUT_MS),
    })
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(await readErrorMessage(res))
    }
    const text = await res.text()
    if (!text) return null
    return parseJsonObject<EngineStatusResponse>(text)
  } catch (err) {
    if (err instanceof TypeError) return null
    throw err
  }
}

export async function updateEngineConfig(
  patch: Partial<EngineConfig>
): Promise<EngineStatusResponse> {
  const res = await fetch("/api/shoal/engine/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
    signal: timeoutSignal(ENGINE_MUTATION_TIMEOUT_MS),
  })
  return readJsonPayload<EngineStatusResponse>(res)
}

export async function restartEngine(): Promise<EngineStatusResponse> {
  const res = await fetch("/api/shoal/engine/restart", {
    method: "POST",
    signal: timeoutSignal(ENGINE_MUTATION_TIMEOUT_MS),
  })
  return readJsonPayload<EngineStatusResponse>(res)
}

export async function fetchAutomationStatus(): Promise<AutomationStatusResponse | null> {
  try {
    const res = await fetch("/api/shoal/automation", {
      signal: timeoutSignal(ENGINE_STATUS_TIMEOUT_MS),
    })
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(await readErrorMessage(res))
    }
    const text = await res.text()
    if (!text) return null
    return parseJsonObject<AutomationStatusResponse>(text)
  } catch (err) {
    if (err instanceof TypeError) return null
    throw err
  }
}
