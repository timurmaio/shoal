import type { Dirent } from "node:fs"
import fs from "node:fs/promises"
import type { IncomingMessage, ServerResponse } from "node:http"
import os from "node:os"
import path from "node:path"
import type { ShoalAutomationEngine } from "./automation.ts"
import {
  listNetworkInterfaces,
  rqbitUrlFromConfig,
  saveServerConfig,
  validateServerConfigPatch,
} from "./config.ts"
import { assertDriveMounted, checkMountAvailability, DriveNotMountedError } from "./drives.ts"
import { getLaunchAgentStatus } from "./service.ts"
import type { RqbitSupervisor } from "./supervisor.ts"

export interface ShoalRuntimeContext {
  dataDir?: string
  defaultRqbitUrl?: string
  supervisor?: RqbitSupervisor
  automation?: ShoalAutomationEngine
}

let runtimeCtx: ShoalRuntimeContext = {}

function getDataDir(): string {
  return runtimeCtx.dataDir || process.env.SHOAL_DATA_DIR || process.cwd()
}

function getStateFilePath(): string {
  return path.resolve(getDataDir(), ".shoal-state.json")
}

function getWatchFilePath(): string {
  return path.resolve(getDataDir(), ".shoal-watch.json")
}

function getDefaultRqbitUrl(): string {
  return runtimeCtx.defaultRqbitUrl || process.env.SHOAL_RQBIT_URL || "http://127.0.0.1:3030"
}

export function setShoalRuntimeContext(ctx: ShoalRuntimeContext): void {
  const prevWatchPath = getWatchFilePath()
  runtimeCtx = { ...ctx }
  const nextWatchPath = getWatchFilePath()
  if (prevWatchPath !== nextWatchPath) {
    watchReady = loadWatchState()
  }
}

