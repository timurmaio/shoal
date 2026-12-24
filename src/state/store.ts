import { createEffect, createMemo, createSignal, flush } from "solid-js"
import { createToaster } from "@ui-sdk/solid/toast"
import { DemoRqbitEngine } from "../api/demo-engine"
import { fetchEngineStatus, updateEngineConfig } from "../api/engine-client"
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
} from "../api/rqbit-client"
import type {
  AddTorrentOptions,
  DhtStats,
  JSONLogLine,
  LimitsConfig,
  PeerStatsSnapshot,
  SessionStats,
  TorrentDetails,
  TorrentListItem,
} from "../types/rqbit"
import type {
  AppSettings,
  ColorSchemePreference,
  ConnectionMode,
  MoveEvent,
  SeedLimitAction,
  ShoalPersistedState,
  SortDir,
  SortKey,
  SpeedSample,
  StatusFilter,
  TagDefinition,
  ViewMode,
} from "../types/shoal"
import { evaluateSeedLimit, resolveEffectiveSeedLimit } from "../utils/seed-limits"
import { getDerivedStatus, getProgressPercent, normalizeFolderPath } from "../utils/format"
import { adoptStarterTags, isAbsoluteFolder, rebaseTags, STARTER_TAGS } from "../utils/tag-folders"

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

const DEFAULT_DEMO_ASSIGNMENTS: Record<string, string[]> = {
  a94a8fe5ccb19ba61c4c0873d391e987982fbbd3: ["tag-movies"],
  d14a028c2a3a2bc9476102bb288234c415a2b01f: ["tag-isos"],
  e3b0c44298fc1c149afbf4c8996fb92427ae41e4: ["tag-music"],
  "2c26b46b68ffc68ff99b453c1d30413413422d70": ["tag-tv"],
  "4b227777d4dd1fc61c6f884f48641d02b4d121d3": ["tag-movies"],
  f5ca38f748a1d6eaf726b8a42fb575c3c71f1864: ["tag-isos"],
}

