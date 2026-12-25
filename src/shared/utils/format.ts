import type { TorrentFile, TorrentListItem } from "../types/rqbit"
import type { StatusFilter } from "../types/shoal"

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  let val = bytes / 1024 ** idx
  if (val >= 1023.5 && idx < units.length - 1) {
    idx += 1
    val /= 1024
  }
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`
}

export function formatSpeedMbps(mbps: number | undefined | null): string {
  if (!mbps || mbps <= 0.0005) return "0 B/s"
  const bytesPerSec = mbps * 1024 * 1024
  return `${formatBytes(bytesPerSec)}/s`
}

export function formatSpeedBps(bps: number | undefined | null): string {
  if (!bps || bps <= 0) return "Unlimited"
  return `${formatBytes(bps)}/s`
}

export function formatPeerSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 1) return "—"
  return `${formatBytes(bytesPerSec)}/s`
}

export function formatEta(secs: number | undefined | null): string {
  if (!secs || !Number.isFinite(secs) || secs <= 0) return "—"
  if (secs < 60) return `${Math.ceil(secs)}s`
  const mins = Math.floor(secs / 60)
  const remSecs = Math.floor(secs % 60)
  if (mins < 60) return `${mins}m ${remSecs}s`
  const hrs = Math.floor(mins / 60)
  const remMins = mins % 60
  if (hrs < 24) return `${hrs}h ${remMins}m`
  const days = Math.floor(hrs / 24)
  return `${days}d ${hrs % 24}h`
}

export function formatRatio(uploaded: number, downloaded: number): string {
  if (downloaded <= 0) return "0.00"
  return (uploaded / downloaded).toFixed(2)
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0s"
  const whole = Math.floor(seconds)
  if (whole < 60) return `${whole}s`
  const mins = Math.floor(whole / 60)
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ${mins % 60}m`
  return `${Math.floor(hrs / 24)}d ${hrs % 24}h`
}

export function getProgressPercent(t: TorrentListItem): number {
  const stats = t.stats
  if (!stats) return 0
  if (stats.finished) return 100
  if (!stats.total_bytes || stats.total_bytes <= 0) return 0
  return Math.min(100, Math.max(0, (stats.progress_bytes / stats.total_bytes) * 100))
}

export type DerivedTorrentStatus =
  "downloading" | "seeding" | "completed" | "paused" | "initializing" | "error"

export function getDerivedStatus(t: TorrentListItem): DerivedTorrentStatus {
  const s = t.stats
  if (!s) return "paused"
  if (s.state === "error" || s.error) return "error"
  if (s.state === "initializing") return "initializing"
  if (s.state === "paused") return s.finished ? "completed" : "paused"
  if (s.finished) return "seeding"
  return "downloading"
}

export function matchesStatusFilter(t: TorrentListItem, filter: StatusFilter): boolean {
  if (filter === "all") return true
  const s = getDerivedStatus(t)
  switch (filter) {
    case "downloading":
      return s === "downloading" || s === "initializing"
    case "seeding":
      return s === "seeding"
    case "completed":
      return s === "completed" || s === "seeding"
    case "paused":
      return s === "paused" || s === "completed"
    case "error":
      return s === "error"
    default: {
      const _exhaustive: never = filter
      return _exhaustive
    }
  }
}

export type ProgressTone = "downloading" | "seeding" | "paused" | "error" | "moving"

export function progressTone(status: DerivedTorrentStatus | "moving"): ProgressTone {
  switch (status) {
    case "moving":
    case "error":
    case "paused":
    case "seeding":
    case "downloading":
      return status
    case "completed":
      return "seeding"
    case "initializing":
      return "downloading"
    default: {
      const _exhaustive: never = status
      return _exhaustive
    }
  }
}

export function getStatusLabel(t: TorrentListItem): string {
  const s = t.stats
  if (!s) return "Paused"
  if (s.state === "error" || s.error) return "Error"
  if (s.state === "initializing") {
    return s.initializing_paused ? "Initializing (paused)" : "Initializing"
  }
  if (s.state === "paused") return s.finished ? "Completed" : "Paused"
  if (s.finished) return "Seeding"
  return "Downloading"
}

export function getNonPaddingFileIndices(files: TorrentFile[] | null | undefined): number[] {
  if (!files || files.length === 0) return []
  const indices: number[] = []
  for (let i = 0; i < files.length; i++) {
    if (!files[i].attributes?.padding) indices.push(i)
  }
  return indices
}

// Omit only_files when every non-padding file is selected to avoid 414 URI Too Long on huge torrents.
export function computeOnlyFilesParam(
  files: TorrentFile[],
  selectedIndices: number[]
): number[] | undefined {
  const nonPadding = getNonPaddingFileIndices(files)
  if (nonPadding.length === 0) return undefined
  const selectedSet = new Set(selectedIndices)
  const filtered = nonPadding.filter((idx) => selectedSet.has(idx))
  if (filtered.length === nonPadding.length) return undefined
  return filtered
}

export function shortFolder(folder: string): string {
  if (!folder) return "—"
  const normalized = folder.replace(/\/+$/, "")
  const parts = normalized.split("/").filter(Boolean)
  if (parts.length <= 3) return normalized
  return `…/${parts.slice(-2).join("/")}`
}

export function buildMagnetLink(infoHash: string, name?: string | null): string {
  const dn = name ? `&dn=${encodeURIComponent(name)}` : ""
  return `magnet:?xt=urn:btih:${infoHash}${dn}`
}

export function parseMagnetDisplayName(uri: string): string | null {
  try {
    const qIdx = uri.indexOf("?")
    if (qIdx === -1) return null
    const query = uri.slice(qIdx + 1)
    if (!query) return null
    const params = new URLSearchParams(query)
    return params.get("dn")
  } catch {
    return null
  }
}

export function isMediaFile(filename: string): boolean {
  return /\.(mp4|mkv|webm|mov|avi|m4v|mp3|flac|wav|ogg|m4a|opus)$/i.test(filename)
}

export function normalizeFolderPath(folder: string): string {
  const trimmed = folder.trim()
  if (!trimmed) return ""
  const collapsed = trimmed.replace(/\/+/g, "/").replace(/\/+$/, "")
  return collapsed || "/"
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 10) return "just now"
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return `${Math.floor(diffHr / 24)}d ago`
}