export async function readShoalState(): Promise<Record<string, unknown> | null> {
  try {
    const raw = await fs.readFile(getStateFilePath(), "utf8")
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

async function writeFileAtomic(filePath: string, content: string | Buffer): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`
  await fs.writeFile(tmpPath, content)
  await fs.rename(tmpPath, filePath)
}

let stateWriteChain: Promise<void> = Promise.resolve()

function enqueueStateWrite(content: string | Buffer): Promise<void> {
  const next = stateWriteChain
    .catch(() => {})
    .then(() => writeFileAtomic(getStateFilePath(), content))
  stateWriteChain = next
  return next
}

export async function writeShoalState(state: Record<string, unknown>): Promise<void> {
  await enqueueStateWrite(`${JSON.stringify(state, null, 2)}\n`)
}

const inFlightMoves = new Map<string, Promise<Awaited<ReturnType<typeof executeMoveTorrent>>>>()

interface MoveRequestBody {
  rqbitUrl?: string
  authHeader?: string
  torrentId: number
  infoHash: string
  targetFolder: string
  resumeAfterMove?: boolean
}

function normalizeBaseUrl(raw?: string | null): string {
  const fallback = getDefaultRqbitUrl()
  const value = (raw || fallback).trim().replace(/\/+$/, "")
  return value || fallback
}

async function readBodyBuffer(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks)
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.end(JSON.stringify(payload))
}

async function moveEntrySafely(src: string, dest: string) {
  await fs.mkdir(path.dirname(dest), { recursive: true })
  try {
    await fs.rename(src, dest)
  } catch (err: unknown) {
    // Cross-device moves return EXDEV; fall back to copy + remove.
    const code = (err as { code?: string })?.code
    if (code !== "EXDEV") throw err
    await fs.cp(src, dest, { recursive: true, force: true })
    await fs.rm(src, { recursive: true, force: true })
  }
}

export async function handleMoveTorrent(body: MoveRequestBody) {
  const key = (body.infoHash || String(body.torrentId)).toLowerCase()
  const existing = inFlightMoves.get(key)
  if (existing) return existing

  const task = executeMoveTorrent(body).finally(() => {
    inFlightMoves.delete(key)
  })
  inFlightMoves.set(key, task)
  return task
}

async function executeMoveTorrent(body: MoveRequestBody) {
  const rqbitBase = normalizeBaseUrl(body.rqbitUrl)
  const targetFolder = path.resolve(body.targetFolder.trim())
  await assertDriveMounted(targetFolder)
  const authHeaders: Record<string, string> = body.authHeader
    ? { Authorization: body.authHeader }
    : {}

  const detailsRes = await fetch(`${rqbitBase}/torrents/${body.torrentId}`, {
    headers: authHeaders,
  })
  if (!detailsRes.ok) {
    throw new Error(`Could not inspect torrent #${body.torrentId} (${detailsRes.status})`)
  }
  const details = (await detailsRes.json()) as {
    name?: string | null
    info_hash: string
    output_folder: string
    files?: Array<{ name: string; components?: string[]; included?: boolean; attributes?: { padding?: boolean } }>
  }

  const sourceFolder = path.resolve(details.output_folder)
  if (sourceFolder === targetFolder) {
    return {
      ok: true,
      movedCount: 0,
      fromFolder: sourceFolder,
      toFolder: targetFolder,
      newId: body.torrentId,
      preservedMetadata: false,
    }
  }

  // Fetch original .torrent metadata before forgetting so private trackers & passkeys are preserved.
  let torrentBytes: Uint8Array | null = null
  try {
    const metaRes = await fetch(`${rqbitBase}/torrents/${body.torrentId}/metadata`, {
      headers: authHeaders,
    })
    if (metaRes.ok) {
      torrentBytes = new Uint8Array(await metaRes.arrayBuffer())
    }
  } catch {
    torrentBytes = null
  }

  const topEntries = new Set<string>()
  for (const file of details.files ?? []) {
    if (file.attributes?.padding) continue
    const first = file.components?.[0] || file.name.split(/[\\/]/)[0]
    if (first) topEntries.add(first)
  }
  if (topEntries.size === 0 && details.name) {
    topEntries.add(details.name)
  }

  const includedIndices = (details.files ?? [])
    .map((f, idx) => (!f.attributes?.padding && f.included ? idx : -1))
    .filter((idx) => idx >= 0)
  const nonPaddingCount = (details.files ?? []).filter((f) => !f.attributes?.padding).length

  await fetch(`${rqbitBase}/torrents/${body.torrentId}/pause`, {
    method: "POST",
    headers: authHeaders,
  }).catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, 250))

  const forgetRes = await fetch(`${rqbitBase}/torrents/${body.torrentId}/forget`, {
    method: "POST",
    headers: authHeaders,
  })
  if (!forgetRes.ok) {
    throw new Error(`rqbit refused to forget torrent #${body.torrentId} (${forgetRes.status})`)
  }

  await fs.mkdir(targetFolder, { recursive: true })
  let movedCount = 0
  for (const entry of topEntries) {
    const srcPath = path.join(sourceFolder, entry)
    const destPath = path.join(targetFolder, entry)
    try {
      await fs.access(srcPath)
      await moveEntrySafely(srcPath, destPath)
      movedCount++
    } catch (err: unknown) {
      if ((err as { code?: string })?.code !== "ENOENT") {
        throw err
      }
    }
  }

  const addParams = new URLSearchParams({
    // Files are already moved into targetFolder; rqbit requires overwrite=true to
    // re-attach & checksum-verify existing files on disk instead of failing with "file exists".
    overwrite: "true",
    output_folder: targetFolder,
  })
  if (body.resumeAfterMove === false) {
    addParams.set("paused", "true")
  }
  if (includedIndices.length > 0 && includedIndices.length < nonPaddingCount) {
    addParams.set("only_files", includedIndices.join(","))
  }

  let readdRes: Response
  if (torrentBytes && torrentBytes.byteLength > 0) {
    readdRes = await fetch(`${rqbitBase}/torrents?${addParams.toString()}`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": "application/x-bittorrent",
      },
      body: torrentBytes,
    })
  } else {
    const hash = details.info_hash || body.infoHash
    const dn = details.name ? `&dn=${encodeURIComponent(details.name)}` : ""
    const magnet = `magnet:?xt=urn:btih:${hash}${dn}`
    addParams.set("is_url", "true")
    readdRes = await fetch(`${rqbitBase}/torrents?${addParams.toString()}`, {
      method: "POST",
      headers: authHeaders,
      body: magnet,
    })
  }

  if (!readdRes.ok) {
    const errText = await readdRes.text().catch(() => "")
    throw new Error(
      `Files moved to ${targetFolder}, but rqbit failed to re-add torrent (${readdRes.status}): ${errText || readdRes.statusText}`
    )
  }

  const added = (await readdRes.json()) as { id?: number | null }
  const newId = added.id ?? null

  return {
    ok: true,
    movedCount,
    fromFolder: sourceFolder,
    toFolder: targetFolder,
    newId,
    preservedMetadata: Boolean(torrentBytes && torrentBytes.byteLength > 0),
  }
}

const MAX_RECENT_IMPORTS = 20
const MIN_POLL_SECONDS = 5
const MAX_POLL_SECONDS = 24 * 60 * 60

interface DiskUsagePayload {
  ok: true
  path: string
  totalBytes: number
  freeBytes: number
  availableBytes: number
  usedPercent: number
  mounted: boolean
  mountRoot: string | null
  driveName: string | null
}

interface FolderPlace {
  name: string
  path: string
  kind: "drive" | "folder"
}

interface FolderListPayload {
  ok: true
  currentPath: string
  parentPath: string | null
  directories: Array<{ name: string; path: string }>
  places: FolderPlace[]
  disk: DiskUsagePayload
}

interface WatchFolderConfig {
  enabled: boolean
  folder: string
  pollSeconds: number
  deleteAfterAdd: boolean
  tagBySubfolder: boolean
  rqbitUrl?: string
  authHeader?: string
}

interface WatchImportRecord {
  filename: string
  tagName?: string
  addedAt: string
  status: "added" | "error"
  message?: string
}

interface StoredTag {
  id: string
  name: string
}

const DEFAULT_WATCH_CONFIG: WatchFolderConfig = {
  enabled: false,
  folder: "",
  pollSeconds: 30,
  deleteAfterAdd: false,
  tagBySubfolder: true,
}

let watchConfig: WatchFolderConfig = { ...DEFAULT_WATCH_CONFIG }
let recentImports: WatchImportRecord[] = []
let watchTimer: ReturnType<typeof setInterval> | null = null
let activeScan: Promise<number> | null = null
let persistChain: Promise<void> = Promise.resolve()

