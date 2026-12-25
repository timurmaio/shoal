import { createEffect, createMemo, createSignal, flush } from "solid-js"
import { createToaster } from "@ui-sdk/solid/toast"
import { fetchEngineStatus, updateEngineConfig } from "../features/settings/api/engine-client"
import { adoptStarterTags, isAbsoluteFolder, rebaseTags, STARTER_TAGS } from "../features/tags/utils/tag-folders"
import {
  applyTagRestore,
  captureDeletedTag,
  type DeletedTagSnapshot,
} from "../features/tags/utils/tag-undo"
import { evaluateSeedLimit, resolveEffectiveSeedLimit } from "../features/torrents/utils/seed-limits"
import {
  buildBasicAuthHeader,
  checkCompanionHealth,
  createLiveRqbitClient,
  createServerFolder,
  fetchCompanionState,
  fetchDiskUsage,
  fetchWatchStatus,
  listServerFolders,
  moveTorrentViaCompanion,
  saveCompanionState,
  saveWatchConfig,
  triggerWatchScan,
  type DiskUsageInfo,
  type WatchFolderConfig,
  type WatchStatusResponse,
} from "../shared/api/rqbit-client"
import type {
  AddTorrentOptions,
  DhtStats,
  JSONLogLine,
  LimitsConfig,
  PeerStatsSnapshot,
  SessionStats,
  TorrentDetails,
  TorrentListItem,
} from "../shared/types/rqbit"
import type {
  AppSettings,
  ColorSchemePreference,
  MoveEvent,
  SeedLimitAction,
  SettingsTab,
  ShoalPersistedState,
  SortDir,
  SortKey,
  SpeedSample,
  StatusFilter,
  TagDefinition,
  ViewMode,
} from "../shared/types/shoal"
import {
  getProgressPercent,
  matchesStatusFilter,
  normalizeFolderPath,
} from "../shared/utils/format"

const SETTINGS_STORAGE_KEY = "shoal:settings:v1"
const STATE_STORAGE_KEY = "shoal:state:v1"

/** `editingTagId` value that opens the tag dialog on an empty form. */
export const NEW_TAG_ID = "new"

export const TAG_COLOR_SWATCHES = [
  "#0ea5a4",
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#dc2626",
  "#9333ea",
  "#db2777",
  "#475569",
] as const

const DEFAULT_SETTINGS: AppSettings = {
  rqbitUrl: "http://127.0.0.1:3030",
  authUsername: "",
  authPassword: "",
  useProxy: true,
  pollIntervalMs: 1500,
  defaultDownloadFolder: "/downloads/incoming",
  colorScheme: "system",
  viewMode: "cards",
  globalMaxRatio: null,
  globalMaxSeedMinutes: null,
  globalSeedLimitAction: "pause",
}

const MIN_POLL_INTERVAL_MS = 500
const MAX_POLL_INTERVAL_MS = 60_000

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function clampPollInterval(ms: number): number {
  return Math.min(MAX_POLL_INTERVAL_MS, Math.max(MIN_POLL_INTERVAL_MS, Math.round(ms)))
}

function parsePositiveLimit(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null
  return value
}

function parseSeedLimitAction(value: unknown): SeedLimitAction | undefined {
  if (value === "pause" || value === "forget") return value
  return undefined
}

function parseTagDefinitions(raw: unknown): TagDefinition[] {
  if (!Array.isArray(raw)) return []
  const out: TagDefinition[] = []
  const seenIds = new Set<string>()
  for (const item of raw) {
    if (!isPlainObject(item)) continue
    if (typeof item.id !== "string" || !item.id.trim()) continue
    if (seenIds.has(item.id)) continue
    if (typeof item.name !== "string") continue
    seenIds.add(item.id)
    const maxRatio = parsePositiveLimit(item.maxRatio)
    const maxSeedMinutes = parsePositiveLimit(item.maxSeedMinutes)
    const seedLimitAction = parseSeedLimitAction(item.seedLimitAction)
    out.push({
      id: item.id,
      name: item.name,
      color: typeof item.color === "string" && item.color.trim() ? item.color : "#475569",
      targetFolder: typeof item.targetFolder === "string" ? item.targetFolder : "",
      autoMoveOnComplete: item.autoMoveOnComplete === true,
      matchPattern: typeof item.matchPattern === "string" ? item.matchPattern : "",
      ...(maxRatio !== null ? { maxRatio } : item.maxRatio === null ? { maxRatio: null } : {}),
      ...(maxSeedMinutes !== null
        ? { maxSeedMinutes }
        : item.maxSeedMinutes === null
          ? { maxSeedMinutes: null }
          : {}),
      ...(seedLimitAction ? { seedLimitAction } : {}),
    })
  }
  return out
}

function parseMoveHistory(raw: unknown): MoveEvent[] {
  if (!Array.isArray(raw)) return []
  const out: MoveEvent[] = []
  for (const item of raw) {
    if (!isPlainObject(item)) continue
    if (
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.infoHash !== "string" ||
      typeof item.torrentName !== "string" ||
      typeof item.fromFolder !== "string" ||
      typeof item.toFolder !== "string" ||
      (item.reason !== "auto-tag" && item.reason !== "manual") ||
      (item.status !== "moved" && item.status !== "error") ||
      typeof item.timestamp !== "number" ||
      !Number.isFinite(item.timestamp)
    ) {
      continue
    }
    out.push({
      id: item.id,
      infoHash: item.infoHash,
      torrentName: item.torrentName,
      fromFolder: item.fromFolder,
      toFolder: item.toFolder,
      reason: item.reason,
      ...(typeof item.tagName === "string" ? { tagName: item.tagName } : {}),
      status: item.status,
      ...(typeof item.message === "string" ? { message: item.message } : {}),
      timestamp: item.timestamp,
    })
  }
  return out.slice(0, 50)
}

function recordOfStringArrays(value: unknown): Record<string, string[]> {
  if (!isPlainObject(value)) return {}
  const out: Record<string, string[]> = {}
  for (const [key, item] of Object.entries(value)) {
    if (!key || !Array.isArray(item)) continue
    const ids = item.filter((id): id is string => typeof id === "string" && id.length > 0)
    if (ids.length > 0) out[key] = Array.from(new Set(ids))
  }
  return out
}