const DEFAULT_SETTINGS: AppSettings = {
  rqbitUrl: "http://127.0.0.1:3030",
  authUsername: "",
  authPassword: "",
  useProxy: true,
  mode: "live",
  pollIntervalMs: 1500,
  defaultDownloadFolder: "/downloads/incoming",
  colorScheme: "system",
  viewMode: "cards",
  globalMaxRatio: null,
  globalMaxSeedMinutes: null,
  globalSeedLimitAction: "pause",
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

function emptyPersistedState(): ShoalPersistedState {
  return {
    tags: STARTER_TAGS,
    torrentTags: { ...DEFAULT_DEMO_ASSIGNMENTS },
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
    const parsed = JSON.parse(raw) as Partial<ShoalPersistedState>
    return {
      tags: Array.isArray(parsed.tags) && parsed.tags.length > 0 ? parsed.tags : STARTER_TAGS,
      torrentTags: parsed.torrentTags ?? { ...DEFAULT_DEMO_ASSIGNMENTS },
      moveHistory: Array.isArray(parsed.moveHistory) ? parsed.moveHistory : [],
      movedHashes: parsed.movedHashes ?? {},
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
  const demoEngine = new DemoRqbitEngine()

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
  const [connectionStatus, setConnectionStatus] = createSignal<
    "connecting" | "connected" | "demo" | "error"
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

  const inFlightAutoMoves = new Set<string>()
  const inFlightSeedLimits = new Set<string>()
  // Automatic actions run on every poll. One that failed is not repeated until its
  // target changes or the page reloads, so it can't fill the screen with toasts.
  const failedAutoMoves = new Set<string>()
  const failedSeedLimits = new Set<string>()
  let booted = false
  // Mode whose tags and settings are loaded. While it lags behind settings().mode,
  // memory still holds the other mode's tags, which must not touch real torrents.
  let syncedMode: ConnectionMode | null = null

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
    persistSettings({ ...settings(), ...patch })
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

    if (settings().mode === "live" && managedEngine()) {
      const engine = await fetchEngineStatus()
      const engineFolder = engine?.config.downloadDir
      if (engineFolder && normalizeFolderPath(engineFolder) !== next) {
        const result = await updateEngineConfig({ downloadDir: next })
        if (result.state === "error") {
          await updateEngineConfig({ downloadDir: engineFolder })
          throw new Error(result.lastError || `rqbit could not start with ${next}`)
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

  let persistQueued = false

  /**
   * Saves on the next microtask. Solid batches signal writes, so reading them in
   * the same tick as the change would save the previous state.
   */
  function persistShoalState() {
    if (persistQueued) return
    persistQueued = true
    queueMicrotask(() => {
      persistQueued = false
      flush()
      writeShoalState()
    })
  }

  function writeShoalState() {
    const s = settings()
    const payload: ShoalPersistedState = {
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
    try {
      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Ignore storage quota errors
    }
    // The server applies this state to real torrents, so Demo Mode edits stay local.
    if (companionAvailable() && s.mode === "live" && syncedMode === "live") {
      void saveCompanionState(payload)
    }
  }

  function mergeRemoteState(remote: ShoalPersistedState, initial: boolean) {
    if (initial) {
      if (remote.tags?.length) setTags(remote.tags)
      if (remote.torrentTags) setTorrentTags(remote.torrentTags)
      if (remote.moveHistory) setMoveHistory(remote.moveHistory)
      if (remote.movedHashes) setMovedHashes(remote.movedHashes)
      if (remote.completedAt) setCompletedAt(recordOfNumbers(remote.completedAt))
      if (remote.seedLimitEnforced) {
        setSeedLimitEnforced(recordOfFlags(remote.seedLimitEnforced))
      }
      return
    }

    if (remote.torrentTags && typeof remote.torrentTags === "object") {
      const localTags = torrentTags()
      let changed = false
      const next = { ...localTags }
      for (const [hash, ids] of Object.entries(remote.torrentTags)) {
        if (!Array.isArray(ids) || ids.length === 0) continue
        if (!localTags[hash] || localTags[hash].length === 0) {
          next[hash] = ids
          changed = true
        }
      }
      if (changed) setTorrentTags(next)
    }

    if (remote.movedHashes && typeof remote.movedHashes === "object") {
      const localMoved = movedHashes()
      let changed = false
      const next = { ...localMoved }
      for (const [hash, folder] of Object.entries(remote.movedHashes)) {
        if (typeof folder === "string" && folder && localMoved[hash] !== folder) {
          next[hash] = folder
          changed = true
        }
      }
      if (changed) setMovedHashes(next)
    }

    if (Array.isArray(remote.moveHistory) && remote.moveHistory.length > 0) {
      const localHistory = moveHistory()
      const seen = new Set(localHistory.map((item) => item.id))
      const incoming = remote.moveHistory.filter((item) => item && !seen.has(item.id))
      if (incoming.length > 0) {
        const merged = [...incoming, ...localHistory]
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 50)
        setMoveHistory(merged)
      }
    }

    if (remote.completedAt) {
      const remoteCompleted = recordOfNumbers(remote.completedAt)
      const localCompleted = completedAt()
      let changed = false
      const next = { ...localCompleted }
      for (const [hash, ts] of Object.entries(remoteCompleted)) {
        if (next[hash] == null || ts < next[hash]) {
          next[hash] = ts
          changed = true
        }
      }
      if (changed) setCompletedAt(next)
    }

    if (remote.seedLimitEnforced) {
      const remoteEnforced = recordOfFlags(remote.seedLimitEnforced)
      const localEnforced = seedLimitEnforced()
      let changed = false
      const next = { ...localEnforced }
      for (const [hash, flag] of Object.entries(remoteEnforced)) {
        if (flag && !next[hash]) {
          next[hash] = true
          changed = true
        }
      }
      if (changed) setSeedLimitEnforced(next)
    }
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
    const next = current.includes(tagId)
      ? current.filter((id) => id !== tagId)
      : [...current, tagId]
    setTorrentTags({ ...torrentTags(), [infoHash]: next })
    persistShoalState()
    if (!current.includes(tagId)) {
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
        id: `tag-${Date.now().toString(36)}`,
      }
      setTags([...tags(), created])
      toaster("Tag created", { description: `${created.name} → ${created.targetFolder}` })
    }
    persistShoalState()
  }

  function deleteTag(tagId: string) {
    const target = tags().find((t) => t.id === tagId)
    setTags(tags().filter((t) => t.id !== tagId))
    const nextMap: Record<string, string[]> = {}
    for (const [hash, list] of Object.entries(torrentTags())) {
      const filtered = list.filter((id) => id !== tagId)
      if (filtered.length > 0) nextMap[hash] = filtered
    }
    setTorrentTags(nextMap)
    if (activeTagId() === tagId) setActiveTagId(null)
    persistShoalState()
    if (target) {
      toaster("Tag removed", { description: target.name })
    }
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
      if (settings().mode === "demo") {
        await new Promise((resolve) => setTimeout(resolve, 650))
        const result = demoEngine.move(torrent.id, cleanTarget, resumeAfterMove)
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
        return true
      }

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
    if (!t.stats?.finished || settings().mode !== syncedMode) return
    const autoTag = getAutoMoveTag(t)
    if (!autoTag) return
    const targetFolder = normalizeFolderPath(autoTag.targetFolder)
    const currentFolder = normalizeFolderPath(t.output_folder)
    if (targetFolder === currentFolder) return
    const key = `${t.info_hash}:${targetFolder}`
    if (movedHashes()[t.info_hash] === targetFolder || inFlightAutoMoves.has(key)) return
    if (failedAutoMoves.has(key)) return

    if (settings().mode === "live" && !companionAvailable()) return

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
    try {
      if (settings().mode === "demo") {
        setInspectedDetails(demoEngine.getTorrentDetails(id))
        setInspectedHaves(demoEngine.getTorrentHaves(id))
        setInspectedPeers(demoEngine.getPeerStats(id))
        return
      }
      const [details, haves, peers] = await Promise.all([
        liveClient.getTorrentDetails(id),
        liveClient.getTorrentHaves(id).catch(() => null),
        liveClient.getPeerStats(id).catch(() => null),
      ])
      setInspectedDetails(details)
      setInspectedHaves(haves)
      setInspectedPeers(peers)
    } catch {
      // Torrent may have been removed or moved
    }
  }

  async function refreshNow() {
    const mode = settings().mode
    if (mode === "demo") {
      demoEngine.tick(settings().pollIntervalMs / 1000)
      const list = demoEngine.listTorrents()
      const stats = demoEngine.getSessionStats()
      setTorrents(list.torrents)
      setSessionStats(stats)
      setLimits(demoEngine.getLimits())
      setRqbitVersion("demo-8.1")
      setConnectionStatus("demo")
      setConnectionError(null)
      setSpeedHistory((prev) => [
        ...prev.slice(-31),
        {
          downMbps: stats.download_speed.mbps,
          upMbps: stats.upload_speed.mbps,
        },
      ])
      const currentInspected = inspectedId()
      if (currentInspected !== null) {
        void refreshInspector(currentInspected)
      }
      for (const t of list.torrents) {
        if (t.stats?.finished) {
          void evaluateAutoMoveForTorrent(t)
        }
      }
      observeSeedLimits(list.torrents)
      return
    }

    try {
      const [list, stats] = await Promise.all([
        liveClient.listTorrents(true),
        liveClient.getSessionStats().catch(() => null),
      ])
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
      setConnectionStatus("connected")
      setConnectionError(null)

      if (!rqbitVersion()) {
        void liveClient
          .getVersion()
          .then(setRqbitVersion)
          .catch(() => {})
        void liveClient
          .getLimits()
          .then(setLimits)
          .catch(() => {})
      }

      const currentInspected = inspectedId()
      if (currentInspected !== null) {
        void refreshInspector(currentInspected)
      }

      for (const t of list.torrents) {
        if (t.stats?.finished) {
          void evaluateAutoMoveForTorrent(t)
        }
      }
      observeSeedLimits(list.torrents)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // On initial boot, gracefully switch into interactive Demo Mode if rqbit isn't running yet
      // With the built-in engine it is only starting or restarting, so say so instead.
      if (!booted && !managedEngine()) {
        booted = true
        updateSettings({ mode: "demo" })
        setConnectionError(`rqbit unreachable at ${settings().rqbitUrl} — switched to Demo Mode`)
        await refreshNow()
        return
      }
      setConnectionStatus("error")
      setConnectionError(msg)
    }
  }

  async function syncWithServer(isCancelled: () => boolean) {
    const health = await checkCompanionHealth()
    if (!isCancelled()) {
      setCompanionAvailable(health.ok && health.canMoveFiles)
      setManagedEngine(Boolean(health.ok && health.managedRqbit))
      if (health.ok) {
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
          if (current.mode !== "live") patch.mode = "live"
          if (Object.keys(patch).length > 0) {
            updateSettings(patch)
          }
        }
        const remote = await fetchCompanionState()
        if (remote && !isCancelled()) {
          mergeRemoteState(remote, true)
        }
        if (!isCancelled()) syncedMode = settings().mode
        if (health.managedRqbit && health.defaultDownloadDir && !isCancelled()) {
          flush()
          const adopted = adoptStarterTags(tags(), health.defaultDownloadDir)
          if (adopted !== tags()) {
            setTags(adopted)
            persistShoalState()
          }
        }
      }
    }
  }

  createEffect(
    () => ({
      intervalMs: settings().pollIntervalMs,
      mode: settings().mode,
      url: settings().rqbitUrl,
    }),
    ({ intervalMs, mode }) => {
      let cancelled = false

      const init = async () => {
        // Leaving Demo Mode reloads the server's tags and folder over the demo ones.
        if (!booted || (mode === "live" && syncedMode !== "live")) {
          await syncWithServer(() => cancelled)
        }
        if (!cancelled) {
          syncedMode = mode
          await refreshNow()
          void refreshWatchStatus()
          booted = true
        }
      }

      void init()
      const timer = window.setInterval(() => {
        if (!cancelled) void refreshNow()
      }, intervalMs)
      const stateSyncTimer = window.setInterval(() => {
        if (cancelled || !companionAvailable() || settings().mode !== "live") return
        void fetchCompanionState().then((remote) => {
          if (remote && !cancelled) mergeRemoteState(remote, false)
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
    () => inspectedId(),
    (id) => {
      if (id === null) {
        setInspectedDetails(null)
        setInspectedHaves(null)
        setInspectedPeers(null)
        return
      }
      void refreshInspector(id)
    }
  )

  createEffect(
    () => ({
      folder: settings().defaultDownloadFolder,
      mode: settings().mode,
    }),
    ({ folder }) => {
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
            if (!cancelled) setDiskUsage(null)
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
    if (settings().mode !== syncedMode) return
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
      if (torrent.stats?.state !== "live" || !torrent.stats.finished) continue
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
          if (settings().mode === "demo") demoEngine.pause(torrent.id)
          else await liveClient.pause(torrent.id)
          break
        case "forget":
          if (settings().mode === "demo") demoEngine.remove(torrent.id)
          else await liveClient.forget(torrent.id)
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
    if (!seedLimitEnforced()[torrent.info_hash]) return
    const next = { ...seedLimitEnforced() }
    delete next[torrent.info_hash]
    const limit = resolveEffectiveSeedLimit(getTagsForTorrent(torrent.info_hash), settings())
    const verdict = evaluateSeedLimit(
      torrent,
      completedAt()[torrent.info_hash] ?? null,
      Date.now(),
      limit
    )
    // An explicit Start clears the lock once the torrent is back under its
    // limit. While the limit is still exceeded, the lock stays set so this
    // resume is not paused again on the next poll or after a reload.
    if (verdict.exceeded) next[torrent.info_hash] = true
    setSeedLimitEnforced(next)
    persistShoalState()
  }

  async function getDiskUsage(path: string): Promise<DiskUsageInfo> {
    const target = path.trim() || settings().defaultDownloadFolder
    if (settings().mode === "demo") return demoEngine.getDiskUsage(target)
    return fetchDiskUsage(target)
  }

  async function listFolders(path?: string) {
    if (settings().mode === "demo") return demoEngine.listFolders(path)
    return listServerFolders(path)
  }

  async function createFolder(parent: string, name: string) {
    if (settings().mode === "demo") return demoEngine.createFolder(parent, name)
    return createServerFolder(parent, name)
  }

  async function refreshWatchStatus() {
    try {
      if (settings().mode === "demo") {
        setWatchStatus(demoEngine.getWatchStatus())
        return
      }
      setWatchStatus(await fetchWatchStatus())
    } catch {
      // Watch status stays at the last successful snapshot.
    }
  }

  async function updateWatchConfig(
    config: Omit<WatchFolderConfig, "rqbitUrl" | "authHeader"> &
      Partial<Pick<WatchFolderConfig, "rqbitUrl" | "authHeader">>
  ) {
    const payload: WatchFolderConfig =
      settings().mode === "live"
        ? {
            ...config,
            rqbitUrl: settings().rqbitUrl,
            authHeader: buildBasicAuthHeader(settings().authUsername, settings().authPassword),
          }
        : { ...config }
    const next =
      settings().mode === "demo"
        ? demoEngine.saveWatchConfig(payload)
        : await saveWatchConfig(payload)
    setWatchStatus(next)
    return next
  }

  async function scanWatchFolder() {
    if (settings().mode === "demo") {
      const result = demoEngine.triggerWatchScan()
      setWatchStatus(demoEngine.getWatchStatus())
      return result
    }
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
    if (target) noteManualStart(target)
    try {
      if (settings().mode === "demo") {
        demoEngine.start(id)
      } else {
        await liveClient.start(id)
      }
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
      if (settings().mode === "demo") {
        demoEngine.pause(id)
      } else {
        await liveClient.pause(id)
      }
      await refreshNow()
    } catch (err) {
      toaster("Could not pause torrent", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  async function removeTorrents(ids: number[], deleteFiles: boolean) {
    for (const id of ids) {
      try {
        if (settings().mode === "demo") {
          demoEngine.remove(id)
        } else if (deleteFiles) {
          await liveClient.delete(id)
        } else {
          await liveClient.forget(id)
        }
      } catch (err) {
        toaster("Removal failed", {
          type: "error",
          description: err instanceof Error ? err.message : String(err),
        })
      }
    }
    setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)))
    if (inspectedId() !== null && ids.includes(inspectedId()!)) {
      setInspectedId(null)
    }
    toaster(deleteFiles ? "Deleted with files" : "Removed from session", {
      description:
        ids.length === 1
          ? deleteFiles
            ? "Torrent and downloaded files deleted."
            : "Torrent forgotten; files remain on disk."
          : `${ids.length} torrents removed.`,
    })
    await refreshNow()
  }

  async function inspectBeforeAdd(data: string | File) {
    if (settings().mode === "demo") {
      return demoEngine.uploadTorrent(data, { list_only: true })
    }
    return liveClient.uploadTorrent(data, { list_only: true })
  }

  async function addTorrent(
    data: string | File,
    opts: AddTorrentOptions & { tagIds?: string[]; autoMatchTags?: boolean }
  ) {
    const { tagIds = [], autoMatchTags = true, ...apiOpts } = opts
    const res =
      settings().mode === "demo"
        ? demoEngine.uploadTorrent(data, apiOpts)
        : await liveClient.uploadTorrent(data, apiOpts)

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
      if (settings().mode === "demo") {
        demoEngine.updateOnlyFiles(id, files)
      } else {
        await liveClient.updateOnlyFiles(id, files)
      }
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
      if (settings().mode === "demo") {
        demoEngine.setLimits(next)
      } else {
        await liveClient.setLimits(next)
      }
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
    if (settings().mode === "demo") return null
    return liveClient.getStreamUrl(id, fileIdx, filename)
  }

  function getPlaylistUrl(id: number): string | null {
    if (settings().mode === "demo") {
      const cleanBase = settings().rqbitUrl.trim().replace(/\/+$/, "") || "http://127.0.0.1:3030"
      return `${cleanBase}/torrents/${id}/playlist`
    }
    return liveClient.getPlaylistUrl(id)
  }

  async function copyPlaylistUrl(id: number) {
    const url = getPlaylistUrl(id)
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toaster("Playlist URL copied", {
        description: "Paste into VLC, IINA, or mpv to stream.",
      })
    } catch {
      toaster("Copy failed", { type: "error", description: url })
    }
  }

  async function downloadTorrentMetadata(id: number) {
    try {
      const { blob, filename } =
        settings().mode === "demo"
          ? demoEngine.getTorrentMetadata(id)
          : await liveClient.getTorrentMetadata(id)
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
      if (settings().mode === "demo") {
        setDhtStats(demoEngine.getDhtStats())
        return
      }
      setDhtStats(await liveClient.getDhtStats())
    } catch {
      setDhtStats(null)
    }
  }

  function streamLogs(
    onLine: (line: JSONLogLine, raw: string) => void,
    onError: (msg: string | null) => void
  ): () => void {
    if (settings().mode === "demo") {
      onError(null)
      return demoEngine.streamLogs(onLine)
    }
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
      const s = getDerivedStatus(t)
      if (s === "downloading" || s === "initializing") counts.downloading++
      else if (s === "seeding") {
        counts.seeding++
        counts.completed++
      } else if (s === "completed") {
        counts.completed++
        counts.paused++
      } else if (s === "paused") counts.paused++
      else if (s === "error") counts.error++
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
      if (filter !== "all") {
        const st = getDerivedStatus(t)
        if (filter === "downloading" && st !== "downloading" && st !== "initializing") return false
        if (filter === "seeding" && st !== "seeding") return false
        if (filter === "completed" && !t.stats?.finished) return false
        if (filter === "paused" && t.stats?.state !== "paused") return false
        if (filter === "error" && st !== "error") return false
      }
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
    copyPlaylistUrl,
    downloadTorrentMetadata,
    limits,
    rqbitVersion,
    companionAvailable,
    managedEngine,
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