function requestPathname(raw: string): string {
  const query = raw.indexOf("?")
  return query === -1 ? raw : raw.slice(0, query)
}

function requestSearchParams(raw: string): URLSearchParams {
  const query = raw.indexOf("?")
  return new URLSearchParams(query === -1 ? "" : raw.slice(query + 1))
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function assertNoNullByte(input: string) {
  if (input.includes("\0")) {
    throw new Error("Invalid path")
  }
}

function assertFolderName(name: string): string {
  const trimmed = name.trim()
  if (
    !trimmed ||
    trimmed === "." ||
    trimmed === ".." ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    trimmed.includes("\0")
  ) {
    throw new Error("Folder name cannot contain / or ..")
  }
  return trimmed
}

async function nearestExistingDirectory(start: string): Promise<string> {
  let current = path.resolve(start)
  for (let i = 0; i < 64; i++) {
    try {
      const stat = await fs.stat(current)
      if (stat.isDirectory()) return current
    } catch (err: unknown) {
      const code = (err as { code?: string }).code
      if (code !== "ENOENT" && code !== "ENOTDIR") throw err
    }
    const parent = path.dirname(current)
    if (parent === current) {
      throw new Error(`No existing directory for ${start}`)
    }
    current = parent
  }
  throw new Error(`No existing directory for ${start}`)
}

async function readDiskUsage(requestedPath: string): Promise<DiskUsagePayload> {
  assertNoNullByte(requestedPath)
  const resolved = path.resolve(requestedPath)
  const mount = await checkMountAvailability(resolved)
  if (!mount.mounted) {
    return {
      ok: true,
      path: resolved,
      totalBytes: 0,
      freeBytes: 0,
      availableBytes: 0,
      usedPercent: 0,
      mounted: false,
      mountRoot: mount.mountRoot,
      driveName: mount.driveName,
    }
  }
  const existing = await nearestExistingDirectory(resolved)
  const stats = await fs.statfs(existing)
  const blockSize = Number(stats.bsize) || 1
  const totalBytes = Number(stats.blocks) * blockSize
  const freeBytes = Number(stats.bfree) * blockSize
  const availableBytes = Number(stats.bavail) * blockSize
  const rawUsed = totalBytes > 0 ? ((totalBytes - freeBytes) / totalBytes) * 100 : 0
  const usedPercent = Math.max(0, Math.min(100, Math.round(rawUsed * 10) / 10))
  return {
    ok: true,
    path: resolved,
    totalBytes,
    freeBytes,
    availableBytes,
    usedPercent,
    mounted: true,
    mountRoot: mount.mountRoot,
    driveName: mount.driveName,
  }
}

async function isDirectoryEntry(
  entry: { isDirectory: () => boolean; isSymbolicLink: () => boolean },
  fullPath: string
): Promise<boolean> {
  if (entry.isDirectory()) return true
  if (!entry.isSymbolicLink()) return false
  try {
    const stat = await fs.stat(fullPath)
    return stat.isDirectory()
  } catch {
    return false
  }
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })
}

const IGNORED_MACOS_VOLUMES = new Set([
  "Recovery",
  "Preboot",
  "VM",
  "Update",
  "com.apple.TimeMachine.localsnapshots",
])

async function listQuickPlaces(): Promise<FolderPlace[]> {
  const places: FolderPlace[] = []
  const seen = new Set<string>()

  const pushPlace = (name: string, targetPath: string, kind: "drive" | "folder") => {
    const resolved = path.resolve(targetPath)
    if (seen.has(resolved)) return
    seen.add(resolved)
    places.push({ name, path: resolved, kind })
  }

  // Detect external / mounted drives first so macOS /Volumes/* (e.g. WD_BLACK) are 1 click away.
  if (process.platform === "darwin") {
    try {
      const volEntries = await fs.readdir("/Volumes", { withFileTypes: true })
      const drives: Array<{ name: string; path: string }> = []
      for (const entry of volEntries) {
        if (!entry.name || entry.name.startsWith(".") || IGNORED_MACOS_VOLUMES.has(entry.name)) {
          continue
        }
        const full = path.join("/Volumes", entry.name)
        try {
          const real = await fs.realpath(full)
          if (real === "/") continue // Skip Macintosh HD symlink to root
          const stat = await fs.stat(full)
          if (stat.isDirectory()) {
            drives.push({ name: entry.name, path: full })
          }
        } catch {
          // Skip unreadable or disconnected volume mountpoints
        }
      }
      drives.sort((a, b) => compareNames(a.name, b.name))
      for (const drive of drives) {
        pushPlace(drive.name, drive.path, "drive")
      }
    } catch {
      // Ignore if /Volumes is unavailable
    }
  } else if (process.platform === "linux") {
    for (const mountRoot of ["/mnt", "/media"]) {
      try {
        const entries = await fs.readdir(mountRoot, { withFileTypes: true })
        for (const entry of entries) {
          if (!entry.name || entry.name.startsWith(".")) continue
          const full = path.join(mountRoot, entry.name)
          if (await isDirectoryEntry(entry, full)) {
            pushPlace(entry.name, full, "drive")
          }
        }
      } catch {
        // Ignore missing mount root
      }
    }
  }

  const configuredDownloadDir = runtimeCtx.supervisor?.getConfig().downloadDir
  if (configuredDownloadDir) {
    try {
      const stat = await fs.stat(configuredDownloadDir)
      if (stat.isDirectory()) {
        pushPlace(path.basename(configuredDownloadDir) || "Downloads", configuredDownloadDir, "folder")
      }
    } catch {
      // Ignore if configured folder doesn't exist yet
    }
  }

  const home = os.homedir()
  const downloads = path.join(home, "Downloads")
  try {
    const stat = await fs.stat(downloads)
    if (stat.isDirectory()) pushPlace("Downloads", downloads, "folder")
  } catch {
    // Ignore
  }
  pushPlace("Home", home, "folder")

  return places
}