function recordOfStrings(value: unknown): Record<string, string> {
  if (!isPlainObject(value)) return {}
  const out: Record<string, string> = {}
  for (const [key, item] of Object.entries(value)) {
    if (key && typeof item === "string" && item.length > 0) out[key] = item
  }
  return out
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as unknown
    if (!isPlainObject(parsed)) return { ...DEFAULT_SETTINGS }
    const colorScheme: ColorSchemePreference =
      parsed.colorScheme === "light" ||
      parsed.colorScheme === "dark" ||
      parsed.colorScheme === "system"
        ? parsed.colorScheme
        : DEFAULT_SETTINGS.colorScheme
    const viewMode: ViewMode =
      parsed.viewMode === "cards" || parsed.viewMode === "table"
        ? parsed.viewMode
        : DEFAULT_SETTINGS.viewMode
    const pollIntervalMs =
      typeof parsed.pollIntervalMs === "number" && Number.isFinite(parsed.pollIntervalMs)
        ? clampPollInterval(parsed.pollIntervalMs)
        : DEFAULT_SETTINGS.pollIntervalMs
    return {
      rqbitUrl:
        typeof parsed.rqbitUrl === "string" && parsed.rqbitUrl.trim()
          ? parsed.rqbitUrl.trim()
          : DEFAULT_SETTINGS.rqbitUrl,
      authUsername:
        typeof parsed.authUsername === "string"
          ? parsed.authUsername
          : DEFAULT_SETTINGS.authUsername,
      authPassword:
        typeof parsed.authPassword === "string"
          ? parsed.authPassword
          : DEFAULT_SETTINGS.authPassword,
      useProxy:
        typeof parsed.useProxy === "boolean" ? parsed.useProxy : DEFAULT_SETTINGS.useProxy,
      pollIntervalMs,
      defaultDownloadFolder:
        typeof parsed.defaultDownloadFolder === "string" && parsed.defaultDownloadFolder.trim()
          ? parsed.defaultDownloadFolder
          : DEFAULT_SETTINGS.defaultDownloadFolder,
      colorScheme,
      viewMode,
      globalMaxRatio: parsePositiveLimit(parsed.globalMaxRatio),
      globalMaxSeedMinutes: parsePositiveLimit(parsed.globalMaxSeedMinutes),
      globalSeedLimitAction:
        parseSeedLimitAction(parsed.globalSeedLimitAction) ??
        DEFAULT_SETTINGS.globalSeedLimitAction,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

function emptyPersistedState(): ShoalPersistedState {
  return {
    tags: STARTER_TAGS,
    torrentTags: {},
    moveHistory: [],
    movedHashes: {},
    completedAt: {},
    seedLimitEnforced: {},
  }
}

function loadLocalState(): ShoalPersistedState {
  try {
    const raw = localStorage.getItem(STATE_STORAGE_KEY)
    if (!raw) return emptyPersistedState()
    const parsed = JSON.parse(raw) as unknown
    if (!isPlainObject(parsed)) return emptyPersistedState()
    return {
      // Distinguish intentionally empty [] from uninitialized/missing tags.
      tags: Array.isArray(parsed.tags) ? parseTagDefinitions(parsed.tags) : STARTER_TAGS,
      torrentTags: recordOfStringArrays(parsed.torrentTags),
      moveHistory: parseMoveHistory(parsed.moveHistory),
      movedHashes: recordOfStrings(parsed.movedHashes),
      completedAt: recordOfNumbers(parsed.completedAt),
      seedLimitEnforced: recordOfFlags(parsed.seedLimitEnforced),
    }
  } catch {
    return emptyPersistedState()
  }
}

function recordOfNumbers(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const out: Record<string, number> = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "number" && Number.isFinite(item)) out[key] = item
  }
  return out
}

function recordOfFlags(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const out: Record<string, boolean> = {}
  for (const [key, item] of Object.entries(value)) {
    if (item === true) out[key] = true
  }
  return out
}

