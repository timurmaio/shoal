import type {
  AddTorrentOptions,
  AddTorrentResponse,
  DhtStats,
  JSONLogLine,
  LimitsConfig,
  ListTorrentsResponse,
  PeerStatsSnapshot,
  SessionStats,
  TorrentDetails,
  TorrentStats,
} from "../types/rqbit"
import type { ShoalPersistedState } from "../types/shoal"

export interface RqbitTransportConfig {
  rqbitUrl: string
  useProxy: boolean
  authUsername?: string
  authPassword?: string
}

export interface CompanionHealth {
  ok: boolean
  canMoveFiles: boolean
  defaultRqbitUrl?: string
  defaultDownloadDir?: string
  managedRqbit?: boolean
}

export interface MoveTorrentResult {
  ok: boolean
  movedCount: number
  fromFolder: string
  toFolder: string
  newId: number | null
  preservedMetadata?: boolean
}

export interface DiskUsageInfo {
  ok: boolean
  path: string
  totalBytes: number
  freeBytes: number
  availableBytes: number
  usedPercent: number
  mounted?: boolean
  mountRoot?: string | null
  driveName?: string | null
}

export interface FolderPlace {
  name: string
  path: string
  kind: "drive" | "folder"
}

export interface FolderListResponse {
  ok: boolean
  currentPath: string
  parentPath: string | null
  directories: Array<{ name: string; path: string }>
  places?: FolderPlace[]
  disk: DiskUsageInfo
}

export interface WatchFolderConfig {
  enabled: boolean
  folder: string
  pollSeconds: number
  deleteAfterAdd: boolean
  tagBySubfolder: boolean
  rqbitUrl?: string
  authHeader?: string
}

export interface WatchImportRecord {
  filename: string
  tagName?: string
  addedAt: string
  status: "added" | "error"
  message?: string
}

export interface WatchStatusResponse {
  config: WatchFolderConfig
  recentImports: WatchImportRecord[]
}

export function buildBasicAuthHeader(username?: string, password?: string): string | undefined {
  const user = username?.trim() || ""
  const pass = password || ""
  if (!user && !pass) return undefined
  const bytes = new TextEncoder().encode(`${user}:${pass}`)
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return `Basic ${btoa(binary)}`
}

function buildTarget(config: RqbitTransportConfig, path: string): {
  url: string
  headers: Record<string, string>
} {
  const cleanBase = config.rqbitUrl.trim().replace(/\/+$/, "") || "http://127.0.0.1:3030"
  const headers: Record<string, string> = {}
  const auth = buildBasicAuthHeader(config.authUsername, config.authPassword)
  if (auth) headers.Authorization = auth

  if (config.useProxy) {
    headers["X-Rqbit-Url"] = cleanBase
    return {
      url: `/api/rqbit${path}`,
      headers,
    }
  }
  return {
    url: `${cleanBase}${path}`,
    headers,
  }
}

async function requestJson<T>(
  config: RqbitTransportConfig,
  method: string,
  path: string,
  body?: BodyInit | object,
  isJson = false
): Promise<T> {
  const target = buildTarget(config, path)
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...target.headers,
  }

  let payload: BodyInit | undefined
  if (isJson && body !== undefined) {
    headers["Content-Type"] = "application/json"
    payload = JSON.stringify(body)
  } else if (body !== undefined) {
    payload = body as BodyInit
  }

  const res = await fetch(target.url, {
    method,
    headers,
    body: payload,
  })

  if (!res.ok) {
    const text = await res.text()
    if (res.status === 401) {
      throw new Error("Unauthorized (401) — check HTTP Basic Auth credentials in Settings.")
    }
    try {
      const parsed = JSON.parse(text) as { human_readable?: string; error?: string }
      throw new Error(parsed.human_readable || parsed.error || `HTTP ${res.status}`)
    } catch (err) {
      if (err instanceof Error && err.message && !err.message.includes("JSON")) {
        throw err
      }
      throw new Error(text || `HTTP ${res.status} ${res.statusText}`)
    }
  }

  const text = await res.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