async function listFolders(rawPath?: string | null): Promise<FolderListPayload> {
  const requested = rawPath?.trim() ? rawPath.trim() : os.homedir()
  assertNoNullByte(requested)
  const currentPath = await nearestExistingDirectory(path.resolve(requested))
  const [disk, entries, places] = await Promise.all([
    readDiskUsage(currentPath),
    fs.readdir(currentPath, { withFileTypes: true }),
    listQuickPlaces(),
  ])
  const directories: Array<{ name: string; path: string }> = []
  for (const entry of entries) {
    if (!entry.name || entry.name.startsWith(".")) continue
    const childPath = path.join(currentPath, entry.name)
    if (await isDirectoryEntry(entry, childPath)) {
      directories.push({ name: entry.name, path: childPath })
    }
  }
  directories.sort((a, b) => compareNames(a.name, b.name))
  const parent = path.dirname(currentPath)
  return {
    ok: true,
    currentPath,
    parentPath: parent === currentPath ? null : parent,
    directories,
    places,
    disk: { ...disk, path: currentPath },
  }
}

async function createFolder(parentPath: string, name: string): Promise<{ ok: true; path: string }> {
  assertNoNullByte(parentPath)
  const folderName = assertFolderName(name)
  const parent = path.resolve(parentPath)
  await assertDriveMounted(parent)
  const parentStat = await fs.stat(parent).catch((err: unknown) => {
    const code = (err as { code?: string }).code
    if (code === "ENOENT") {
      throw new Error("Parent folder does not exist")
    }
    throw err
  })
  if (!parentStat.isDirectory()) {
    throw new Error("Parent folder does not exist")
  }
  const created = path.join(parent, folderName)
  try {
    await fs.mkdir(created)
  } catch (err: unknown) {
    const code = (err as { code?: string }).code
    if (code === "EEXIST") throw new Error("Folder already exists")
    throw err
  }
  return { ok: true, path: created }
}

function clipMessage(message: string): string {
  const trimmed = message.replace(/\s+/g, " ").trim()
  if (trimmed.length <= 300) return trimmed
  return `${trimmed.slice(0, 297)}...`
}

function pushImport(record: WatchImportRecord) {
  const latest = recentImports[0]
  if (
    latest &&
    latest.status === "error" &&
    record.status === "error" &&
    latest.filename === record.filename &&
    latest.message === record.message
  ) {
    latest.addedAt = record.addedAt
    return
  }
  recentImports.unshift(record)
  if (recentImports.length > MAX_RECENT_IMPORTS) {
    recentImports.length = MAX_RECENT_IMPORTS
  }
}

function persistWatchState(): Promise<void> {
  const watchFile = getWatchFilePath()
  const run = persistChain.catch(() => undefined).then(async () => {
    const payload = `${JSON.stringify({ config: watchConfig, recentImports }, null, 2)}\n`
    await writeFileAtomic(watchFile, payload)
  })
  persistChain = run
  return run
}

function restartWatchTimer() {
  if (watchTimer) {
    clearInterval(watchTimer)
    watchTimer = null
  }
  if (!watchConfig.enabled || !watchConfig.folder.trim()) return
  const timer = setInterval(() => {
    void runWatchScan()
  }, watchConfig.pollSeconds * 1000)
  if (typeof timer === "object" && timer !== null && "unref" in timer) {
    ;(timer as { unref: () => void }).unref()
  }
  watchTimer = timer
}

function coerceWatchConfig(input: unknown): WatchFolderConfig | null {
  if (!input || typeof input !== "object") return null
  const body = input as Record<string, unknown>
  if (typeof body.enabled !== "boolean" || typeof body.folder !== "string") return null
  const pollRaw = typeof body.pollSeconds === "number" ? body.pollSeconds : 30
  const pollSeconds = Math.min(
    MAX_POLL_SECONDS,
    Math.max(MIN_POLL_SECONDS, Math.round(Number.isFinite(pollRaw) ? pollRaw : 30))
  )
  const config: WatchFolderConfig = {
    enabled: body.enabled && body.folder.trim().length > 0,
    folder: body.folder.trim(),
    pollSeconds,
    deleteAfterAdd: body.deleteAfterAdd === true,
    tagBySubfolder: body.tagBySubfolder !== false,
  }
  if (typeof body.rqbitUrl === "string" && body.rqbitUrl.trim()) {
    config.rqbitUrl = body.rqbitUrl.trim()
  }
  if (typeof body.authHeader === "string" && body.authHeader.trim()) {
    config.authHeader = body.authHeader
  }
  return config
}