export function createShoalStore() {
  const toaster = createToaster()

  const [settings, setSettingsSignal] = createSignal<AppSettings>(loadSettings())
  const initialPersisted = loadLocalState()

  const [tags, setTags] = createSignal<TagDefinition[]>(initialPersisted.tags)
  const [torrentTags, setTorrentTags] = createSignal<Record<string, string[]>>(
    initialPersisted.torrentTags
  )
  const [moveHistory, setMoveHistory] = createSignal<MoveEvent[]>(initialPersisted.moveHistory)
  const [movedHashes, setMovedHashes] = createSignal<Record<string, string>>(
    initialPersisted.movedHashes
  )
  const [completedAt, setCompletedAt] = createSignal<Record<string, number>>(
    initialPersisted.completedAt ?? {}
  )
  const [seedLimitEnforced, setSeedLimitEnforced] = createSignal<Record<string, boolean>>(
    initialPersisted.seedLimitEnforced ?? {}
  )
  const [diskUsage, setDiskUsage] = createSignal<DiskUsageInfo | null>(null)
  const [watchStatus, setWatchStatus] = createSignal<WatchStatusResponse | null>(null)
  const [commandPaletteOpen, setCommandPaletteOpen] = createSignal(false)

  const [torrents, setTorrents] = createSignal<TorrentListItem[]>([])
  const [sessionStats, setSessionStats] = createSignal<SessionStats | null>(null)
  const [dhtStats, setDhtStats] = createSignal<DhtStats | null>(null)
  const [limits, setLimits] = createSignal<LimitsConfig>({
    download_bps: null,
    upload_bps: null,
  })
  const [rqbitVersion, setRqbitVersion] = createSignal<string | null>(null)
  const [companionAvailable, setCompanionAvailable] = createSignal(false)
  const [managedEngine, setManagedEngine] = createSignal(false)
  const [serverAutomationActive, setServerAutomationActive] = createSignal(false)
  const [connectionStatus, setConnectionStatus] = createSignal<
    "connecting" | "connected" | "error"
  >("connecting")
  const [connectionError, setConnectionError] = createSignal<string | null>(null)
  const [speedHistory, setSpeedHistory] = createSignal<SpeedSample[]>(
    Array.from({ length: 32 }, () => ({ downMbps: 0, upMbps: 0 }))
  )

  // UI filtering, sorting, selection & modals
  const [statusFilter, setStatusFilter] = createSignal<StatusFilter>("all")
  const [activeTagId, setActiveTagId] = createSignal<string | null>(null)
  const [searchQuery, setSearchQuery] = createSignal("")
  const [sortKey, setSortKey] = createSignal<SortKey>("added")
  const [sortDir, setSortDir] = createSignal<SortDir>("desc")
  const [selectedIds, setSelectedIds] = createSignal<number[]>([])
  const [movingIds, setMovingIds] = createSignal<number[]>([])

  // Active modals & inspected torrent
  const [inspectedId, setInspectedId] = createSignal<number | null>(null)
  const [inspectedDetails, setInspectedDetails] = createSignal<TorrentDetails | null>(null)
  const [inspectedHaves, setInspectedHaves] = createSignal<Uint8Array | null>(null)
  const [inspectedPeers, setInspectedPeers] = createSignal<PeerStatsSnapshot | null>(null)

  const [addDialogOpen, setAddDialogOpen] = createSignal(false)
  const [pendingDropFiles, setPendingDropFiles] = createSignal<File[]>([])
  const [pendingMagnetText, setPendingMagnetText] = createSignal("")
  const [pendingAddTagId, setPendingAddTagId] = createSignal<string | null>(null)

  const [moveTargetIds, setMoveTargetIds] = createSignal<number[]>([])
  const [deleteTargetIds, setDeleteTargetIds] = createSignal<number[]>([])
  const [tagManagerOpen, setTagManagerOpen] = createSignal(false)
  const [editingTagId, setEditingTagId] = createSignal<string | null>(null)
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [settingsInitialTab, setSettingsInitialTab] = createSignal<SettingsTab | null>(null)

  function openSettings(tab?: SettingsTab) {
    setSettingsInitialTab(tab ?? null)
    setSettingsOpen(true)
  }

  const inFlightAutoMoves = new Set<string>()
  const inFlightSeedLimits = new Set<string>()
  // Automatic actions run on every poll. One that failed is not repeated until its
  // target changes or the page reloads, so it can't fill the screen with toasts.
  const failedAutoMoves = new Set<string>()
  const failedSeedLimits = new Set<string>()
  let serverSynced = false
  let localStateMutationGen = 0
  let persistQueued = false
  let persistInFlight = false
  let persistDirty = false
  let lastPersistFailed = false
  let refreshGen = 0
  let activeRefresh: Promise<void> | null = null
  let pendingForcedRefresh = false
  let inspectorGen = 0
  let lastPolledUrl: string | null = null
  let initialSyncPromise: Promise<void> | null = null

  const liveClient = createLiveRqbitClient(() => ({
    rqbitUrl: settings().rqbitUrl,
    useProxy: settings().useProxy && companionAvailable(),
    authUsername: settings().authUsername,
    authPassword: settings().authPassword,
  }))

  createEffect(
    () => settings().colorScheme,
    (pref) => {
      const root = document.documentElement
      if (pref === "system") {
        root.removeAttribute("data-color-scheme")
      } else {
        root.setAttribute("data-color-scheme", pref)
      }
    }
  )

  function persistSettings(next: AppSettings) {
    setSettingsSignal(next)
    // Solid batches writes, so callers that read settings() right after need this.
    flush()
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors
    }
  }

  function updateSettings(patch: Partial<AppSettings>) {
    const normalizedPatch: Partial<AppSettings> = { ...patch }
    if (typeof normalizedPatch.pollIntervalMs === "number") {
      normalizedPatch.pollIntervalMs = Number.isFinite(normalizedPatch.pollIntervalMs)
        ? clampPollInterval(normalizedPatch.pollIntervalMs)
        : DEFAULT_SETTINGS.pollIntervalMs
    }
    persistSettings({ ...settings(), ...normalizedPatch })
    if (
      "globalMaxRatio" in patch ||
      "globalMaxSeedMinutes" in patch ||
      "globalSeedLimitAction" in patch
    ) {
      persistShoalState()
    }
  }

  /**
   * Changes where new torrents download. With the built-in engine this also
   * updates rqbit itself, which restarts to apply it.
   */
  async function saveDownloadFolder(
    folder: string,
    opts: { moveTags: boolean }
  ): Promise<{ restarted: boolean }> {
    if (!isAbsoluteFolder(folder)) {
      throw new Error("Enter a full path that starts with /, or use Browse.")
    }
    const next = normalizeFolderPath(folder)
    const previous = settings().defaultDownloadFolder
    let restarted = false

    if (managedEngine()) {
      const engine = await fetchEngineStatus()
      if (!engine) {
        throw new Error("Could not reach the Shoal engine to update the download folder.")
      }
      const engineFolder = engine.config.downloadDir
      if (normalizeFolderPath(engineFolder) !== next) {
        const result = await updateEngineConfig({ downloadDir: next })
        if (result.state !== "running") {
          try {
            await updateEngineConfig({ downloadDir: engineFolder })
          } catch {
            // Best-effort rollback; surface the primary failure below.
          }
          throw new Error(
            result.lastError || `rqbit could not start with ${next} (state: ${result.state})`
          )
        }
        restarted = true
      }
    }

    if (opts.moveTags) setTags((current) => rebaseTags(current, previous, next))
    updateSettings({ defaultDownloadFolder: next })
    persistShoalState()
    return { restarted }
  }

  function setColorScheme(scheme: ColorSchemePreference) {
    updateSettings({ colorScheme: scheme })
  }

  function setViewMode(viewMode: ViewMode) {
    updateSettings({ viewMode })
  }

  /**
   * Saves on the next microtask. Solid batches signal writes, so reading them in
   * the same tick as the change would save the previous state.
   */
  function persistShoalState() {
    localStateMutationGen++
    if (persistQueued) return
    persistQueued = true
    queueMicrotask(() => {
      persistQueued = false
      flush()
      writeShoalState()
    })
  }

  function buildPersistedStatePayload(): ShoalPersistedState {
    const s = settings()
    return {
      tags: tags(),
      torrentTags: torrentTags(),
      moveHistory: moveHistory().slice(0, 50),
      movedHashes: movedHashes(),
      completedAt: completedAt(),
      seedLimitEnforced: seedLimitEnforced(),
      settings: {
        globalMaxRatio: s.globalMaxRatio,
        globalMaxSeedMinutes: s.globalMaxSeedMinutes,
        globalSeedLimitAction: s.globalSeedLimitAction,
      },
    }
  }

  function writeLocalStateSnapshot(payload: ShoalPersistedState) {
    try {
      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Ignore storage quota errors
    }
  }

  function writeShoalState() {
    const payload = buildPersistedStatePayload()
    writeLocalStateSnapshot(payload)
    if (!companionAvailable() || !serverSynced) return

    if (persistInFlight) {
      persistDirty = true
      return
    }
    persistInFlight = true
    void saveCompanionState(payload)
      .then((ok) => {
        if (ok) {
          lastPersistFailed = false
        } else {
          lastPersistFailed = true
          toaster("Could not save changes to server", {
            type: "error",
            description: "Changes are saved locally, but failed to sync to the Shoal server.",
          })
        }
      })
      .finally(() => {
        persistInFlight = false
        if (persistDirty) {
          persistDirty = false
          writeShoalState()
        }
      })
  }

  function applyRemoteSeedSettings(remoteSettings: ShoalPersistedState["settings"]) {
    if (!isPlainObject(remoteSettings)) return
    const current = settings()
    const patch: Partial<AppSettings> = {}
    if ("globalMaxRatio" in remoteSettings) {
      const nextRatio = parsePositiveLimit(remoteSettings.globalMaxRatio)
      if (nextRatio !== current.globalMaxRatio) patch.globalMaxRatio = nextRatio
    }
    if ("globalMaxSeedMinutes" in remoteSettings) {
      const nextMins = parsePositiveLimit(remoteSettings.globalMaxSeedMinutes)
      if (nextMins !== current.globalMaxSeedMinutes) patch.globalMaxSeedMinutes = nextMins
    }
    const nextAction = parseSeedLimitAction(remoteSettings.globalSeedLimitAction)
    if (nextAction && nextAction !== current.globalSeedLimitAction) {
      patch.globalSeedLimitAction = nextAction
    }
    if (Object.keys(patch).length > 0) {
      persistSettings({ ...current, ...patch })
    }
  }

  function mergeRemoteState(remote: ShoalPersistedState, initial: boolean) {
    if (initial) {
      if (Array.isArray(remote.tags)) setTags(parseTagDefinitions(remote.tags))
      if (isPlainObject(remote.torrentTags)) {
        setTorrentTags(recordOfStringArrays(remote.torrentTags))
      }
      if (Array.isArray(remote.moveHistory)) setMoveHistory(parseMoveHistory(remote.moveHistory))
      if (isPlainObject(remote.movedHashes)) setMovedHashes(recordOfStrings(remote.movedHashes))
      if (remote.completedAt) setCompletedAt(recordOfNumbers(remote.completedAt))
      if (remote.seedLimitEnforced) {
        setSeedLimitEnforced(recordOfFlags(remote.seedLimitEnforced))
      }
      applyRemoteSeedSettings(remote.settings)
      flush()
      writeLocalStateSnapshot(buildPersistedStatePayload())
      return
    }

    // Periodic refresh runs only when no local edit is queued/in-flight and the last
    // persist succeeded, so remote reflects the authoritative server state without
    // resurrecting locally deleted tags or assignments.
    if (Array.isArray(remote.tags)) {
      setTags(parseTagDefinitions(remote.tags))
    }

    if (isPlainObject(remote.torrentTags)) {
      setTorrentTags(recordOfStringArrays(remote.torrentTags))
    }

    if (isPlainObject(remote.movedHashes)) {
      setMovedHashes(recordOfStrings(remote.movedHashes))
    }

    if (Array.isArray(remote.moveHistory)) {
      const parsedRemote = parseMoveHistory(remote.moveHistory)
      const localHistory = moveHistory()
      const seen = new Set(localHistory.map((item) => item.id))
      const incoming = parsedRemote.filter((item) => !seen.has(item.id))
      if (incoming.length > 0) {
        const merged = [...incoming, ...localHistory]
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 50)
        setMoveHistory(merged)
      }
    }

    if (remote.completedAt) {
      setCompletedAt(recordOfNumbers(remote.completedAt))
    }

    if (remote.seedLimitEnforced) {
      setSeedLimitEnforced(recordOfFlags(remote.seedLimitEnforced))
    }

    applyRemoteSeedSettings(remote.settings)
    flush()
    writeLocalStateSnapshot(buildPersistedStatePayload())
  }

  function getTagsForTorrent(infoHash: string): TagDefinition[] {
    const ids = torrentTags()[infoHash] || []
    if (ids.length === 0) return []
    const tagMap = new Map(tags().map((t) => [t.id, t]))
    return ids.map((id) => tagMap.get(id)).filter((t): t is TagDefinition => Boolean(t))
  }

  function getAutoMoveTag(t: TorrentListItem): TagDefinition | null {
    const assigned = getTagsForTorrent(t.info_hash)
    for (const tag of assigned) {
      if (tag.autoMoveOnComplete && tag.targetFolder.trim()) {
        return tag
      }
    }
    return null
  }

  function matchTagsByName(name: string): string[] {
    const matched: string[] = []
    for (const tag of tags()) {
      if (!tag.matchPattern.trim()) continue
      try {
        const re = new RegExp(tag.matchPattern, "i")
        if (re.test(name)) matched.push(tag.id)
      } catch {
        // Ignore invalid user regex
      }
    }
    return matched
  }

  function assignTagToTorrent(infoHash: string, tagId: string, shouldAutoMoveIfDone = true) {
    const current = torrentTags()[infoHash] || []
    if (!current.includes(tagId)) {
      setTorrentTags({ ...torrentTags(), [infoHash]: [...current, tagId] })
      persistShoalState()
    }
    if (shouldAutoMoveIfDone) {
      const target = torrents().find((t) => t.info_hash === infoHash)
      if (target && target.stats?.finished) {
        void evaluateAutoMoveForTorrent(target)
      }
    }
  }

  function toggleTagForTorrent(infoHash: string, tagId: string) {
    const current = torrentTags()[infoHash] || []
    const adding = !current.includes(tagId)
    const next = adding ? [...current, tagId] : current.filter((id) => id !== tagId)
    const updatedMap = { ...torrentTags() }
    if (next.length > 0) {
      updatedMap[infoHash] = next
    } else {
      delete updatedMap[infoHash]
    }
    setTorrentTags(updatedMap)
    persistShoalState()
    if (adding) {
      const target = torrents().find((t) => t.info_hash === infoHash)
      if (target && target.stats?.finished) {
        void evaluateAutoMoveForTorrent(target)
      }
    }
  }

  function saveTag(tag: Omit<TagDefinition, "id"> & { id?: string }) {
    if (tag.id) {
      setTags(tags().map((t) => (t.id === tag.id ? { ...t, ...tag, id: t.id } : t)))
      toaster("Tag updated", { description: `${tag.name} → ${tag.targetFolder}` })
    } else {
      const created: TagDefinition = {
        ...tag,
        id: `tag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      }
      setTags([...tags(), created])
      toaster("Tag created", { description: `${created.name} → ${created.targetFolder}` })
    }
    persistShoalState()
  }

  function restoreDeletedTag(snapshot: DeletedTagSnapshot) {
    if (tags().some((t) => t.id === snapshot.tag.id)) return
    const liveHashes =
      connectionStatus() === "connected" ? new Set(torrents().map((t) => t.info_hash)) : null
    const filteredHashes = snapshot.assignedHashes.filter(
      (hash) => Boolean(hash) && (!liveHashes || liveHashes.has(hash))
    )
    const restored = applyTagRestore(tags(), torrentTags(), {
      ...snapshot,
      assignedHashes: filteredHashes,
    })
    setTags(restored.tags)
    setTorrentTags(restored.torrentTags)
    if (snapshot.wasActiveFilter && activeTagId() === null) {
      setActiveTagId(snapshot.tag.id)
    }
    persistShoalState()
    toaster("Tag restored", {
      description: `Restored "${snapshot.tag.name}"`,
    })
  }

  function deleteTag(tagId: string) {
    const snapshot = captureDeletedTag(tags(), torrentTags(), activeTagId(), tagId)
    if (!snapshot) return
    setTags(tags().filter((t) => t.id !== tagId))
    const nextMap: Record<string, string[]> = {}
    for (const [hash, list] of Object.entries(torrentTags())) {
      const filtered = list.filter((id) => id !== tagId)
      if (filtered.length > 0) nextMap[hash] = filtered
    }
    setTorrentTags(nextMap)
    if (activeTagId() === tagId) setActiveTagId(null)
    if (editingTagId() === tagId) setEditingTagId(null)
    persistShoalState()

    const liveHashes =
      connectionStatus() === "connected" ? new Set(torrents().map((t) => t.info_hash)) : null
    const cleanAssigned = snapshot.assignedHashes.filter(
      (hash) => Boolean(hash) && (!liveHashes || liveHashes.has(hash))
    )
    const count = cleanAssigned.length
    const description =
      count > 0
        ? `Removed "${snapshot.tag.name}" from ${count} ${count === 1 ? "torrent" : "torrents"}`
        : `Removed "${snapshot.tag.name}"`
    toaster("Tag deleted", {
      description,
      duration: 8000,
      action: {
        label: "Undo",
        onAction: () => restoreDeletedTag({ ...snapshot, assignedHashes: cleanAssigned }),
      },
    })
  }

  function recordMoveEvent(event: Omit<MoveEvent, "id" | "timestamp">) {
    const entry: MoveEvent = {
      ...event,
      id: `mv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    }
    setMoveHistory([entry, ...moveHistory()].slice(0, 50))
    persistShoalState()
  }

  async function moveTorrent(
    torrent: TorrentListItem,
    targetFolder: string,
    opts?: { reason?: "auto-tag" | "manual"; tagName?: string; resumeAfterMove?: boolean }
  ): Promise<boolean> {
    const cleanTarget = normalizeFolderPath(targetFolder)
    const cleanSource = normalizeFolderPath(torrent.output_folder)
    if (!cleanTarget || cleanTarget === cleanSource) return true

    const reason = opts?.reason ?? "manual"
    const resumeAfterMove = opts?.resumeAfterMove ?? true

    setMovingIds((prev) => (prev.includes(torrent.id) ? prev : [...prev, torrent.id]))
    try {
      if (!companionAvailable()) {
        throw new Error("Moving files needs the Shoal server. Start it with: bun run server")
      }

      const result = await moveTorrentViaCompanion({
        rqbitUrl: settings().rqbitUrl,
        authHeader: buildBasicAuthHeader(settings().authUsername, settings().authPassword),
        torrentId: torrent.id,
        infoHash: torrent.info_hash,
        targetFolder: cleanTarget,
        resumeAfterMove,
      })

      setMovedHashes({ ...movedHashes(), [torrent.info_hash]: cleanTarget })
      recordMoveEvent({
        infoHash: torrent.info_hash,
        torrentName: torrent.name || torrent.info_hash.slice(0, 12),
        fromFolder: result.fromFolder,
        toFolder: result.toFolder,
        reason,
        tagName: opts?.tagName,
        status: "moved",
      })
      toaster(reason === "auto-tag" ? `Auto-moved (${opts?.tagName})` : "Torrent moved", {
        description: `${torrent.name || "Torrent"} → ${cleanTarget}`,
      })
      await refreshNow()
      if (inspectedId() === torrent.id && result.newId != null) {
        setInspectedId(result.newId)
      }
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      recordMoveEvent({
        infoHash: torrent.info_hash,
        torrentName: torrent.name || torrent.info_hash.slice(0, 12),
        fromFolder: cleanSource,
        toFolder: cleanTarget,
        reason,
        tagName: opts?.tagName,
        status: "error",
        message,
      })
      toaster("Move failed", {
        type: "error",
        description: message,
      })
      return false
    } finally {
      setMovingIds((prev) => prev.filter((id) => id !== torrent.id))
    }
  }

  async function evaluateAutoMoveForTorrent(t: TorrentListItem) {
    if (serverAutomationActive() || !t.stats?.finished || !serverSynced) return
    const autoTag = getAutoMoveTag(t)
    if (!autoTag) return
    const targetFolder = normalizeFolderPath(autoTag.targetFolder)
    const currentFolder = normalizeFolderPath(t.output_folder)
    if (!targetFolder || targetFolder === currentFolder) return
    const key = `${t.info_hash}:${targetFolder}`
    if (movedHashes()[t.info_hash] === targetFolder || inFlightAutoMoves.has(key)) return
    if (failedAutoMoves.has(key)) return

    if (!companionAvailable()) return

    inFlightAutoMoves.add(key)
    try {
      const moved = await moveTorrent(t, targetFolder, {
        reason: "auto-tag",
        tagName: autoTag.name,
        resumeAfterMove: true,
      })
      if (!moved) failedAutoMoves.add(key)
    } finally {
      inFlightAutoMoves.delete(key)
    }
  }

  async function refreshInspector(id: number) {
    const gen = ++inspectorGen
    try {
      const [details, haves, peers] = await Promise.all([
        liveClient.getTorrentDetails(id),
        liveClient.getTorrentHaves(id).catch(() => null),
        liveClient.getPeerStats(id).catch(() => null),
      ])
      if (gen !== inspectorGen || inspectedId() !== id) return
      setInspectedDetails(details)
      setInspectedHaves(haves)
      setInspectedPeers(peers)
    } catch {
      // Torrent may have been removed or moved
    }
  }

  async function runRefreshPass() {
    const gen = refreshGen
    try {
      const [list, stats] = await Promise.all([
        liveClient.listTorrents(true),
        liveClient.getSessionStats().catch(() => null),
      ])
      if (gen !== refreshGen) return

      setTorrents(list.torrents)
      if (stats) {
        setSessionStats(stats)
        setSpeedHistory((prev) => [
          ...prev.slice(-31),
          {
            downMbps: stats.download_speed.mbps,
            upMbps: stats.upload_speed.mbps,
          },
        ])
      }
      const wasConnected = connectionStatus() === "connected"
      setConnectionStatus("connected")
      setConnectionError(null)

      if (!rqbitVersion()) {
        void liveClient
          .getVersion()
          .then((ver) => {
            if (gen === refreshGen) setRqbitVersion(ver)
          })
          .catch(() => {})
      }
      if (!wasConnected || !rqbitVersion()) {
        void liveClient
          .getLimits()
          .then((nextLimits) => {
            if (gen === refreshGen) setLimits(nextLimits)
          })
          .catch(() => {})
      }

      const currentInspected = inspectedId()
      if (currentInspected !== null) {
        void refreshInspector(currentInspected)
      }

      if (!serverAutomationActive()) {
        for (const t of list.torrents) {
          if (t.stats?.finished) {
            void evaluateAutoMoveForTorrent(t)
          }
        }
        observeSeedLimits(list.torrents)
      }
    } catch (err) {
      if (gen !== refreshGen) return
      const msg = err instanceof Error ? err.message : String(err)
      setConnectionStatus("error")
      setConnectionError(msg || `rqbit unreachable at ${settings().rqbitUrl}`)
    }
  }

  async function refreshNow(opts?: { background?: boolean }) {
    if (activeRefresh) {
      if (opts?.background) return
      pendingForcedRefresh = true
      await activeRefresh
      if (pendingForcedRefresh) {
        pendingForcedRefresh = false
        return refreshNow()
      }
      return
    }
    const p = runRefreshPass().finally(() => {
      activeRefresh = null
    })
    activeRefresh = p
    await p
    if (pendingForcedRefresh) {
      pendingForcedRefresh = false
      await refreshNow()
    }
  }

  async function syncWithServer(isDisposed: () => boolean) {
    const health = await checkCompanionHealth()
    if (isDisposed()) return
    setCompanionAvailable(health.ok && health.canMoveFiles)
    setManagedEngine(Boolean(health.ok && health.managedRqbit))
    setServerAutomationActive(Boolean(health.ok && health.automationActive))
    if (!health.ok) return

    if (health.managedRqbit && health.defaultRqbitUrl) {
      const current = settings()
      const isDefaultLocal =
        !current.rqbitUrl ||
        current.rqbitUrl === "http://127.0.0.1:3030" ||
        current.rqbitUrl === "http://localhost:3030"
      const patch: Partial<AppSettings> = {}
      if (isDefaultLocal && current.rqbitUrl !== health.defaultRqbitUrl) {
        patch.rqbitUrl = health.defaultRqbitUrl
      }
      // The engine owns the download folder, so a change made on one
      // device reaches every other browser.
      if (
        health.defaultDownloadDir &&
        current.defaultDownloadFolder !== health.defaultDownloadDir
      ) {
        patch.defaultDownloadFolder = health.defaultDownloadDir
      }
      if (!current.useProxy) patch.useProxy = true
      if (Object.keys(patch).length > 0) {
        updateSettings(patch)
      }
    }

    const stateRes = await fetchCompanionState()
    if (isDisposed() || !stateRes.ok) {
      // Never set serverSynced=true after a failed GET /api/shoal/state so we
      // cannot overwrite .shoal-state.json on the server with stale local state.
      return
    }

    if (stateRes.state) {
      mergeRemoteState(stateRes.state, true)
    }
    serverSynced = true

    if (health.managedRqbit && health.defaultDownloadDir && !isDisposed()) {
      flush()
      const adopted = adoptStarterTags(tags(), health.defaultDownloadDir)
      if (adopted !== tags()) {
        setTags(adopted)
        persistShoalState()
      }
    }
  }

  // One-time companion boot sync, decoupled from rqbitUrl/pollIntervalMs changes
  // so applying server-provided rqbitUrl never cancels syncWithServer mid-flight.
  createEffect(
    () => true,
    () => {
      let disposed = false
      initialSyncPromise = syncWithServer(() => disposed)
      return () => {
        disposed = true
      }
    }
  )

  createEffect(
    () => ({
      intervalMs: settings().pollIntervalMs,
      url: settings().rqbitUrl,
    }),
    ({ intervalMs, url }) => {
      let cancelled = false
      if (lastPolledUrl !== null && lastPolledUrl !== url) {
        refreshGen++
        setRqbitVersion(null)
      }
      lastPolledUrl = url

      const init = async () => {
        if (initialSyncPromise) {
          await initialSyncPromise
        }
        if (!cancelled) {
          await refreshNow()
          void refreshWatchStatus()
        }
      }

      void init()
      const timer = window.setInterval(() => {
        if (!cancelled) void refreshNow({ background: true })
      }, intervalMs)
      const stateSyncTimer = window.setInterval(() => {
        if (cancelled || !companionAvailable()) return
        if (lastPersistFailed && !persistInFlight && !persistQueued) {
          void writeShoalState()
          return
        }
        if (persistQueued || persistInFlight || persistDirty) return
        const genBeforeFetch = localStateMutationGen
        void fetchCompanionState().then((res) => {
          if (cancelled || !res.ok) return
          if (
            persistQueued ||
            persistInFlight ||
            persistDirty ||
            lastPersistFailed ||
            localStateMutationGen !== genBeforeFetch
          ) {
            return
          }
          if (!serverSynced) {
            if (res.state) mergeRemoteState(res.state, localStateMutationGen === 0)
            serverSynced = true
            return
          }
          if (res.state) mergeRemoteState(res.state, false)
        })
      }, 15_000)

      return () => {
        cancelled = true
        window.clearInterval(timer)
        window.clearInterval(stateSyncTimer)
      }
    }
  )

  createEffect(
    () => settingsOpen(),
    (open) => {
      if (!open) return
      const gen = refreshGen
      void liveClient
        .getLimits()
        .then((nextLimits) => {
          if (gen === refreshGen) setLimits(nextLimits)
        })
        .catch(() => {})
    }
  )

  createEffect(
    () => inspectedId(),
    (id) => {
      if (id === null) {
        inspectorGen++
        setInspectedDetails(null)
        setInspectedHaves(null)
        setInspectedPeers(null)
        return
      }
      void refreshInspector(id)
    }
  )

  createEffect(
    () => settings().defaultDownloadFolder,
    (folder) => {
      let cancelled = false
      const pull = () => {
        const target = folder.trim()
        if (!target) {
          if (!cancelled) setDiskUsage(null)
          return
        }
        void getDiskUsage(target).then(
          (usage) => {
            if (!cancelled) setDiskUsage(usage)
          },
          () => {
            // Preserve previous diskUsage on transient fetch failure so an active
            // disconnected-drive banner is not wiped out.
          }
        )
      }
      pull()
      const timer = window.setInterval(pull, 15_000)
      return () => {
        cancelled = true
        window.clearInterval(timer)
      }
    }
  )

  function observeSeedLimits(list: TorrentListItem[]) {
    if (serverAutomationActive() || !serverSynced) return
    const now = Date.now()
    const known = completedAt()
    let completionChanged = false
    const nextCompleted = { ...known }
    for (const torrent of list) {
      if (torrent.stats?.finished && nextCompleted[torrent.info_hash] == null) {
        nextCompleted[torrent.info_hash] = now
        completionChanged = true
      }
    }
    if (completionChanged) {
      setCompletedAt(nextCompleted)
      persistShoalState()
    }

    let rearmed = false
    const enforced = { ...seedLimitEnforced() }
    for (const torrent of list) {
      if (torrent.stats?.state !== "live" || !torrent.stats.finished || !torrent.stats.live) {
        continue
      }
      const hash = torrent.info_hash
      if (inFlightSeedLimits.has(hash) || failedSeedLimits.has(hash)) continue
      const limit = resolveEffectiveSeedLimit(getTagsForTorrent(hash), settings())
      const verdict = evaluateSeedLimit(torrent, nextCompleted[hash] ?? null, now, limit)
      if (!verdict.exceeded) {
        if (enforced[hash]) {
          delete enforced[hash]
          rearmed = true
        }
        continue
      }
      if (enforced[hash]) continue
      inFlightSeedLimits.add(hash)
      void applySeedLimit(torrent, limit.action).finally(() => {
        inFlightSeedLimits.delete(hash)
      })
    }
    if (rearmed) {
      setSeedLimitEnforced(enforced)
      persistShoalState()
    }
  }

  async function applySeedLimit(torrent: TorrentListItem, action: SeedLimitAction) {
    try {
      switch (action) {
        case "pause":
          await liveClient.pause(torrent.id)
          break
        case "forget":
          await liveClient.forget(torrent.id)
          setSelectedIds((prev) => prev.filter((item) => item !== torrent.id))
          if (inspectedId() === torrent.id) setInspectedId(null)
          break
        default: {
          const _exhaustive: never = action
          throw new Error(`Unhandled seed limit action: ${String(_exhaustive)}`)
        }
      }
      setSeedLimitEnforced({ ...seedLimitEnforced(), [torrent.info_hash]: true })
      persistShoalState()
      const name = torrent.name || torrent.info_hash.slice(0, 12)
      toaster("Seed limit reached", {
        description: action === "forget" ? `${name} removed. Files kept.` : `${name} paused.`,
      })
      await refreshNow()
    } catch (err) {
      failedSeedLimits.add(torrent.info_hash)
      toaster("Could not apply seed limit", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  function noteManualStart(torrent: TorrentListItem) {
    if (!torrent.stats?.finished) return
    const hash = torrent.info_hash
    if (!hash || seedLimitEnforced()[hash]) return
    // Keep the seed-limit lock armed after manually resuming a finished torrent so
    // neither client polling nor ShoalAutomationEngine immediately re-pauses it.
    // Once stats.live populates, if the torrent is genuinely under its limit, the
    // live poll clears seedLimitEnforced[hash] naturally.
    setSeedLimitEnforced({ ...seedLimitEnforced(), [hash]: true })
    persistShoalState()
  }

  async function getDiskUsage(path: string): Promise<DiskUsageInfo> {
    const target = path.trim() || settings().defaultDownloadFolder
    return fetchDiskUsage(target)
  }

  async function listFolders(path?: string) {
    return listServerFolders(path)
  }

  async function createFolder(parent: string, name: string) {
    return createServerFolder(parent, name)
  }

  async function refreshWatchStatus() {
    try {
      setWatchStatus(await fetchWatchStatus())
    } catch {
      // Watch status stays at the last successful snapshot.
    }
  }

  async function updateWatchConfig(
    config: Omit<WatchFolderConfig, "rqbitUrl" | "authHeader"> &
      Partial<Pick<WatchFolderConfig, "rqbitUrl" | "authHeader">>
  ) {
    const payload: WatchFolderConfig = {
      ...config,
      rqbitUrl: settings().rqbitUrl,
      authHeader: buildBasicAuthHeader(settings().authUsername, settings().authPassword),
    }
    const next = await saveWatchConfig(payload)
    setWatchStatus(next)
    return next
  }

  async function scanWatchFolder() {
    const result = await triggerWatchScan()
    const current = watchStatus()
    setWatchStatus({
      config: current?.config ?? {
        enabled: false,
        folder: "",
        pollSeconds: 30,
        deleteAfterAdd: false,
        tagBySubfolder: false,
      },
      recentImports: result.recentImports,
    })
    void refreshWatchStatus()
    return result
  }

  // Actions
  async function startTorrent(id: number) {
    const target = torrents().find((item) => item.id === id)
    try {
      await liveClient.start(id)
      if (target) noteManualStart(target)
      await refreshNow()
    } catch (err) {
      toaster("Could not start torrent", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function pauseTorrent(id: number) {
    try {
      await liveClient.pause(id)
      await refreshNow()
    } catch (err) {
      toaster("Could not pause torrent", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function removeTorrents(ids: number[], deleteFiles: boolean) {
    const hashById = new Map(torrents().map((t) => [t.id, t.info_hash]))
    const succeededIds: number[] = []
    const succeededHashes = new Set<string>()

    for (const id of ids) {
      try {
        if (deleteFiles) {
          await liveClient.delete(id)
        } else {
          await liveClient.forget(id)
        }
        succeededIds.push(id)
        const hash = hashById.get(id)
        if (hash) succeededHashes.add(hash)
      } catch (err) {
        toaster("Removal failed", {
          type: "error",
          description: err instanceof Error ? err.message : String(err),
        })
      }
    }

    if (succeededIds.length === 0) return

    setSelectedIds((prev) => prev.filter((id) => !succeededIds.includes(id)))
    if (inspectedId() !== null && succeededIds.includes(inspectedId()!)) {
      setInspectedId(null)
    }

    if (succeededHashes.size > 0) {
      let statePruned = false
      const nextTorrentTags = { ...torrentTags() }
      const nextMovedHashes = { ...movedHashes() }
      const nextCompletedAt = { ...completedAt() }
      const nextEnforced = { ...seedLimitEnforced() }

      for (const hash of succeededHashes) {
        if (hash in nextTorrentTags) {
          delete nextTorrentTags[hash]
          statePruned = true
        }
        if (hash in nextMovedHashes) {
          delete nextMovedHashes[hash]
          statePruned = true
        }
        if (hash in nextCompletedAt) {
          delete nextCompletedAt[hash]
          statePruned = true
        }
        if (hash in nextEnforced) {
          delete nextEnforced[hash]
          statePruned = true
        }
      }

      if (statePruned) {
        setTorrentTags(nextTorrentTags)
        setMovedHashes(nextMovedHashes)
        setCompletedAt(nextCompletedAt)
        setSeedLimitEnforced(nextEnforced)
        persistShoalState()
      }
    }

    toaster(deleteFiles ? "Deleted with files" : "Removed from session", {
      description:
        succeededIds.length === 1
          ? deleteFiles
            ? "Torrent and downloaded files deleted."
            : "Torrent forgotten; files remain on disk."
          : `${succeededIds.length} torrents removed.`,
    })
    await refreshNow()
  }

  async function inspectBeforeAdd(data: string | File) {
    return liveClient.uploadTorrent(data, { list_only: true })
  }

  async function addTorrent(
    data: string | File,
    opts: AddTorrentOptions & { tagIds?: string[]; autoMatchTags?: boolean }
  ) {
    const { tagIds = [], autoMatchTags = true, ...apiOpts } = opts
    const res = await liveClient.uploadTorrent(data, apiOpts)

    const hash = res.details.info_hash
    const name = res.details.name || (typeof data === "string" ? data : data.name)
    const matched = autoMatchTags ? matchTagsByName(name) : []
    const finalTags = Array.from(new Set([...tagIds, ...matched]))

    if (finalTags.length > 0 && hash) {
      setTorrentTags({ ...torrentTags(), [hash]: finalTags })
      persistShoalState()
    }

    toaster("Torrent added", {
      description: `${name}${
        finalTags.length > 0
          ? ` · Tagged: ${finalTags
              .map((id) => tags().find((t) => t.id === id)?.name)
              .filter(Boolean)
              .join(", ")}`
          : ""
      }`,
    })
    await refreshNow()
    return res
  }

  async function updateOnlyFiles(id: number, files: number[]) {
    try {
      await liveClient.updateOnlyFiles(id, files)
      await refreshInspector(id)
      await refreshNow()
      toaster("File selection saved", {
        description: `${files.length} file${files.length === 1 ? "" : "s"} selected`,
      })
    } catch (err) {
      toaster("Failed to update files", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function updateSpeedLimits(next: LimitsConfig) {
    try {
      await liveClient.setLimits(next)
      setLimits(next)
      toaster("Speed limits updated")
    } catch (err) {
      toaster("Failed to update limits", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  function getStreamUrl(id: number, fileIdx: number, filename?: string): string | null {
    return liveClient.getStreamUrl(id, fileIdx, filename)
  }

  function getPlaylistUrl(id: number): string | null {
    return liveClient.getPlaylistUrl(id)
  }

  async function copyText(
    text: string,
    successTitle: string,
    successDesc?: string
  ): Promise<boolean> {
    if (!text) return false
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        toaster(successTitle, successDesc ? { description: successDesc } : undefined)
        return true
      }
    } catch {
      // Fall through to legacy textarea copy fallback on insecure LAN origins.
    }

    if (typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea")
        textarea.value = text
        textarea.setAttribute("readonly", "")
        textarea.style.position = "fixed"
        textarea.style.opacity = "0"
        textarea.style.pointerEvents = "none"
        document.body.appendChild(textarea)
        textarea.select()
        textarea.setSelectionRange(0, text.length)
        const copied = document.execCommand("copy")
        textarea.remove()
        if (copied) {
          toaster(successTitle, successDesc ? { description: successDesc } : undefined)
          return true
        }
      } catch {
        // Fall through to showing text in toast.
      }
    }

    toaster("Copy failed", {
      type: "error",
      description: text,
    })
    return false
  }

  async function copyPlaylistUrl(id: number) {
    const url = getPlaylistUrl(id)
    if (!url) return
    await copyText(url, "Playlist URL copied", "Paste into VLC, IINA, or mpv to stream.")
  }

  async function downloadTorrentMetadata(id: number) {
    try {
      const { blob, filename } = await liveClient.getTorrentMetadata(id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toaster("Downloaded .torrent", { description: filename })
    } catch (err) {
      toaster("Metadata unavailable", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function refreshDhtStats() {
    try {
      setDhtStats(await liveClient.getDhtStats())
    } catch {
      setDhtStats(null)
    }
  }

  function streamLogs(
    onLine: (line: JSONLogLine, raw: string) => void,
    onError: (msg: string | null) => void
  ): () => void {
    return liveClient.streamLogs(onLine, onError)
  }

  function openAddWithFiles(files: File[], preselectedTagId?: string | null) {
    setPendingDropFiles(files)
    setPendingMagnetText("")
    setPendingAddTagId(preselectedTagId ?? null)
    setAddDialogOpen(true)
  }

  function openAddWithMagnet(uri: string, preselectedTagId?: string | null) {
    setPendingDropFiles([])
    setPendingMagnetText(uri)
    setPendingAddTagId(preselectedTagId ?? null)
    setAddDialogOpen(true)
  }

  function toggleSelection(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  function clearSelection() {
    setSelectedIds([])
  }

  // Computed counts & filtered/sorted list
  const statusCounts = createMemo(() => {
    const list = torrents()
    const counts: Record<StatusFilter, number> = {
      all: list.length,
      downloading: 0,
      seeding: 0,
      completed: 0,
      paused: 0,
      error: 0,
    }
    for (const t of list) {
      if (matchesStatusFilter(t, "downloading")) counts.downloading++
      if (matchesStatusFilter(t, "seeding")) counts.seeding++
      if (matchesStatusFilter(t, "completed")) counts.completed++
      if (matchesStatusFilter(t, "paused")) counts.paused++
      if (matchesStatusFilter(t, "error")) counts.error++
    }
    return counts
  })

  const tagCounts = createMemo(() => {
    const map: Record<string, number> = {}
    const assignedMap = torrentTags()
    for (const t of torrents()) {
      for (const tid of assignedMap[t.info_hash] || []) {
        map[tid] = (map[tid] || 0) + 1
      }
    }
    return map
  })

  const filteredTorrents = createMemo(() => {
    const query = searchQuery().trim().toLowerCase()
    const filter = statusFilter()
    const tagId = activeTagId()
    const key = sortKey()
    const dir = sortDir()
    const mult = dir === "asc" ? 1 : -1

    const list = torrents().filter((t) => {
      if (tagId) {
        const assigned = torrentTags()[t.info_hash] || []
        if (!assigned.includes(tagId)) return false
      }
      if (!matchesStatusFilter(t, filter)) return false
      if (query) {
        const hay = `${t.name || ""} ${t.info_hash} ${t.output_folder}`.toLowerCase()
        const tagNames = getTagsForTorrent(t.info_hash)
          .map((tg) => tg.name.toLowerCase())
          .join(" ")
        if (!hay.includes(query) && !tagNames.includes(query)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      switch (key) {
        case "name":
          return (a.name || "").localeCompare(b.name || "") * mult
        case "progress":
          return (getProgressPercent(a) - getProgressPercent(b)) * mult
        case "downloadSpeed":
          return (
            ((a.stats?.live?.download_speed.mbps || 0) -
              (b.stats?.live?.download_speed.mbps || 0)) *
            mult
          )
        case "uploadSpeed":
          return (
            ((a.stats?.live?.upload_speed.mbps || 0) - (b.stats?.live?.upload_speed.mbps || 0)) *
            mult
          )
        case "size":
          return ((a.stats?.total_bytes || 0) - (b.stats?.total_bytes || 0)) * mult
        case "added":
        default:
          return (a.id - b.id) * mult
      }
    })
  })

  const inspectedTorrent = createMemo(() => torrents().find((t) => t.id === inspectedId()) || null)

  const hasActiveTransfer = createMemo(() => {
    const s = sessionStats()
    if (!s) return false
    return s.download_speed.mbps > 0.01 || s.upload_speed.mbps > 0.01
  })

  return {
    toaster,
    settings,
    updateSettings,
    saveDownloadFolder,
    setColorScheme,
    setViewMode,
    tags,
    torrentTags,
    moveHistory,
    torrents,
    filteredTorrents,
    statusCounts,
    tagCounts,
    sessionStats,
    dhtStats,
    refreshDhtStats,
    streamLogs,
    copyText,
    copyPlaylistUrl,
    downloadTorrentMetadata,
    limits,
    rqbitVersion,
    companionAvailable,
    managedEngine,
    serverAutomationActive,
    connectionStatus,
    connectionError,
    speedHistory,
    hasActiveTransfer,
    statusFilter,
    setStatusFilter,
    activeTagId,
    setActiveTagId,
    searchQuery,
    setSearchQuery,
    sortKey,
    setSortKey,
    sortDir,
    setSortDir,
    selectedIds,
    setSelectedIds,
    toggleSelection,
    clearSelection,
    movingIds,
    inspectedId,
    setInspectedId,
    inspectedTorrent,
    inspectedDetails,
    inspectedHaves,
    inspectedPeers,
    addDialogOpen,
    setAddDialogOpen,
    pendingDropFiles,
    setPendingDropFiles,
    pendingMagnetText,
    setPendingMagnetText,
    pendingAddTagId,
    setPendingAddTagId,
    moveTargetIds,
    setMoveTargetIds,
    deleteTargetIds,
    setDeleteTargetIds,
    tagManagerOpen,
    setTagManagerOpen,
    editingTagId,
    setEditingTagId,
    settingsOpen,
    setSettingsOpen,
    settingsInitialTab,
    setSettingsInitialTab,
    openSettings,
    commandPaletteOpen,
    setCommandPaletteOpen,
    diskUsage,
    getDiskUsage,
    listFolders,
    createFolder,
    watchStatus,
    refreshWatchStatus,
    updateWatchConfig,
    scanWatchFolder,
    getTagsForTorrent,
    getAutoMoveTag,
    assignTagToTorrent,
    toggleTagForTorrent,
    saveTag,
    deleteTag,
    restoreDeletedTag,
    moveTorrent,
    refreshNow,
    startTorrent,
    pauseTorrent,
    removeTorrents,
    inspectBeforeAdd,
    addTorrent,
    updateOnlyFiles,
    updateSpeedLimits,
    getStreamUrl,
    getPlaylistUrl,
    openAddWithFiles,
    openAddWithMagnet,
  }
}

export type ShoalStore = ReturnType<typeof createShoalStore>
