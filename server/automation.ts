import path from "node:path"
import {
  evaluateSeedLimit,
  resolveEffectiveSeedLimit,
  type SeedLimitSettings,
} from "../src/features/torrents/utils/seed-limits.ts"
import type { ListTorrentsResponse, TorrentListItem } from "../src/shared/types/rqbit.ts"
import type { MoveEvent, SeedLimitAction, TagDefinition } from "../src/shared/types/shoal.ts"
import { checkMountAvailability, type MountCheckResult } from "./drives.ts"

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

export interface AutomationStatus {
  running: boolean
  pollIntervalMs: number
  lastTickAt: string | null
  activeMoveHashes: string[]
  recentActions: AutomationActionRecord[]
  lastError: string | null
}

export interface MoveTorrentRequest {
  rqbitUrl: string
  authHeader?: string
  torrentId: number
  infoHash: string
  targetFolder: string
  resumeAfterMove?: boolean
}

export interface MoveTorrentResult {
  ok: boolean
  newId?: number | null
  fromFolder?: string
  toFolder?: string
  movedCount?: number
}

export type StateMutator = (
  current: Record<string, unknown>
) => Record<string, unknown> | null

export interface AutomationDeps {
  getRqbitUrl: () => string
  getAuthHeader?: () => string | undefined
  readState: () => Promise<Record<string, unknown> | null>
  writeState?: (state: Record<string, unknown>) => Promise<void>
  updateState?: (mutator: StateMutator) => Promise<Record<string, unknown> | null>
  moveTorrent: (req: MoveTorrentRequest) => Promise<MoveTorrentResult>
  checkMountAvailability?: (targetPath: string) => Promise<MountCheckResult>
  fetchFn?: typeof fetch
  pollIntervalMs?: number
  now?: () => number
}

const DEFAULT_POLL_INTERVAL_MS = 10_000
const FETCH_TIMEOUT_MS = 8_000
const MAX_RECENT_ACTIONS = 50
const MAX_MOVE_HISTORY = 50

const DEFAULT_SEED_LIMIT_SETTINGS: SeedLimitSettings = {
  globalMaxRatio: null,
  globalMaxSeedMinutes: null,
  globalSeedLimitAction: "pause",
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "")
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  return value
}

function parsePositiveLimit(value: unknown): number | null {
  const num = parseFiniteNumber(value)
  if (num === null || num <= 0) return null
  return num
}

function parseSeedLimitAction(value: unknown): SeedLimitAction | undefined {
  if (value === "pause" || value === "forget") return value
  return undefined
}

function parseTags(raw: unknown): TagDefinition[] {
  if (!Array.isArray(raw)) return []
  const tags: TagDefinition[] = []
  for (const item of raw) {
    if (!isPlainObject(item)) continue
    if (typeof item.id !== "string" || !item.id) continue
    if (typeof item.name !== "string") continue
    tags.push({
      id: item.id,
      name: item.name,
      color: typeof item.color === "string" ? item.color : "#475569",
      targetFolder: typeof item.targetFolder === "string" ? item.targetFolder : "",
      autoMoveOnComplete: item.autoMoveOnComplete === true,
      matchPattern: typeof item.matchPattern === "string" ? item.matchPattern : "",
      maxRatio: parseFiniteNumber(item.maxRatio),
      maxSeedMinutes: parseFiniteNumber(item.maxSeedMinutes),
      seedLimitAction: parseSeedLimitAction(item.seedLimitAction),
    })
  }
  return tags
}

function parseTorrentTags(raw: unknown): Record<string, string[]> {
  if (!isPlainObject(raw)) return {}
  const out: Record<string, string[]> = {}
  for (const [hash, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue
    const ids = list.filter((id): id is string => typeof id === "string" && id.length > 0)
    if (ids.length > 0) out[hash] = ids
  }
  return out
}

function parseMovedHashes(raw: unknown): Record<string, string> {
  if (!isPlainObject(raw)) return {}
  const out: Record<string, string> = {}
  for (const [hash, folder] of Object.entries(raw)) {
    if (typeof folder === "string" && folder.trim().length > 0) {
      out[hash] = folder
    }
  }
  return out
}

function parseCompletedAt(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw)) return {}
  const out: Record<string, number> = {}
  for (const [hash, ts] of Object.entries(raw)) {
    if (typeof ts === "number" && Number.isFinite(ts)) {
      out[hash] = ts
    }
  }
  return out
}