function parseWatchConfig(input: unknown): WatchFolderConfig {
  if (!input || typeof input !== "object") {
    throw new Error("Config must be an object")
  }
  const body = input as Record<string, unknown>
  if (typeof body.enabled !== "boolean") throw new Error("enabled must be a boolean")
  if (typeof body.folder !== "string") throw new Error("folder must be a string")
  if (typeof body.pollSeconds !== "number" || !Number.isFinite(body.pollSeconds)) {
    throw new Error("pollSeconds must be a number")
  }
  const pollSeconds = Math.round(body.pollSeconds)
  if (pollSeconds < MIN_POLL_SECONDS || pollSeconds > MAX_POLL_SECONDS) {
    throw new Error(`pollSeconds must be between ${MIN_POLL_SECONDS} and ${MAX_POLL_SECONDS}`)
  }
  if (typeof body.deleteAfterAdd !== "boolean") throw new Error("deleteAfterAdd must be a boolean")
  if (typeof body.tagBySubfolder !== "boolean") throw new Error("tagBySubfolder must be a boolean")
  const folder = body.folder.trim()
  assertNoNullByte(folder)
  if (body.enabled && !folder) throw new Error("folder is required when watch is enabled")
  const config: WatchFolderConfig = {
    enabled: body.enabled,
    folder,
    pollSeconds,
    deleteAfterAdd: body.deleteAfterAdd,
    tagBySubfolder: body.tagBySubfolder,
  }
  if (body.rqbitUrl !== undefined) {
    if (typeof body.rqbitUrl !== "string") throw new Error("rqbitUrl must be a string")
    if (body.rqbitUrl.trim()) config.rqbitUrl = body.rqbitUrl.trim()
  }
  if (body.authHeader !== undefined) {
    if (typeof body.authHeader !== "string") throw new Error("authHeader must be a string")
    if (body.authHeader.trim()) config.authHeader = body.authHeader
  }
  return config
}

function normalizeImportRecord(input: unknown): WatchImportRecord | null {
  if (!input || typeof input !== "object") return null
  const record = input as Record<string, unknown>
  if (typeof record.filename !== "string" || !record.filename) return null
  if (record.status !== "added" && record.status !== "error") return null
  let addedAt: string | null = null
  if (typeof record.addedAt === "string" && record.addedAt) addedAt = record.addedAt
  if (typeof record.addedAt === "number" && Number.isFinite(record.addedAt)) {
    addedAt = new Date(record.addedAt).toISOString()
  }
  if (!addedAt) return null
  const normalized: WatchImportRecord = {
    filename: record.filename,
    addedAt,
    status: record.status,
  }
  if (typeof record.tagName === "string" && record.tagName) normalized.tagName = record.tagName
  if (typeof record.message === "string" && record.message) normalized.message = clipMessage(record.message)
  return normalized
}

async function loadWatchState() {
  try {
    const raw = await fs.readFile(getWatchFilePath(), "utf8")
    const parsed = JSON.parse(raw) as unknown
    let configInput: unknown = parsed
    let importsInput: unknown = []
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "config" in parsed) {
      const wrapped = parsed as { config?: unknown; recentImports?: unknown }
      configInput = wrapped.config
      importsInput = wrapped.recentImports
    }
    const loaded = coerceWatchConfig(configInput)
    if (loaded) watchConfig = loaded
    if (Array.isArray(importsInput)) {
      recentImports = importsInput
        .map((item) => normalizeImportRecord(item))
        .filter((item): item is WatchImportRecord => item !== null)
        .slice(0, MAX_RECENT_IMPORTS)
    }
  } catch {
    watchConfig = { ...DEFAULT_WATCH_CONFIG }
    recentImports = []
  }
  restartWatchTimer()
}

let watchReady = loadWatchState()

async function readTagCatalog(): Promise<StoredTag[]> {
  try {
    const parsed = (await readShoalState()) as { tags?: StoredTag[] } | null
    if (!parsed || !Array.isArray(parsed.tags)) return []
    return parsed.tags.filter(
      (tag) => tag && typeof tag.id === "string" && typeof tag.name === "string"
    )
  } catch {
    return []
  }
}

function matchTag(tags: StoredTag[], folderName: string): StoredTag | undefined {
  const needle = folderName.trim().toLowerCase()
  return tags.find((tag) => tag.name.trim().toLowerCase() === needle)
}

async function assignTorrentTag(infoHash: string, tagId: string) {
  const parsed = await readShoalState()
  const state: Record<string, unknown> = parsed
    ? { ...parsed }
    : { tags: [], torrentTags: {}, moveHistory: [], movedHashes: {} }
  const torrentTags: Record<string, string[]> = {}
  const rawTags = state.torrentTags
  if (rawTags && typeof rawTags === "object" && !Array.isArray(rawTags)) {
    for (const [hash, ids] of Object.entries(rawTags as Record<string, unknown>)) {
      if (!Array.isArray(ids)) continue
      torrentTags[hash] = ids.filter((id): id is string => typeof id === "string")
    }
  }
  const key = infoHash.toLowerCase()
  const existing = torrentTags[key] ?? []
  if (!existing.includes(tagId)) torrentTags[key] = [...existing, tagId]
  state.torrentTags = torrentTags
  await writeShoalState(state)
}

function extractInfoHash(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null
  const body = payload as { info_hash?: unknown; details?: { info_hash?: unknown } }
  const hash = body.details?.info_hash ?? body.info_hash
  return typeof hash === "string" && hash.trim() ? hash.trim().toLowerCase() : null
}

