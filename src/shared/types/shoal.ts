export type SeedLimitAction = "pause" | "forget"

export interface TagDefinition {
  id: string
  name: string
  color: string
  targetFolder: string
  autoMoveOnComplete: boolean
  matchPattern: string
  maxRatio?: number | null
  maxSeedMinutes?: number | null
  seedLimitAction?: SeedLimitAction
}

export interface MoveEvent {
  id: string
  infoHash: string
  torrentName: string
  fromFolder: string
  toFolder: string
  reason: "auto-tag" | "manual"
  tagName?: string
  status: "moved" | "error"
  message?: string
  timestamp: number
}

export type ColorSchemePreference = "system" | "light" | "dark"

export type ViewMode = "cards" | "table"

export type SettingsTab = "downloads" | "engine" | "watch" | "connection" | "diagnostics"

export interface AppSettings {
  rqbitUrl: string
  authUsername: string
  authPassword: string
  useProxy: boolean
  pollIntervalMs: number
  defaultDownloadFolder: string
  colorScheme: ColorSchemePreference
  viewMode: ViewMode
  globalMaxRatio: number | null
  globalMaxSeedMinutes: number | null
  globalSeedLimitAction: SeedLimitAction
}

export type StatusFilter =
  | "all"
  | "downloading"
  | "seeding"
  | "completed"
  | "paused"
  | "error"

export type SortKey =
  | "added"
  | "name"
  | "progress"
  | "downloadSpeed"
  | "uploadSpeed"
  | "size"

export type SortDir = "asc" | "desc"

export interface ShoalPersistedState {
  tags: TagDefinition[]
  torrentTags: Record<string, string[]>
  moveHistory: MoveEvent[]
  movedHashes: Record<string, string>
  /** Timestamp when each infohash was first observed finished. */
  completedAt?: Record<string, number>
  /**
   * Torrents whose seed limit already fired.
   * Stays set after an explicit Start while the limit is still exceeded,
   * so a manual resume is not paused again on the next poll.
   */
  seedLimitEnforced?: Record<string, boolean>
  /** Global seed limit settings mirrored for 24/7 server automation. */
  settings?: {
    globalMaxRatio: number | null
    globalMaxSeedMinutes: number | null
    globalSeedLimitAction: SeedLimitAction
  }
}

export interface SpeedSample {
  downMbps: number
  upMbps: number
}