export function createLiveRqbitClient(getConfig: () => RqbitTransportConfig) {
  return {
    async getVersion(): Promise<string> {
      const r = await requestJson<{ version?: string }>(getConfig(), "GET", "/")
      return r?.version || "unknown"
    },

    listTorrents(withStats = true): Promise<ListTorrentsResponse> {
      return requestJson(
        getConfig(),
        "GET",
        withStats ? "/torrents?with_stats=true" : "/torrents"
      )
    },

    getTorrentDetails(id: number): Promise<TorrentDetails> {
      return requestJson(getConfig(), "GET", `/torrents/${id}`)
    },

    getTorrentStats(id: number): Promise<TorrentStats> {
      return requestJson(getConfig(), "GET", `/torrents/${id}/stats/v1`)
    },

    async getTorrentHaves(id: number): Promise<Uint8Array> {
      const target = buildTarget(getConfig(), `/torrents/${id}/haves`)
      const res = await fetch(target.url, {
        method: "GET",
        headers: {
          Accept: "application/octet-stream",
          ...target.headers,
        },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return new Uint8Array(await res.arrayBuffer())
    },

    async getTorrentMetadata(id: number): Promise<{ blob: Blob; filename: string }> {
      const target = buildTarget(getConfig(), `/torrents/${id}/metadata`)
      const res = await fetch(target.url, {
        method: "GET",
        headers: target.headers,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const disp = res.headers.get("content-disposition") || ""
      const match = disp.match(/filename="?([^"]+)"?/i)
      const filename = match?.[1] || `torrent_${id}.torrent`
      return { blob: await res.blob(), filename }
    },

    getPeerStats(id: number): Promise<PeerStatsSnapshot> {
      return requestJson(getConfig(), "GET", `/torrents/${id}/peer_stats?state=live`)
    },

    getSessionStats(): Promise<SessionStats> {
      return requestJson(getConfig(), "GET", "/stats")
    },

    getDhtStats(): Promise<DhtStats> {
      return requestJson(getConfig(), "GET", "/dht/stats")
    },

    getLimits(): Promise<LimitsConfig> {
      return requestJson(getConfig(), "GET", "/torrents/limits")
    },

    setLimits(limits: LimitsConfig): Promise<void> {
      return requestJson(getConfig(), "POST", "/torrents/limits", limits, true)
    },

    uploadTorrent(
      data: string | File,
      opts?: AddTorrentOptions
    ): Promise<AddTorrentResponse> {
      const params = new URLSearchParams()
      params.set("overwrite", String(opts?.overwrite ?? true))
      if (opts?.list_only) params.set("list_only", "true")
      if (opts?.paused) params.set("paused", "true")
      if (opts?.only_files && opts.only_files.length > 0) {
        params.set("only_files", opts.only_files.join(","))
      }
      if (opts?.only_files_regex) {
        params.set("only_files_regex", opts.only_files_regex)
      }
      if (opts?.initial_peers && opts.initial_peers.length > 0) {
        params.set("initial_peers", opts.initial_peers.slice(0, 32).join(","))
      }
      if (opts?.peer_opts?.connect_timeout) {
        params.set("peer_connect_timeout", String(opts.peer_opts.connect_timeout))
      }
      if (opts?.peer_opts?.read_write_timeout) {
        params.set("peer_read_write_timeout", String(opts.peer_opts.read_write_timeout))
      }
      if (opts?.output_folder) {
        params.set("output_folder", opts.output_folder)
      }
      if (opts?.sub_folder) {
        params.set("sub_folder", opts.sub_folder)
      }
      if (typeof data === "string") {
        params.set("is_url", "true")
      }
      return requestJson(getConfig(), "POST", `/torrents?${params.toString()}`, data, false)
    },

    updateOnlyFiles(id: number, files: number[]): Promise<void> {
      return requestJson(
        getConfig(),
        "POST",
        `/torrents/${id}/update_only_files`,
        { only_files: files },
        true
      )
    },

    pause(id: number): Promise<void> {
      return requestJson(getConfig(), "POST", `/torrents/${id}/pause`)
    },

    start(id: number): Promise<void> {
      return requestJson(getConfig(), "POST", `/torrents/${id}/start`)
    },

    forget(id: number): Promise<void> {
      return requestJson(getConfig(), "POST", `/torrents/${id}/forget`)
    },

    delete(id: number): Promise<void> {
      return requestJson(getConfig(), "POST", `/torrents/${id}/delete`)
    },

    streamLogs(
      onLine: (line: JSONLogLine, raw: string) => void,
      onError: (message: string | null) => void
    ): () => void {
      const controller = new AbortController()
      let stopped = false

      const run = async () => {
        const target = buildTarget(getConfig(), "/stream_logs")
        try {
          const res = await fetch(target.url, {
            headers: target.headers,
            signal: controller.signal,
          })
          if (!res.ok) {
            onError(`Log stream error (HTTP ${res.status})`)
            return
          }
          if (!res.body) {
            onError("ReadableStream is not available in this browser.")
            return
          }
          onError(null)
          const reader = res.body.getReader()
          const decoder = new TextDecoder()
          let leftover = ""

          while (!stopped) {
            const { done, value } = await reader.read()
            if (done) break
            leftover += decoder.decode(value, { stream: true })
            let newlineIdx = leftover.indexOf("\n")
            while (newlineIdx !== -1) {
              const raw = leftover.slice(0, newlineIdx).trim()
              leftover = leftover.slice(newlineIdx + 1)
              if (raw) {
                try {
                  onLine(JSON.parse(raw) as JSONLogLine, raw)
                } catch {
                  onLine(
                    {
                      level: "INFO",
                      timestamp: new Date().toISOString(),
                      target: "rqbit",
                      fields: { message: raw },
                    },
                    raw
                  )
                }
              }
              newlineIdx = leftover.indexOf("\n")
            }
          }
        } catch (err) {
          if (!stopped) {
            onError(err instanceof Error ? err.message : String(err))
          }
        }
      }

      void run()
      return () => {
        stopped = true
        controller.abort()
      }
    },

    getStreamUrl(id: number, fileIdx: number, filename?: string): string {
      const cfg = getConfig()
      const cleanBase = cfg.rqbitUrl.trim().replace(/\/+$/, "") || "http://127.0.0.1:3030"
      const encoded = filename ? `/${encodeURIComponent(filename)}` : ""
      return `${cleanBase}/torrents/${id}/stream/${fileIdx}${encoded}`
    },

    getPlaylistUrl(id: number): string {
      const cfg = getConfig()
      const cleanBase = cfg.rqbitUrl.trim().replace(/\/+$/, "") || "http://127.0.0.1:3030"
      return `${cleanBase}/torrents/${id}/playlist`
    },
  }
}

export async function checkCompanionHealth(): Promise<CompanionHealth> {
  try {
    const res = await fetch("/api/shoal/health")
    if (!res.ok) return { ok: false, canMoveFiles: false }
    return (await res.json()) as CompanionHealth
  } catch {
    return { ok: false, canMoveFiles: false }
  }
}

export async function fetchCompanionState(): Promise<ShoalPersistedState | null> {
  try {
    const res = await fetch("/api/shoal/state")
    if (!res.ok) return null
    return (await res.json()) as ShoalPersistedState | null
  } catch {
    return null
  }
}

export async function saveCompanionState(state: ShoalPersistedState): Promise<boolean> {
  try {
    const res = await fetch("/api/shoal/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    })
    return res.ok
  } catch {
    return false
  }
}

export async function moveTorrentViaCompanion(params: {
  rqbitUrl: string
  authHeader?: string
  torrentId: number
  infoHash: string
  targetFolder: string
  resumeAfterMove: boolean
}): Promise<MoveTorrentResult> {
  const res = await fetch("/api/shoal/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  })
  const data = (await res.json()) as MoveTorrentResult & { error?: string }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Move failed (HTTP ${res.status})`)
  }
  return data
}

async function readShoalPayload<T>(res: Response): Promise<T> {
  let data: (T & { ok?: boolean; error?: string }) | null = null
  try {
    data = (await res.json()) as T & { ok?: boolean; error?: string }
  } catch {
    data = null
  }
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `Request failed (HTTP ${res.status})`)
  }
  if (!data) throw new Error(`Empty response (HTTP ${res.status})`)
  return data
}

export async function fetchDiskUsage(dirPath: string): Promise<DiskUsageInfo> {
  const params = new URLSearchParams({ path: dirPath })
  const res = await fetch(`/api/shoal/disk?${params.toString()}`)
  return readShoalPayload<DiskUsageInfo>(res)
}

export async function listServerFolders(dirPath?: string): Promise<FolderListResponse> {
  const params = new URLSearchParams()
  if (dirPath?.trim()) params.set("path", dirPath)
  const query = params.toString()
  const res = await fetch(`/api/shoal/fs/list${query ? `?${query}` : ""}`)
  return readShoalPayload<FolderListResponse>(res)
}

export async function createServerFolder(
  parentPath: string,
  name: string
): Promise<{ ok: boolean; path: string }> {
  const res = await fetch("/api/shoal/fs/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parentPath, name }),
  })
  const data = await readShoalPayload<{ ok: boolean; path: string }>(res)
  if (!data.path) throw new Error("Folder was created without a path")
  return { ok: true, path: data.path }
}

export async function fetchWatchStatus(): Promise<WatchStatusResponse> {
  const res = await fetch("/api/shoal/watch")
  if (!res.ok) {
    let message = `Request failed (HTTP ${res.status})`
    try {
      const data = (await res.json()) as { error?: string }
      if (data.error) message = data.error
    } catch {
      // The status text is enough when the body is not JSON.
    }
    throw new Error(message)
  }
  return (await res.json()) as WatchStatusResponse
}

export async function saveWatchConfig(config: WatchFolderConfig): Promise<WatchStatusResponse> {
  const res = await fetch("/api/shoal/watch", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  })
  const data = await readShoalPayload<WatchStatusResponse & { ok: boolean }>(res)
  return { config: data.config, recentImports: data.recentImports }
}

export async function triggerWatchScan(): Promise<{
  ok: true
  importedCount: number
  recentImports: WatchImportRecord[]
}> {
  const res = await fetch("/api/shoal/watch/scan", { method: "POST" })
  return readShoalPayload(res)
}