async function collectTorrentFiles(dir: string): Promise<string[]> {
  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const files: string[] = []
  for (const entry of entries) {
    if (!entry.name || entry.name.startsWith(".")) continue
    if (!entry.name.toLowerCase().endsWith(".torrent")) continue
    const fullPath = path.join(dir, entry.name)
    try {
      const stat = await fs.stat(fullPath)
      if (stat.isFile() && stat.size > 0) files.push(fullPath)
    } catch {
      // Unreadable files are skipped; the scan continues.
    }
  }
  files.sort((a, b) => compareNames(path.basename(a), path.basename(b)))
  return files
}

async function retireTorrentFile(filePath: string, deleteAfterAdd: boolean) {
  if (deleteAfterAdd) {
    await fs.unlink(filePath)
    return
  }
  const dest = `${filePath}.added`
  try {
    await fs.rename(filePath, dest)
  } catch (err: unknown) {
    if ((err as { code?: string }).code !== "EEXIST") throw err
    await fs.rm(dest, { force: true })
    await fs.rename(filePath, dest)
  }
}

async function importTorrentFile(
  root: string,
  filePath: string,
  config: WatchFolderConfig,
  tag: StoredTag | undefined
) {
  const filename = path.relative(root, filePath).split(path.sep).join("/")
  const addedAt = new Date().toISOString()
  try {
    const bytes = await fs.readFile(filePath)
    const headers: Record<string, string> = {
      "Content-Type": "application/x-bittorrent",
    }
    if (config.authHeader) headers.Authorization = config.authHeader
    const response = await fetch(
      `${normalizeBaseUrl(config.rqbitUrl)}/torrents?is_url=false&overwrite=true`,
      {
        method: "POST",
        headers,
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(30_000),
      }
    )
    const text = await response.text()
    if (!response.ok) {
      pushImport({
        filename,
        ...(tag ? { tagName: tag.name } : {}),
        addedAt,
        status: "error",
        message: clipMessage(text || `HTTP ${response.status}`),
      })
      return false
    }
    let infoHash: string | null = null
    if (text) {
      try {
        infoHash = extractInfoHash(JSON.parse(text) as unknown)
      } catch {
        infoHash = null
      }
    }
    let message: string | undefined
    if (tag && infoHash) {
      try {
        await assignTorrentTag(infoHash, tag.id)
      } catch (err: unknown) {
        message = clipMessage(`Added, but tag assignment failed: ${errorMessage(err)}`)
      }
    } else if (tag && !infoHash) {
      message = "Added, but rqbit did not return an info hash"
    }
    try {
      await retireTorrentFile(filePath, config.deleteAfterAdd)
    } catch (err: unknown) {
      const retireMessage = clipMessage(`Added, but the source file could not be retired: ${errorMessage(err)}`)
      message = message ? `${message} ${retireMessage}` : retireMessage
    }
    pushImport({
      filename,
      ...(tag ? { tagName: tag.name } : {}),
      addedAt,
      status: "added",
      ...(message ? { message } : {}),
    })
    return true
  } catch (err: unknown) {
    pushImport({
      filename,
      ...(tag ? { tagName: tag.name } : {}),
      addedAt,
      status: "error",
      message: clipMessage(errorMessage(err)),
    })
    return false
  }
}

async function scanWatchFolder(): Promise<number> {
  if (!watchConfig.enabled || !watchConfig.folder.trim()) return 0
  const config: WatchFolderConfig = { ...watchConfig }
  const root = path.resolve(config.folder)
  let importedCount = 0
  let changed = false
  const before = recentImports.length
  try {
    let rootStat: Awaited<ReturnType<typeof fs.stat>>
    try {
      rootStat = await fs.stat(root)
    } catch (err: unknown) {
      pushImport({
        filename: config.folder,
        addedAt: new Date().toISOString(),
        status: "error",
        message: clipMessage(
          (err as { code?: string }).code === "ENOENT"
            ? "Watch folder does not exist"
            : errorMessage(err)
        ),
      })
      changed = true
      return 0
    }
    if (!rootStat.isDirectory()) {
      pushImport({
        filename: config.folder,
        addedAt: new Date().toISOString(),
        status: "error",
        message: "Watch folder is not a directory",
      })
      changed = true
      return 0
    }

    const tags = config.tagBySubfolder ? await readTagCatalog() : []
    for (const filePath of await collectTorrentFiles(root)) {
      if (await importTorrentFile(root, filePath, config, undefined)) importedCount++
      changed = true
    }

    let entries: Dirent[] = []
    try {
      entries = await fs.readdir(root, { withFileTypes: true })
    } catch {
      entries = []
    }
    const children: Array<{ name: string; path: string }> = []
    for (const entry of entries) {
      if (!entry.name || entry.name.startsWith(".")) continue
      const childPath = path.join(root, entry.name)
      if (await isDirectoryEntry(entry, childPath)) {
        children.push({ name: entry.name, path: childPath })
      }
    }
    children.sort((a, b) => compareNames(a.name, b.name))
    for (const child of children) {
      const tag = config.tagBySubfolder ? matchTag(tags, child.name) : undefined
      for (const filePath of await collectTorrentFiles(child.path)) {
        if (await importTorrentFile(root, filePath, config, tag)) importedCount++
        changed = true
      }
    }
  } catch (err: unknown) {
    pushImport({
      filename: config.folder,
      addedAt: new Date().toISOString(),
      status: "error",
      message: clipMessage(errorMessage(err)),
    })
    changed = true
  } finally {
    if (changed || recentImports.length !== before) {
      try {
        await persistWatchState()
      } catch {
        // A failed history write must not take down the scan.
      }
    }
  }
  return importedCount
}

