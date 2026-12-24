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

export interface AutomationActionRecord {
  id: string
  kind: string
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

async function readErrorMessage(res: Response): Promise<string> {
  const fallback = `Request failed (HTTP ${res.status})`
  try {
    const text = await res.text()
    if (!text) return fallback
    try {
      const data = JSON.parse(text) as { error?: string; message?: string; human_readable?: string }
      return data.error || data.human_readable || data.message || text
    } catch {
      return text
    }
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
  const data = JSON.parse(text) as T & { ok?: boolean; error?: string }
  if (data.ok === false) {
    throw new Error(data.error || `Request failed (HTTP ${res.status})`)
  }
  return data
}

export async function fetchEngineStatus(): Promise<EngineStatusResponse | null> {
  try {
    const res = await fetch("/api/shoal/engine")
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(await readErrorMessage(res))
    }
    const text = await res.text()
    if (!text) return null
    return JSON.parse(text) as EngineStatusResponse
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
  })
  return readJsonPayload<EngineStatusResponse>(res)
}

export async function restartEngine(): Promise<EngineStatusResponse> {
  const res = await fetch("/api/shoal/engine/restart", {
    method: "POST",
  })
  return readJsonPayload<EngineStatusResponse>(res)
}

export async function fetchAutomationStatus(): Promise<AutomationStatusResponse | null> {
  try {
    const res = await fetch("/api/shoal/automation")
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(await readErrorMessage(res))
    }
    const text = await res.text()
    if (!text) return null
    return JSON.parse(text) as AutomationStatusResponse
  } catch (err) {
    if (err instanceof TypeError) return null
    throw err
  }
}