function parseSeedLimitEnforced(raw: unknown): Record<string, boolean> {
  if (!isPlainObject(raw)) return {}
  const out: Record<string, boolean> = {}
  for (const [hash, flag] of Object.entries(raw)) {
    if (flag === true) out[hash] = true
  }
  return out
}

function parseMoveHistory(raw: unknown): MoveEvent[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, MAX_MOVE_HISTORY) as MoveEvent[]
}

function parseSeedLimitSettings(state: Record<string, unknown>): SeedLimitSettings {
  const settings = isPlainObject(state.settings) ? state.settings : null
  if (!settings) return { ...DEFAULT_SEED_LIMIT_SETTINGS }
  return {
    globalMaxRatio: parsePositiveLimit(settings.globalMaxRatio),
    globalMaxSeedMinutes: parsePositiveLimit(settings.globalMaxSeedMinutes),
    globalSeedLimitAction: parseSeedLimitAction(settings.globalSeedLimitAction) ?? "pause",
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function torrentDisplayName(torrent: TorrentListItem): string {
  return torrent.name?.trim() || torrent.info_hash.slice(0, 12)
}

export class ShoalAutomationEngine {
  private readonly deps: AutomationDeps
  private readonly fetchFn: typeof fetch
  private readonly checkMountFn: (targetPath: string) => Promise<MountCheckResult>
  private readonly pollIntervalMs: number
  private readonly now: () => number

  private timer: ReturnType<typeof setInterval> | null = null
  private running = false
  private activeTick: Promise<void> | null = null
  private lastTickAt: string | null = null
  private lastError: string | null = null
  private activeMoveHashes = new Set<string>()
  private warnedUnmounted = new Set<string>()
  private recentActions: AutomationActionRecord[] = []
  private actionSeq = 0

  constructor(deps: AutomationDeps) {
    this.deps = deps
    this.fetchFn = deps.fetchFn ?? fetch
    this.checkMountFn = deps.checkMountAvailability ?? checkMountAvailability
    this.pollIntervalMs =
      typeof deps.pollIntervalMs === "number" &&
      Number.isFinite(deps.pollIntervalMs) &&
      deps.pollIntervalMs > 0
        ? deps.pollIntervalMs
        : DEFAULT_POLL_INTERVAL_MS
    this.now = deps.now ?? Date.now
  }

  start(): void {
    if (this.running) return
    this.running = true
    void this.tick()
    this.timer = setInterval(() => {
      void this.tick()
    }, this.pollIntervalMs)
    const timer = this.timer as unknown as { unref?: () => void } | null
    if (timer && typeof timer.unref === "function") {
      timer.unref()
    }
  }

  stop(): void {
    this.running = false
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  tick(): Promise<void> {
    if (this.activeTick) return this.activeTick
    const run = this.runTick().finally(() => {
      this.activeTick = null
    })
    this.activeTick = run
    return run
  }

  getStatus(): AutomationStatus {
    return {
      running: this.running,
      pollIntervalMs: this.pollIntervalMs,
      lastTickAt: this.lastTickAt,
      activeMoveHashes: Array.from(this.activeMoveHashes),
      recentActions: [...this.recentActions],
      lastError: this.lastError,
    }
  }

  private recordAction(
    kind: AutomationActionKind,
    torrent: TorrentListItem,
    detail: string,
    timestampMs: number
  ): void {
    this.actionSeq += 1
    const entry: AutomationActionRecord = {
      id: `auto-${timestampMs.toString(36)}-${this.actionSeq.toString(36)}`,
      kind,
      torrentName: torrentDisplayName(torrent),
      infoHash: torrent.info_hash,
      detail,
      timestamp: new Date(timestampMs).toISOString(),
    }
    this.recentActions.unshift(entry)
    if (this.recentActions.length > MAX_RECENT_ACTIONS) {
      this.recentActions.length = MAX_RECENT_ACTIONS
    }
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit = {}
  ): Promise<Response> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      return await this.fetchFn(url, {
        ...init,
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeout)
    }
  }

  private async runTick(): Promise<void> {
    const tickNow = this.now()
    try {
      const rawState = await this.deps.readState()
      if (!isPlainObject(rawState)) {
        return
      }

      const rqbitUrl = normalizeBaseUrl(this.deps.getRqbitUrl())
      if (!rqbitUrl) {
        this.lastError = "rqbit URL is not configured"
        return
      }

      const authHeader = this.deps.getAuthHeader?.()
      const authHeaders: Record<string, string> = authHeader
        ? { Authorization: authHeader }
        : {}

      let torrents: TorrentListItem[]
      try {
        const res = await this.fetchWithTimeout(`${rqbitUrl}/torrents?with_stats=true`, {
          method: "GET",
          headers: authHeaders,
        })
        if (!res.ok) {
          this.lastError = `rqbit returned HTTP ${res.status}`
          return
        }
        const data = (await res.json()) as Partial<ListTorrentsResponse>
        if (!data || !Array.isArray(data.torrents)) {
          this.lastError = "Malformed /torrents response from rqbit"
          return
        }
        torrents = data.torrents
        this.lastError = null
      } catch (err) {
        this.lastError = `Cannot reach rqbit at ${rqbitUrl}: ${errorMessage(err)}`
        return
      }

      // Prune unmounted-drive warning entries for hashes no longer present in rqbit.
      const activeHashes = new Set<string>()
      for (const torrent of torrents) {
        if (torrent.info_hash) activeHashes.add(torrent.info_hash)
      }
      for (const warnKey of this.warnedUnmounted) {
        const colonIdx = warnKey.indexOf(":")
        const warnHash = colonIdx === -1 ? warnKey : warnKey.slice(0, colonIdx)
        if (!activeHashes.has(warnHash)) {
          this.warnedUnmounted.delete(warnKey)
        }
      }

      const tags = parseTags(rawState.tags)
      const tagMap = new Map(tags.map((t) => [t.id, t]))
      const torrentTags = parseTorrentTags(rawState.torrentTags)
      const movedHashes = parseMovedHashes(rawState.movedHashes)
      const completedAt = parseCompletedAt(rawState.completedAt)
      const seedLimitEnforced = parseSeedLimitEnforced(rawState.seedLimitEnforced)
      const seedLimitSettings = parseSeedLimitSettings(rawState)

      // Track only deltas computed during this tick so slow EXDEV moves never clobber
      // concurrent browser edits when merged via updateState.
      const matchedTagsDelta: Record<string, string[]> = {}
      const movedHashesDelta: Record<string, string> = {}
      const newMoveEvents: MoveEvent[] = []
      const movedInThisTick = new Set<string>()
      const completedAtDelta: Record<string, number> = {}
      const seedLimitEnforcedDelta = new Map<string, boolean>()

      const getAssignedTags = (infoHash: string): TagDefinition[] => {
        const ids = torrentTags[infoHash]
        if (!ids || ids.length === 0) return []
        return ids
          .map((id) => tagMap.get(id))
          .filter((tag): tag is TagDefinition => Boolean(tag))
      }

      // 1. Regex tag auto-match for currently untagged torrents.
      const compiledPatterns: Array<{ tag: TagDefinition; regex: RegExp }> = []
      for (const tag of tags) {
        const pattern = tag.matchPattern.trim()
        if (!pattern) continue
        try {
          compiledPatterns.push({ tag, regex: new RegExp(pattern, "i") })
        } catch {
          // Ignore invalid regex configured on a tag.
        }
      }

      if (compiledPatterns.length > 0) {
        for (const torrent of torrents) {
          const hash = torrent.info_hash
          if (!hash) continue
          const existing = torrentTags[hash]
          if (existing && existing.length > 0) continue
          const name = torrent.name?.trim()
          if (!name) continue

          const matchedTags = compiledPatterns
            .filter(({ regex }) => regex.test(name))
            .map(({ tag }) => tag)
          if (matchedTags.length === 0) continue

          const matchedIds = matchedTags.map((tag) => tag.id)
          torrentTags[hash] = matchedIds
          matchedTagsDelta[hash] = matchedIds
          this.recordAction(
            "tag-match",
            torrent,
            `Matched tags: ${matchedTags.map((tag) => tag.name).join(", ")}`,
            this.now()
          )
        }
      }

      // 2. 24/7 auto-move on completion.
      for (const torrent of torrents) {
        const hash = torrent.info_hash
        if (!hash || !torrent.stats?.finished) continue

        const autoTag = getAssignedTags(hash).find(
          (tag) => tag.autoMoveOnComplete && tag.targetFolder.trim().length > 0
        )
        if (!autoTag) continue

        const targetFolder = path.resolve(autoTag.targetFolder.trim())
        const currentFolder = path.resolve(torrent.output_folder)
        if (currentFolder === targetFolder) continue

        const previouslyMovedTo = movedHashes[hash]
        if (previouslyMovedTo && path.resolve(previouslyMovedTo) === targetFolder) {
          continue
        }
        if (this.activeMoveHashes.has(hash)) continue

        const mount = await this.checkMountFn(targetFolder)
        if (!mount.mounted) {
          const warnKey = `${hash}:${mount.mountRoot}`
          if (!this.warnedUnmounted.has(warnKey)) {
            this.warnedUnmounted.add(warnKey)
            this.recordAction(
              "error",
              torrent,
              `Drive "${mount.driveName}" is disconnected — skipped auto-move to ${targetFolder}`,
              this.now()
            )
          }
          continue
        }
        if (mount.mountRoot) {
          this.warnedUnmounted.delete(`${hash}:${mount.mountRoot}`)
        }

        this.activeMoveHashes.add(hash)
        try {
          const result = await this.deps.moveTorrent({
            rqbitUrl,
            authHeader,
            torrentId: torrent.id,
            infoHash: hash,
            targetFolder,
            resumeAfterMove: true,
          })
          if (result.ok) {
            const finalTo = result.toFolder ? path.resolve(result.toFolder) : targetFolder
            const finalFrom = result.fromFolder ? path.resolve(result.fromFolder) : currentFolder
            const moveTime = this.now()
            movedHashes[hash] = finalTo
            movedHashesDelta[hash] = finalTo
            movedInThisTick.add(hash)
            newMoveEvents.unshift({
              id: `mv-${moveTime.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              infoHash: hash,
              torrentName: torrentDisplayName(torrent),
              fromFolder: finalFrom,
              toFolder: finalTo,
              reason: "auto-tag",
              tagName: autoTag.name,
              status: "moved",
              timestamp: moveTime,
            })
            this.recordAction(
              "auto-move",
              torrent,
              `Moved to ${finalTo} (${autoTag.name})`,
              moveTime
            )
          } else {
            this.recordAction(
              "error",
              torrent,
              `Auto-move to ${targetFolder} returned ok=false`,
              this.now()
            )
          }
        } catch (err) {
          this.recordAction(
            "error",
            torrent,
            `Auto-move to ${targetFolder} failed: ${errorMessage(err)}`,
            this.now()
          )
        } finally {
          this.activeMoveHashes.delete(hash)
        }
      }

      // 3. 24/7 seed-limit enforcement.
      const seedNow = this.now()
      for (const torrent of torrents) {
        const hash = torrent.info_hash
        if (!hash || !torrent.stats?.finished) continue
        if (completedAt[hash] == null) {
          completedAt[hash] = seedNow
          completedAtDelta[hash] = seedNow
        }
      }

      for (const torrent of torrents) {
        const hash = torrent.info_hash
        if (!hash || torrent.stats?.state !== "live" || !torrent.stats.finished) continue
        // Skip seed-limit enforcement in the same tick for torrents just auto-moved,
        // because forget + re-add changed their rqbit torrent ID.
        if (movedInThisTick.has(hash)) continue

        const limit = resolveEffectiveSeedLimit(getAssignedTags(hash), seedLimitSettings)
        const verdict = evaluateSeedLimit(torrent, completedAt[hash] ?? null, seedNow, limit)

        if (!verdict.exceeded) {
          if (seedLimitEnforced[hash]) {
            delete seedLimitEnforced[hash]
            seedLimitEnforcedDelta.set(hash, false)
          }
          continue
        }

        if (seedLimitEnforced[hash]) continue

        try {
          const endpoint =
            limit.action === "forget"
              ? `${rqbitUrl}/torrents/${torrent.id}/forget`
              : `${rqbitUrl}/torrents/${torrent.id}/pause`
          const res = await this.fetchWithTimeout(endpoint, {
            method: "POST",
            headers: authHeaders,
          })
          if (!res.ok) {
            this.recordAction(
              "error",
              torrent,
              `Seed-limit ${limit.action} failed (HTTP ${res.status})`,
              this.now()
            )
            continue
          }

          seedLimitEnforced[hash] = true
          seedLimitEnforcedDelta.set(hash, true)
          const reasonDetail =
            verdict.reason === "time"
              ? `seeded ${Math.round(verdict.seededMinutes)}m >= ${limit.maxSeedMinutes}m`
              : `ratio ${verdict.currentRatio.toFixed(2)} >= ${limit.maxRatio}`
          const kind: AutomationActionKind =
            limit.action === "forget" ? "seed-limit-forget" : "seed-limit-pause"
          const verb = limit.action === "forget" ? "Forgot (files kept)" : "Paused"
          this.recordAction(
            kind,
            torrent,
            `${verb}: ${reasonDetail} (${limit.sourceLabel})`,
            this.now()
          )
        } catch (err) {
          this.recordAction(
            "error",
            torrent,
            `Seed-limit ${limit.action} failed: ${errorMessage(err)}`,
            this.now()
          )
        }
      }

      const hasTagDelta = Object.keys(matchedTagsDelta).length > 0
      const hasMoveDelta = Object.keys(movedHashesDelta).length > 0 || newMoveEvents.length > 0
      const hasCompletedAtDelta = Object.keys(completedAtDelta).length > 0
      const hasSeedLimitDelta = seedLimitEnforcedDelta.size > 0

      if (hasTagDelta || hasMoveDelta || hasCompletedAtDelta || hasSeedLimitDelta) {
        const applyDeltas: StateMutator = (latest) => {
          const nextState: Record<string, unknown> = { ...latest }
          let mutated = false

          if (hasTagDelta) {
            const latestTorrentTags = parseTorrentTags(latest.torrentTags)
            let tagsChanged = false
            for (const [hash, ids] of Object.entries(matchedTagsDelta)) {
              const existing = latestTorrentTags[hash]
              if (!existing || existing.length === 0) {
                latestTorrentTags[hash] = [...ids]
                tagsChanged = true
              }
            }
            if (tagsChanged) {
              nextState.torrentTags = latestTorrentTags
              mutated = true
            }
          }

          if (hasMoveDelta) {
            const latestMovedHashes = parseMovedHashes(latest.movedHashes)
            for (const [hash, folder] of Object.entries(movedHashesDelta)) {
              latestMovedHashes[hash] = folder
            }
            const latestMoveHistory = parseMoveHistory(latest.moveHistory)
            const mergedHistory = [...newMoveEvents, ...latestMoveHistory].slice(0, MAX_MOVE_HISTORY)
            nextState.movedHashes = latestMovedHashes
            nextState.moveHistory = mergedHistory
            mutated = true
          }

          if (hasCompletedAtDelta) {
            const latestCompletedAt = parseCompletedAt(latest.completedAt)
            let completedChanged = false
            for (const [hash, ts] of Object.entries(completedAtDelta)) {
              if (latestCompletedAt[hash] == null) {
                latestCompletedAt[hash] = ts
                completedChanged = true
              }
            }
            if (completedChanged) {
              nextState.completedAt = latestCompletedAt
              mutated = true
            }
          }

          if (hasSeedLimitDelta) {
            const latestEnforced = parseSeedLimitEnforced(latest.seedLimitEnforced)
            let enforcedChanged = false
            for (const [hash, flag] of seedLimitEnforcedDelta.entries()) {
              if (flag) {
                if (!latestEnforced[hash]) {
                  latestEnforced[hash] = true
                  enforcedChanged = true
                }
              } else if (latestEnforced[hash]) {
                delete latestEnforced[hash]
                enforcedChanged = true
              }
            }
            if (enforcedChanged) {
              nextState.seedLimitEnforced = latestEnforced
              mutated = true
            }
          }

          return mutated ? nextState : null
        }

        if (this.deps.updateState) {
          await this.deps.updateState(applyDeltas)
        } else if (this.deps.writeState) {
          const latest = (await this.deps.readState()) ?? rawState
          const next = applyDeltas(latest)
          if (next) {
            await this.deps.writeState(next)
          }
        }
      }
    } catch (err) {
      this.lastError = errorMessage(err)
    } finally {
      this.lastTickAt = new Date(tickNow).toISOString()
    }
  }
}