function runWatchScan(): Promise<number> {
  if (activeScan) return activeScan
  activeScan = scanWatchFolder()
    .catch(() => 0)
    .finally(() => {
      activeScan = null
    })
  return activeScan
}

function watchStatusPayload() {
  const { authHeader: _redacted, ...safeConfig } = watchConfig
  return {
    config: safeConfig,
    recentImports,
  }
}

async function buildEngineStatusPayload(supervisor: RqbitSupervisor) {
  return {
    ok: true,
    ...supervisor.getStatus(),
    config: supervisor.getConfig(),
    interfaces: listNetworkInterfaces(),
    launchAgent: await getLaunchAgentStatus(),
  }
}

export async function handleShoalApiRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const url = req.url || "/"
  const pathname = requestPathname(url)

  if (pathname === "/api/shoal/health" && req.method === "GET") {
    sendJson(res, 200, {
      ok: true,
      canMoveFiles: true,
      defaultRqbitUrl: getDefaultRqbitUrl(),
      defaultDownloadDir: runtimeCtx.supervisor?.getConfig().downloadDir,
      managedRqbit: Boolean(runtimeCtx.supervisor?.getConfig().managedRqbit),
    })
    return true
  }

  if (pathname === "/api/shoal/engine") {
    if (req.method !== "GET") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    if (!runtimeCtx.supervisor) {
      sendJson(res, 404, {
        ok: false,
        error: "Managed engine is only available when running the Shoal server.",
      })
      return true
    }
    sendJson(res, 200, await buildEngineStatusPayload(runtimeCtx.supervisor))
    return true
  }

  if (pathname === "/api/shoal/engine/config") {
    if (req.method !== "PUT") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    const supervisor = runtimeCtx.supervisor
    if (!supervisor) {
      sendJson(res, 404, {
        ok: false,
        error: "Managed engine is only available when running the Shoal server.",
      })
      return true
    }
    try {
      const raw = await readBodyBuffer(req)
      const body = JSON.parse(raw.toString("utf8")) as unknown
      const validated = validateServerConfigPatch(body)
      if (!validated.ok) {
        sendJson(res, 400, { ok: false, error: validated.error })
        return true
      }
      const nextConfig = { ...supervisor.getConfig(), ...validated.patch }
      await saveServerConfig(nextConfig, nextConfig.dataDir)
      runtimeCtx.defaultRqbitUrl = rqbitUrlFromConfig(nextConfig)
      await supervisor.restart(nextConfig)
      sendJson(res, 200, await buildEngineStatusPayload(supervisor))
    } catch (err) {
      const status = err instanceof SyntaxError ? 400 : 500
      sendJson(res, status, { ok: false, error: errorMessage(err) })
    }
    return true
  }

  if (pathname === "/api/shoal/engine/restart") {
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    const supervisor = runtimeCtx.supervisor
    if (!supervisor) {
      sendJson(res, 404, {
        ok: false,
        error: "Managed engine is only available when running the Shoal server.",
      })
      return true
    }
    try {
      await supervisor.restart()
      sendJson(res, 200, await buildEngineStatusPayload(supervisor))
    } catch (err) {
      sendJson(res, 500, { ok: false, error: errorMessage(err) })
    }
    return true
  }

  if (pathname === "/api/shoal/automation") {
    if (req.method !== "GET") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    if (!runtimeCtx.automation) {
      sendJson(res, 404, {
        ok: false,
        error: "Server automation is only available when running the Shoal server.",
      })
      return true
    }
    sendJson(res, 200, { ok: true, ...runtimeCtx.automation.getStatus() })
    return true
  }

  if (pathname === "/api/shoal/state") {
    if (req.method === "GET") {
      try {
        const raw = await fs.readFile(getStateFilePath(), "utf8")
        res.statusCode = 200
        res.setHeader("Content-Type", "application/json; charset=utf-8")
        res.end(raw)
      } catch {
        sendJson(res, 200, null)
      }
      return true
    }
    if (req.method === "PUT") {
      try {
        const raw = await readBodyBuffer(req)
        JSON.parse(raw.toString("utf8"))
        await enqueueStateWrite(raw)
        sendJson(res, 200, { ok: true })
      } catch (err) {
        sendJson(res, 400, { ok: false, error: String(err) })
      }
      return true
    }
  }

  if (pathname === "/api/shoal/move" && req.method === "POST") {
    try {
      const raw = await readBodyBuffer(req)
      const body = JSON.parse(raw.toString("utf8")) as MoveRequestBody
      if (!body.targetFolder || typeof body.torrentId !== "number") {
        sendJson(res, 400, { ok: false, error: "torrentId and targetFolder are required" })
        return true
      }
      const result = await handleMoveTorrent(body)
      sendJson(res, 200, result)
    } catch (err) {
      const status = err instanceof DriveNotMountedError ? 400 : 500
      sendJson(res, status, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      })
    }
    return true
  }

  if (pathname === "/api/shoal/disk") {
    if (req.method !== "GET") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    try {
      const requested = requestSearchParams(url).get("path")
      if (!requested?.trim()) {
        sendJson(res, 400, { ok: false, error: "path is required" })
        return true
      }
      sendJson(res, 200, await readDiskUsage(requested))
    } catch (err) {
      const message = errorMessage(err)
      sendJson(res, message === "Invalid path" ? 400 : 500, { ok: false, error: message })
    }
    return true
  }

  if (pathname === "/api/shoal/fs/list") {
    if (req.method !== "GET") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    try {
      sendJson(res, 200, await listFolders(requestSearchParams(url).get("path")))
    } catch (err) {
      const message = errorMessage(err)
      sendJson(res, message === "Invalid path" ? 400 : 500, { ok: false, error: message })
    }
    return true
  }

  if (pathname === "/api/shoal/fs/mkdir") {
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    try {
      const raw = await readBodyBuffer(req)
      const body = JSON.parse(raw.toString("utf8")) as { parentPath?: unknown; name?: unknown }
      if (typeof body.parentPath !== "string" || typeof body.name !== "string") {
        sendJson(res, 400, { ok: false, error: "parentPath and name are required" })
        return true
      }
      sendJson(res, 200, await createFolder(body.parentPath, body.name))
    } catch (err) {
      const message = errorMessage(err)
      const status =
        message === "Folder already exists"
          ? 409
          : err instanceof SyntaxError ||
              err instanceof DriveNotMountedError ||
              message === "Invalid path" ||
              message === "Parent folder does not exist" ||
              message.startsWith("Folder name")
            ? 400
            : 500
      sendJson(res, status, { ok: false, error: message })
    }
    return true
  }

  if (pathname === "/api/shoal/watch") {
    await watchReady
    if (req.method === "GET") {
      sendJson(res, 200, watchStatusPayload())
      return true
    }
    if (req.method === "PUT") {
      try {
        const raw = await readBodyBuffer(req)
        watchConfig = parseWatchConfig(JSON.parse(raw.toString("utf8")) as unknown)
        await persistWatchState()
        restartWatchTimer()
        sendJson(res, 200, { ok: true, ...watchStatusPayload() })
      } catch (err) {
        const message = errorMessage(err)
        const status =
          err instanceof SyntaxError ||
          message.startsWith("enabled") ||
          message.startsWith("folder") ||
          message.startsWith("pollSeconds") ||
          message.startsWith("deleteAfterAdd") ||
          message.startsWith("tagBySubfolder") ||
          message.startsWith("rqbitUrl") ||
          message.startsWith("authHeader") ||
          message.startsWith("Config") ||
          message === "Invalid path"
            ? 400
            : 500
        sendJson(res, status, { ok: false, error: message })
      }
      return true
    }
    sendJson(res, 405, { ok: false, error: "Method not allowed" })
    return true
  }

  if (pathname === "/api/shoal/watch/scan") {
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    try {
      await watchReady
      const importedCount = await runWatchScan()
      sendJson(res, 200, { ok: true, importedCount, recentImports })
    } catch (err) {
      sendJson(res, 500, { ok: false, error: errorMessage(err) })
    }
    return true
  }

  if (url.startsWith("/api/rqbit")) {
    const rqbitBase = normalizeBaseUrl(req.headers["x-rqbit-url"] as string | undefined)
    const upstreamPath = url.slice("/api/rqbit".length) || "/"
    const targetUrl = `${rqbitBase}${upstreamPath}`

    const abortController = new AbortController()
    // NOTE: Do NOT attach to req.on("close") — Node/Bun fires `req` close as soon
    // as the request body finishes reading, which would abort POST requests before
    // the upstream fetch even starts. `res` close before `writableEnded` signals
    // an actual client disconnect.
    res.on("close", () => {
      if (!res.writableEnded) abortController.abort()
    })

    try {
      const method = req.method || "GET"
      const hasBody = method !== "GET" && method !== "HEAD"
      const body = hasBody ? await readBodyBuffer(req) : undefined

      const headers = new Headers()
      const forwardList = ["content-type", "accept", "authorization", "range"]
      for (const h of forwardList) {
        const val = req.headers[h]
        if (typeof val === "string") headers.set(h, val)
      }

      const upstream = await fetch(targetUrl, {
        method,
        headers,
        body: body ? new Uint8Array(body) : undefined,
        signal: abortController.signal,
      })

      res.statusCode = upstream.status
      const copyHeaders = [
        "content-type",
        "content-disposition",
        "content-range",
        "accept-ranges",
        "x-bitfield-len",
      ]
      for (const h of copyHeaders) {
        const val = upstream.headers.get(h)
        if (val) res.setHeader(h, val)
      }

      // Stream response directly so infinite endpoints like /stream_logs and media streams work smoothly.
      if (upstream.body) {
        const reader = upstream.body.getReader()
        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            if (!res.writableEnded) {
              res.write(Buffer.from(value))
            }
          }
        } catch {
          // Client closed stream
        } finally {
          reader.releaseLock()
          if (!res.writableEnded) res.end()
        }
      } else {
        res.end()
      }
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 502, {
          human_readable: `Cannot reach rqbit at ${rqbitBase}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        })
      }
    }
    return true
  }

  return false
}
