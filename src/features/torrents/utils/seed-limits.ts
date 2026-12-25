import type { TorrentListItem, TorrentStats } from "../../../shared/types/rqbit"
import type { AppSettings, SeedLimitAction, TagDefinition } from "../../../shared/types/shoal"

export interface EffectiveSeedLimit {
  maxRatio: number | null
  maxSeedMinutes: number | null
  action: SeedLimitAction
  sourceLabel: string
}

export interface SeedLimitVerdict {
  exceeded: boolean
  reason?: "ratio" | "time"
  currentRatio: number
  seededMinutes: number
}

export type SeedLimitSettings = Pick<
  AppSettings,
  "globalMaxRatio" | "globalMaxSeedMinutes" | "globalSeedLimitAction"
>

export function resolveEffectiveSeedLimit(
  tags: readonly TagDefinition[],
  settings: SeedLimitSettings
): EffectiveSeedLimit {
  for (const tag of tags) {
    const maxRatio = activeLimit(tag.maxRatio)
    const maxSeedMinutes = activeLimit(tag.maxSeedMinutes)
    if (maxRatio == null && maxSeedMinutes == null) continue
    return {
      maxRatio,
      maxSeedMinutes,
      action: tag.seedLimitAction ?? settings.globalSeedLimitAction,
      sourceLabel: tag.name.trim() || "Tag",
    }
  }

  return {
    maxRatio: activeLimit(settings.globalMaxRatio),
    maxSeedMinutes: activeLimit(settings.globalMaxSeedMinutes),
    action: settings.globalSeedLimitAction,
    sourceLabel: "Global",
  }
}

export function evaluateSeedLimit(
  torrent: TorrentListItem,
  completedAtMs: number | null | undefined,
  nowMs: number,
  limit: EffectiveSeedLimit
): SeedLimitVerdict {
  const currentRatio = torrentRatio(torrent)
  const seededMinutes = seededMinutesSince(completedAtMs, nowMs)
  if (!torrent.stats?.finished) {
    return { exceeded: false, currentRatio, seededMinutes }
  }

  if (limit.maxRatio != null && limit.maxRatio > 0 && currentRatio >= limit.maxRatio) {
    return { exceeded: true, reason: "ratio", currentRatio, seededMinutes }
  }
  if (
    limit.maxSeedMinutes != null &&
    limit.maxSeedMinutes > 0 &&
    seededMinutes >= limit.maxSeedMinutes
  ) {
    return { exceeded: true, reason: "time", currentRatio, seededMinutes }
  }
  return { exceeded: false, currentRatio, seededMinutes }
}

export function describeSeedLimit(limit: EffectiveSeedLimit): string | null {
  const parts: string[] = []
  if (limit.maxRatio != null && limit.maxRatio > 0) {
    parts.push(`Ratio ${limit.maxRatio.toFixed(2)}`)
  }
  if (limit.maxSeedMinutes != null && limit.maxSeedMinutes > 0) {
    parts.push(formatSeedDuration(limit.maxSeedMinutes))
  }
  if (parts.length === 0) return null
  return `${parts.join(" / ")} (${seedLimitActionLabel(limit.action)}) — from ${limit.sourceLabel}`
}

export function formatSeedDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m"
  const day = 60 * 24
  if (minutes % day === 0) return `${minutes / day}d`
  if (minutes % 60 === 0) return `${minutes / 60}h`
  if (minutes > 60) return `${Number((minutes / 60).toFixed(1))}h`
  return `${Math.round(minutes)}m`
}

export function parseOptionalLimit(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const value = Number(trimmed)
  if (!Number.isFinite(value) || value <= 0) return null
  return value
}

export function hoursInputToMinutes(raw: string): number | null {
  const hours = parseOptionalLimit(raw)
  if (hours == null) return null
  return Math.max(1, Math.round(hours * 60))
}

export function minutesToHoursInput(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return ""
  const hours = minutes / 60
  if (Number.isInteger(hours)) return String(hours)
  return String(Number(hours.toFixed(2)))
}

function activeLimit(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null
  return value
}

function torrentRatio(torrent: TorrentListItem): number {
  const uploaded = torrent.stats?.live?.snapshot.uploaded_bytes ?? 0
  const downloaded = downloadedBytes(torrent.stats)
  if (downloaded <= 0) return 0
  return uploaded / downloaded
}

function downloadedBytes(stats: TorrentStats | undefined): number {
  if (!stats) return 0
  if (stats.progress_bytes > 0) return stats.progress_bytes
  if (stats.total_bytes > 0) return stats.total_bytes
  return stats.live?.snapshot.downloaded_and_checked_bytes ?? 0
}

function seededMinutesSince(
  completedAtMs: number | null | undefined,
  nowMs: number
): number {
  if (completedAtMs == null || !Number.isFinite(completedAtMs) || !Number.isFinite(nowMs)) {
    return 0
  }
  return Math.max(0, (nowMs - completedAtMs) / 60_000)
}

function seedLimitActionLabel(action: SeedLimitAction): string {
  switch (action) {
    case "pause":
      return "Pause"
    case "forget":
      return "Remove"
    default: {
      const _exhaustive: never = action
      return _exhaustive
    }
  }
}
