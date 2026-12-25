import type { Dirent } from "node:fs"
import fs from "node:fs/promises"
import type { IncomingMessage, ServerResponse } from "node:http"
import os from "node:os"
import path from "node:path"
import type { ShoalAutomationEngine } from "./automation.ts"
import {
  expandHomeDir,
  listNetworkInterfaces,
  rqbitUrlFromConfig,
  saveServerConfig,
  UI_EDITABLE_ENGINE_CONFIG_KEYS,
  validateServerConfigPatch,
} from "./config.ts"
import { assertDriveMounted, checkMountAvailability, DriveNotMountedError } from "./drives.ts"
import { getLaunchAgentStatus } from "./service.ts"
import type { RqbitSupervisor } from "./supervisor.ts"

const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024 // 2 MiB
const MAX_RQBIT_BODY_BYTES = 64 * 1024 * 1024 // 64 MiB

class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = "HttpError"
    this.status = status
  }
}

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
    stopWatchFolder()
    watchConfig = { ...DEFAULT_WATCH_CONFIG }
    recentImports = []
    failedRetireKeys.clear()
    watchReady = null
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

async function writeFileAtomic(
  filePath: string,
  content: string | Buffer,
  options?: { mode?: number }
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`
  try {
    if (options?.mode !== undefined) {
      await fs.writeFile(tmpPath, content, { mode: options.mode })
      await fs.chmod(tmpPath, options.mode).catch(() => {})
    } else {
      await fs.writeFile(tmpPath, content)
    }
    await fs.rename(tmpPath, filePath)
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {})
    throw err
  }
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

export async function updateShoalState(
  mutator: (current: Record<string, unknown>) => Record<string, unknown> | null
): Promise<Record<string, unknown> | null> {
  const run = stateWriteChain
    .catch(() => {})
    .then(async () => {
      const current = (await readShoalState()) ?? {}
      const next = mutator(current)
      if (next === null) return null
      await writeFileAtomic(getStateFilePath(), `${JSON.stringify(next, null, 2)}\n`)
      return next
    })
  stateWriteChain = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

interface InFlightMoveEntry {
  targetFolder: string
  keys: Set<string>
  promise: Promise<Awaited<ReturnType<typeof executeMoveTorrent>>>
}

const inFlightMoves = new Map<string, InFlightMoveEntry>()
const activeProxyControllers = new Set<AbortController>()

export function abortActiveProxyRequests(): void {
  for (const controller of activeProxyControllers) {
    controller.abort()
  }
  activeProxyControllers.clear()
}

interface MoveRequestBody {
  rqbitUrl?: string
  authHeader?: string
  torrentId: number
  infoHash?: string
  targetFolder: string
  resumeAfterMove?: boolean
  allowMagnetFallback?: boolean
}

function isManagedRqbit(): boolean {
  return Boolean(runtimeCtx.supervisor?.getConfig().managedRqbit)
}

function validateHttpUrl(raw: string, fieldName = "rqbitUrl"): URL {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new HttpError(400, `${fieldName} must be a valid http:// or https:// URL`)
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new HttpError(400, `${fieldName} must use http:// or https://`)
  }
  return parsed
}

function resolveRqbitBaseUrl(raw?: string | null): string {
  const fallback = getDefaultRqbitUrl().trim().replace(/\/+$/, "")
  if (isManagedRqbit()) {
    validateHttpUrl(fallback, "defaultRqbitUrl")
    return fallback
  }
  const candidate = (raw || "").trim().replace(/\/+$/, "") || fallback
  validateHttpUrl(candidate, "rqbitUrl")
  return candidate
}

function buildUpstreamUrl(rqbitBase: string, upstreamPath: string): string {
  const base = validateHttpUrl(rqbitBase, "rqbitUrl")
  let target: URL
  try {
    target = new URL(upstreamPath, base)
  } catch {
    throw new HttpError(400, "Invalid upstream request path")
  }
  if (target.origin !== base.origin) {
    throw new HttpError(400, "Upstream request path attempted to change origin")
  }
  return target.toString()
}

function normalizeHostname(hostname: string): string {
  const lower = hostname.toLowerCase()
  if (lower === "localhost" || lower === "127.0.0.1") return "127.0.0.1"
  return lower
}

function assertSameOriginCsrf(req: IncomingMessage): void {
  const method = (req.method || "GET").toUpperCase()
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return

  const originHeader = req.headers.origin
  if (!originHeader || typeof originHeader !== "string") return

  let originUrl: URL
  try {
    originUrl = new URL(originHeader)
  } catch {
    throw new HttpError(403, "Cross-origin request rejected")
  }

  const hostHeader = req.headers.host
  if (!hostHeader || typeof hostHeader !== "string") {
    throw new HttpError(403, "Cross-origin request rejected")
  }

  let hostUrl: URL
  try {
    hostUrl = new URL(`http://${hostHeader}`)
  } catch {
    throw new HttpError(403, "Cross-origin request rejected")
  }

  if (normalizeHostname(originUrl.hostname) !== normalizeHostname(hostUrl.hostname)) {
    throw new HttpError(403, "Cross-origin request rejected")
  }
}

function assertJsonContentType(req: IncomingMessage): void {
  const contentType = req.headers["content-type"]
  const mediaType = typeof contentType === "string" ? contentType.split(";")[0].trim().toLowerCase() : ""
  if (mediaType !== "application/json") {
    throw new HttpError(415, "Content-Type must be application/json")
  }
}

async function readBodyBuffer(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const contentLengthHeader = req.headers["content-length"]
  if (typeof contentLengthHeader === "string" && contentLengthHeader.trim()) {
    const declared = Number(contentLengthHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError(413, `Payload exceeds maximum size of ${maxBytes} bytes`)
    }
  }

  const chunks: Buffer[] = []
  let totalBytes = 0
  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk
    totalBytes += buf.length
    if (totalBytes > maxBytes) {
      throw new HttpError(413, `Payload exceeds maximum size of ${maxBytes} bytes`)
    }
    chunks.push(buf)
  }
  return Buffer.concat(chunks)
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.end(JSON.stringify(payload))
}

async function safeRealpath(targetPath: string): Promise<string> {
  const resolved = path.resolve(expandHomeDir(targetPath))
  try {
    return await fs.realpath(resolved)
  } catch {
    // Walk up to the nearest existing ancestor so symlinked prefixes are resolved
    // even when the leaf directory does not exist yet.
    const trailing: string[] = []
    let current = resolved
    for (let i = 0; i < 64; i++) {
      const parent = path.dirname(current)
      if (parent === current) return resolved
      trailing.unshift(path.basename(current))
      current = parent
      try {
        const realAncestor = await fs.realpath(current)
        return path.join(realAncestor, ...trailing)
      } catch {
        // Keep walking up.
      }
    }
    return resolved
  }
}

function isSameOrSubpath(candidate: string, root: string): boolean {
  const normCandidate =
    process.platform === "darwin" ? path.resolve(candidate).toLowerCase() : path.resolve(candidate)
  const normRoot =
    process.platform === "darwin" ? path.resolve(root).toLowerCase() : path.resolve(root)
  if (normCandidate === normRoot) return true
  const prefix = normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep
  return normCandidate.startsWith(prefix)
}

function getSensitivePaths(): string[] {
  const home = os.homedir()
  return [
    path.join(home, ".ssh"),
    path.join(home, "Library", "LaunchAgents"),
    path.join(home, "Library", "LaunchDaemons"),
    "/System",
    "/usr",
    "/bin",
    "/sbin",
    "/etc",
    "/private/etc",
  ]
}

async function assertSafeFilesystemPath(targetPath: string): Promise<void> {
  assertNoNullByte(targetPath)
  const resolved = path.resolve(expandHomeDir(targetPath))
  const real = await safeRealpath(resolved)
  const sensitiveRoots = getSensitivePaths()
  for (const sensitive of sensitiveRoots) {
    if (isSameOrSubpath(resolved, sensitive) || isSameOrSubpath(real, sensitive)) {
      throw new HttpError(403, "Access to sensitive system path is not allowed")
    }
  }
}

async function assertNotMountRootParent(parentPath: string): Promise<void> {
  const resolved = path.resolve(expandHomeDir(parentPath))
  const real = await safeRealpath(resolved)
  const mountRoots = ["/Volumes", "/mnt", "/media"]
  for (const mountRoot of mountRoots) {
    const normRes = process.platform === "darwin" ? resolved.toLowerCase() : resolved
    const normReal = process.platform === "darwin" ? real.toLowerCase() : real
    const normMount = process.platform === "darwin" ? mountRoot.toLowerCase() : mountRoot
    if (normRes === normMount || normReal === normMount) {
      throw new HttpError(400, `Cannot create folders directly inside mount root ${mountRoot}`)
    }
  }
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
  const targetFolder = path.resolve(expandHomeDir(body.targetFolder.trim()))
  const idKey = `id:${body.torrentId}`
  const initialHash =
    typeof body.infoHash === "string" && body.infoHash.trim()
      ? body.infoHash.trim().toLowerCase()
      : null
  const hashKey = initialHash ? `hash:${initialHash}` : null

  const existingById = inFlightMoves.get(idKey)
  const existingByHash = hashKey ? inFlightMoves.get(hashKey) : undefined
  const existing = existingById ?? existingByHash
  if (existing) {
    if (existing.targetFolder !== targetFolder) {
      throw new HttpError(409, "A move for this torrent to a different target folder is already in progress")
    }
    return existing.promise
  }

  const keys = new Set<string>([idKey])
  if (hashKey) keys.add(hashKey)

  let entry!: InFlightMoveEntry
  const promise = executeMoveTorrent(body, (resolvedHash) => {
    const resolvedKey = `hash:${resolvedHash.toLowerCase()}`
    if (keys.has(resolvedKey)) return null
    const conflict = inFlightMoves.get(resolvedKey)
    if (conflict && conflict !== entry) {
      if (conflict.targetFolder !== targetFolder) {
        throw new HttpError(409, "A move for this torrent to a different target folder is already in progress")
      }
      return conflict.promise
    }
    keys.add(resolvedKey)
    inFlightMoves.set(resolvedKey, entry)
    return null
  }).finally(() => {
    for (const key of keys) {
      if (inFlightMoves.get(key) === entry) {
        inFlightMoves.delete(key)
      }
    }
  })

  entry = { targetFolder, keys, promise }
  for (const key of keys) {
    inFlightMoves.set(key, entry)
  }
  return promise
}

async function pauseAndWaitForTorrent(
  rqbitBase: string,
  torrentId: number,
  authHeaders: Record<string, string>
): Promise<void> {
  await fetch(buildUpstreamUrl(rqbitBase, `/torrents/${torrentId}/pause`), {
    method: "POST",
    headers: authHeaders,
  }).catch(() => {})

  const deadline = Date.now() + 3000
  while (Date.now() < deadline) {
    try {
      const statsRes = await fetch(buildUpstreamUrl(rqbitBase, `/torrents/${torrentId}/stats/v1`), {
        headers: authHeaders,
      })
      if (statsRes.ok) {
        const stats = (await statsRes.json()) as { state?: string; initializing_paused?: boolean }
        if (stats.state === "paused" || stats.initializing_paused) {
          return
        }
      }
    } catch {
      // Keep polling until deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}

async function readdTorrentToRqbit(options: {
  rqbitBase: string
  authHeaders: Record<string, string>
  targetFolder: string
  resumeAfterMove?: boolean
  includedIndices: number[]
  nonPaddingCount: number
  torrentBytes: Uint8Array | null
  infoHash: string
  name?: string | null
}): Promise<Response> {
  const addParams = new URLSearchParams({
    // Files are already moved into targetFolder; rqbit requires overwrite=true to
    // re-attach & checksum-verify existing files on disk instead of failing with "file exists".
    overwrite: "true",
    output_folder: options.targetFolder,
  })
  if (options.resumeAfterMove === false) {
    addParams.set("paused", "true")
  }
  if (options.includedIndices.length > 0 && options.includedIndices.length < options.nonPaddingCount) {
    addParams.set("only_files", options.includedIndices.join(","))
  }

  if (options.torrentBytes && options.torrentBytes.byteLength > 0) {
    return fetch(buildUpstreamUrl(options.rqbitBase, `/torrents?${addParams.toString()}`), {
      method: "POST",
      headers: {
        ...options.authHeaders,
        "Content-Type": "application/x-bittorrent",
      },
      body: new Uint8Array(options.torrentBytes),
    })
  }

  const dn = options.name ? `&dn=${encodeURIComponent(options.name)}` : ""
  const magnet = `magnet:?xt=urn:btih:${options.infoHash}${dn}`
  addParams.set("is_url", "true")
  return fetch(buildUpstreamUrl(options.rqbitBase, `/torrents?${addParams.toString()}`), {
    method: "POST",
    headers: options.authHeaders,
    body: magnet,
  })
}

interface MoveExecutionResult {
  ok: true
  movedCount: number
  fromFolder: string
  toFolder: string
  newId: number | null
  preservedMetadata: boolean
}

async function executeMoveTorrent(
  body: MoveRequestBody,
  registerResolvedHash?: (hash: string) => Promise<MoveExecutionResult> | null
): Promise<MoveExecutionResult> {
  const rqbitBase = resolveRqbitBaseUrl(body.rqbitUrl)
  const targetFolder = path.resolve(expandHomeDir(body.targetFolder.trim()))
  await assertSafeFilesystemPath(targetFolder)
  await assertDriveMounted(targetFolder)
  const authHeaders: Record<string, string> = body.authHeader
    ? { Authorization: body.authHeader }
    : {}

  const detailsRes = await fetch(buildUpstreamUrl(rqbitBase, `/torrents/${body.torrentId}`), {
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

  const resolvedHash = (details.info_hash || body.infoHash || String(body.torrentId)).trim().toLowerCase()
  if (details.info_hash && registerResolvedHash) {
    const coalesced = registerResolvedHash(details.info_hash)
    if (coalesced) return coalesced
  }

  const sourceFolder = path.resolve(details.output_folder)
  const [realSource, realTarget] = await Promise.all([
    safeRealpath(sourceFolder),
    safeRealpath(targetFolder),
  ])
  if (realSource === realTarget) {
    return {
      ok: true,
      movedCount: 0,
      fromFolder: sourceFolder,
      toFolder: targetFolder,
      newId: body.torrentId,
      preservedMetadata: false,
    }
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

  // Prevent moving a torrent into one of its own source directories.
  for (const entry of topEntries) {
    const srcPath = path.join(sourceFolder, entry)
    const realSrc = await safeRealpath(srcPath)
    if (isSameOrSubpath(realTarget, realSrc) || isSameOrSubpath(targetFolder, srcPath)) {
      throw new HttpError(400, "Target folder cannot be inside the torrent's own source directory")
    }
  }

  // 1. Re-verify mount immediately before fetching metadata / touching disk.
  await assertDriveMounted(targetFolder)

  // 2. Fetch original .torrent metadata before forgetting so private trackers & passkeys are preserved.
  let torrentBytes: Uint8Array | null = null
  try {
    const metaRes = await fetch(
      buildUpstreamUrl(rqbitBase, `/torrents/${body.torrentId}/metadata`),
      { headers: authHeaders }
    )
    if (metaRes.ok) {
      const bytes = new Uint8Array(await metaRes.arrayBuffer())
      if (bytes.byteLength > 0) {
        torrentBytes = bytes
      }
    }
  } catch {
    torrentBytes = null
  }

  if (!torrentBytes && body.allowMagnetFallback !== true) {
    throw new Error(
      `Could not fetch .torrent metadata for torrent #${body.torrentId}; refusing to forget torrent to preserve private trackers (pass allowMagnetFallback: true to override).`
    )
  }

  // 3. Persist .torrent metadata backup before calling forget.
  const safeBackupName = resolvedHash.replace(/[^a-z0-9_-]/gi, "_")
  const pendingBackupPath = path.join(getDataDir(), "pending-moves", `${safeBackupName}.torrent`)
  let wroteBackup = false
  if (torrentBytes && torrentBytes.byteLength > 0) {
    await writeFileAtomic(pendingBackupPath, Buffer.from(torrentBytes))
    wroteBackup = true
  }

  const cleanupBackup = async () => {
    if (!wroteBackup) return
    wroteBackup = false
    await fs.unlink(pendingBackupPath).catch(() => {})
  }

  const includedIndices = (details.files ?? [])
    .map((f, idx) => (!f.attributes?.padding && f.included ? idx : -1))
    .filter((idx) => idx >= 0)
  const nonPaddingCount = (details.files ?? []).filter((f) => !f.attributes?.padding).length

  const existingEntries: string[] = []
  for (const entry of topEntries) {
    const srcPath = path.join(sourceFolder, entry)
    try {
      await fs.access(srcPath)
      existingEntries.push(entry)
    } catch (err: unknown) {
      if ((err as { code?: string })?.code !== "ENOENT") {
        await cleanupBackup()
        throw err
      }
    }
  }

  // Check for destination collisions BEFORE pausing, forgetting, or copying so we never
  // overwrite or delete pre-existing user files/folders during a move or rollback.
  for (const entry of existingEntries) {
    const destPath = path.join(targetFolder, entry)
    try {
      await fs.lstat(destPath)
      await cleanupBackup()
      throw new HttpError(409, `Destination already contains "${entry}"`)
    } catch (err: unknown) {
      if (err instanceof HttpError) throw err
      if ((err as { code?: string })?.code !== "ENOENT") {
        await cleanupBackup()
        throw err
      }
    }
  }

  // 4. Pause torrent and poll stats until paused (up to 3s, 150ms interval).
  await pauseAndWaitForTorrent(rqbitBase, body.torrentId, authHeaders)

  // 5. Inspect device IDs to decide between crash-safe cross-device copy-before-forget
  //    and same-device atomic rename.
  await fs.mkdir(targetFolder, { recursive: true })
  const [sourceStat, targetStat] = await Promise.all([
    fs.stat(sourceFolder),
    fs.stat(targetFolder),
  ])
  const isCrossDevice = sourceStat.dev !== targetStat.dev

  let movedCount = 0

  if (isCrossDevice) {
    const copiedDests: string[] = []
    try {
      for (const entry of existingEntries) {
        const srcPath = path.join(sourceFolder, entry)
        const destPath = path.join(targetFolder, entry)
        await fs.mkdir(path.dirname(destPath), { recursive: true })
        copiedDests.push(destPath)
        await fs.cp(srcPath, destPath, { recursive: true, force: false, errorOnExist: true })
        await fs.stat(destPath)
        movedCount++
      }
    } catch (copyErr) {
      for (const destPath of copiedDests) {
        await fs.rm(destPath, { recursive: true, force: true }).catch(() => {})
      }
      if (body.resumeAfterMove !== false) {
        await fetch(buildUpstreamUrl(rqbitBase, `/torrents/${body.torrentId}/start`), {
          method: "POST",
          headers: authHeaders,
        }).catch(() => {})
      }
      await cleanupBackup()
      throw copyErr
    }

    const forgetRes = await fetch(buildUpstreamUrl(rqbitBase, `/torrents/${body.torrentId}/forget`), {
      method: "POST",
      headers: authHeaders,
    })
    if (!forgetRes.ok) {
      for (const destPath of copiedDests) {
        await fs.rm(destPath, { recursive: true, force: true }).catch(() => {})
      }
      if (body.resumeAfterMove !== false) {
        await fetch(buildUpstreamUrl(rqbitBase, `/torrents/${body.torrentId}/start`), {
          method: "POST",
          headers: authHeaders,
        }).catch(() => {})
      }
      await cleanupBackup()
      throw new Error(`rqbit refused to forget torrent #${body.torrentId} (${forgetRes.status})`)
    }

    const readdRes = await readdTorrentToRqbit({
      rqbitBase,
      authHeaders,
      targetFolder,
      resumeAfterMove: body.resumeAfterMove,
      includedIndices,
      nonPaddingCount,
      torrentBytes,
      infoHash: resolvedHash,
      name: details.name,
    })

    if (!readdRes.ok) {
      const errText = await readdRes.text().catch(() => "")
      for (const destPath of copiedDests) {
        await fs.rm(destPath, { recursive: true, force: true }).catch(() => {})
      }
      // Attempt to recover torrent at original sourceFolder since source files are still intact.
      const recoveryRes = await readdTorrentToRqbit({
        rqbitBase,
        authHeaders,
        targetFolder: sourceFolder,
        resumeAfterMove: body.resumeAfterMove,
        includedIndices,
        nonPaddingCount,
        torrentBytes,
        infoHash: resolvedHash,
        name: details.name,
      }).catch(() => null)
      if (recoveryRes?.ok) {
        await cleanupBackup()
      } else if (wroteBackup) {
        console.error(
          `[shoal] Cross-device move failed and recovery failed; metadata backup kept at ${pendingBackupPath}`
        )
      }
      throw new Error(
        `Copied files to ${targetFolder}, but rqbit failed to re-add torrent (${readdRes.status}): ${errText || readdRes.statusText}`
      )
    }

    // Only delete source copies AFTER re-add succeeded.
    for (const entry of existingEntries) {
      const srcPath = path.join(sourceFolder, entry)
      await fs.rm(srcPath, { recursive: true, force: true }).catch((rmErr) => {
        console.warn(`[shoal] Could not remove source copy after move (${srcPath}):`, rmErr)
      })
    }
    await cleanupBackup()

    const added = (await readdRes.json()) as { id?: number | null }
    return {
      ok: true,
      movedCount,
      fromFolder: sourceFolder,
      toFolder: targetFolder,
      newId: added.id ?? null,
      preservedMetadata: Boolean(torrentBytes && torrentBytes.byteLength > 0),
    }
  }

  // Same-device move: forget -> rename -> re-add with overwrite=true.
  const forgetRes = await fetch(buildUpstreamUrl(rqbitBase, `/torrents/${body.torrentId}/forget`), {
    method: "POST",
    headers: authHeaders,
  })
  if (!forgetRes.ok) {
    await cleanupBackup()
    throw new Error(`rqbit refused to forget torrent #${body.torrentId} (${forgetRes.status})`)
  }

  for (const entry of existingEntries) {
    const srcPath = path.join(sourceFolder, entry)
    const destPath = path.join(targetFolder, entry)
    await moveEntrySafely(srcPath, destPath)
    movedCount++
  }

  const readdRes = await readdTorrentToRqbit({
    rqbitBase,
    authHeaders,
    targetFolder,
    resumeAfterMove: body.resumeAfterMove,
    includedIndices,
    nonPaddingCount,
    torrentBytes,
    infoHash: resolvedHash,
    name: details.name,
  })

  if (!readdRes.ok) {
    const errText = await readdRes.text().catch(() => "")
    if (wroteBackup) {
      console.error(
        `[shoal] Files moved to ${targetFolder} but re-add failed; metadata backup kept at ${pendingBackupPath}`
      )
    }
    throw new Error(
      `Files moved to ${targetFolder}, but rqbit failed to re-add torrent (${readdRes.status}): ${errText || readdRes.statusText}${wroteBackup ? ` (metadata backup preserved at ${pendingBackupPath})` : ""}`
    )
  }

  await cleanupBackup()

  const added = (await readdRes.json()) as { id?: number | null }
  return {
    ok: true,
    movedCount,
    fromFolder: sourceFolder,
    toFolder: targetFolder,
    newId: added.id ?? null,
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
let watchReady: Promise<void> | null = null
let watchGeneration = 0
const failedRetireKeys = new Set<string>()

export function stopWatchFolder(): void {
  watchGeneration += 1
  if (watchTimer) {
    clearInterval(watchTimer)
    watchTimer = null
  }
}

export function initWatchFolder(): Promise<void> {
  return ensureWatchReady()
}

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
          if (real === "/") continue // Skip macOS boot volume symlink to root
          const mount = await checkMountAvailability(full)
          if (!mount.mounted) continue // Skip stale stub directories inside /Volumes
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
          const mount = await checkMountAvailability(full)
          if (mount.mountRoot && !mount.mounted) continue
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
  const requested = rawPath?.trim() ? expandHomeDir(rawPath.trim()) : os.homedir()
  assertNoNullByte(requested)
  await assertSafeFilesystemPath(requested)
  const currentPath = await nearestExistingDirectory(path.resolve(requested))
  await assertSafeFilesystemPath(currentPath)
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
  const parent = path.resolve(expandHomeDir(parentPath))
  await assertSafeFilesystemPath(parent)
  await assertNotMountRootParent(parent)
  const created = path.join(parent, folderName)
  await assertSafeFilesystemPath(created)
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
    await writeFileAtomic(watchFile, payload, { mode: 0o600 })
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

function parseWatchConfig(input: unknown, existingAuthHeader?: string): WatchFolderConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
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
    const trimmedUrl = body.rqbitUrl.trim()
    if (trimmedUrl) {
      validateHttpUrl(trimmedUrl, "rqbitUrl")
      config.rqbitUrl = trimmedUrl
    }
  }
  if (body.authHeader === undefined) {
    if (existingAuthHeader) {
      config.authHeader = existingAuthHeader
    }
  } else {
    if (typeof body.authHeader !== "string") throw new Error("authHeader must be a string")
    if (body.authHeader.trim()) {
      config.authHeader = body.authHeader
    }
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

async function loadWatchState(expectedGen: number): Promise<void> {
  const watchPath = getWatchFilePath()
  let nextConfig: WatchFolderConfig = { ...DEFAULT_WATCH_CONFIG }
  let nextImports: WatchImportRecord[] = []
  try {
    const raw = await fs.readFile(watchPath, "utf8")
    const parsed = JSON.parse(raw) as unknown
    let configInput: unknown = parsed
    let importsInput: unknown = []
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "config" in parsed) {
      const wrapped = parsed as { config?: unknown; recentImports?: unknown }
      configInput = wrapped.config
      importsInput = wrapped.recentImports
    }
    const loaded = coerceWatchConfig(configInput)
    if (loaded) nextConfig = loaded
    if (Array.isArray(importsInput)) {
      nextImports = importsInput
        .map((item) => normalizeImportRecord(item))
        .filter((item): item is WatchImportRecord => item !== null)
        .slice(0, MAX_RECENT_IMPORTS)
    }
  } catch {
    nextConfig = { ...DEFAULT_WATCH_CONFIG }
    nextImports = []
  }

  if (expectedGen !== watchGeneration) return
  watchConfig = nextConfig
  recentImports = nextImports
  restartWatchTimer()
}

function ensureWatchReady(): Promise<void> {
  if (!watchReady) {
    const gen = watchGeneration
    watchReady = loadWatchState(gen)
  }
  return watchReady
}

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
  const key = infoHash.toLowerCase()
  await updateShoalState((current) => {
    const state: Record<string, unknown> =
      Object.keys(current).length > 0
        ? { ...current }
        : { tags: [], torrentTags: {}, moveHistory: [], movedHashes: {} }
    const torrentTags: Record<string, string[]> = {}
    const rawTags = state.torrentTags
    if (rawTags && typeof rawTags === "object" && !Array.isArray(rawTags)) {
      for (const [hash, ids] of Object.entries(rawTags as Record<string, unknown>)) {
        if (!Array.isArray(ids)) continue
        torrentTags[hash] = ids.filter((id): id is string => typeof id === "string")
      }
    }
    const existing = torrentTags[key] ?? []
    if (existing.includes(tagId)) return null
    torrentTags[key] = [...existing, tagId]
    state.torrentTags = torrentTags
    return state
  })
}

function extractInfoHash(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null
  const body = payload as { info_hash?: unknown; details?: { info_hash?: unknown } }
  const hash = body.details?.info_hash ?? body.info_hash
  return typeof hash === "string" && hash.trim() ? hash.trim().toLowerCase() : null
}

async function collectTorrentFiles(dir: string): Promise<Array<{ filePath: string; retireKey: string }>> {
  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const files: Array<{ filePath: string; retireKey: string }> = []
  for (const entry of entries) {
    if (!entry.name || entry.name.startsWith(".")) continue
    if (!entry.name.toLowerCase().endsWith(".torrent")) continue
    const fullPath = path.join(dir, entry.name)
    try {
      const stat = await fs.stat(fullPath)
      if (stat.isFile() && stat.size > 0) {
        const retireKey = `${fullPath}:${stat.mtimeMs}`
        if (failedRetireKeys.has(retireKey)) continue
        files.push({ filePath: fullPath, retireKey })
      }
    } catch {
      // Unreadable files are skipped; the scan continues.
    }
  }
  files.sort((a, b) => compareNames(path.basename(a.filePath), path.basename(b.filePath)))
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
  retireKey: string,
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
    const rqbitBase = resolveRqbitBaseUrl(config.rqbitUrl)
    const response = await fetch(
      buildUpstreamUrl(rqbitBase, "/torrents?is_url=false&overwrite=true"),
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
      if (failedRetireKeys.size > 500) {
        failedRetireKeys.clear()
      }
      failedRetireKeys.add(retireKey)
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
  const root = path.resolve(expandHomeDir(config.folder))
  let importedCount = 0
  let changed = false
  const before = recentImports.length
  try {
    await assertSafeFilesystemPath(root)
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
    for (const { filePath, retireKey } of await collectTorrentFiles(root)) {
      if (await importTorrentFile(root, filePath, retireKey, config, undefined)) importedCount++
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
      for (const { filePath, retireKey } of await collectTorrentFiles(child.path)) {
        if (await importTorrentFile(root, filePath, retireKey, config, tag)) importedCount++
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

  if (pathname === "/api/shoal" || pathname.startsWith("/api/shoal/")) {
    try {
      assertSameOriginCsrf(req)
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 403
      sendJson(res, status, { ok: false, error: errorMessage(err) })
      return true
    }
  }

  if (pathname === "/api/shoal/health") {
    if (req.method !== "GET") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    sendJson(res, 200, {
      ok: true,
      canMoveFiles: true,
      defaultRqbitUrl: getDefaultRqbitUrl(),
      defaultDownloadDir: runtimeCtx.supervisor?.getConfig().downloadDir,
      managedRqbit: Boolean(runtimeCtx.supervisor?.getConfig().managedRqbit),
      automationActive: Boolean(runtimeCtx.automation?.getStatus().running),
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
      assertJsonContentType(req)
      const raw = await readBodyBuffer(req, MAX_JSON_BODY_BYTES)
      const body = JSON.parse(raw.toString("utf8")) as unknown
      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        sendJson(res, 400, { ok: false, error: "Configuration patch must be a JSON object." })
        return true
      }

      const disallowedKeys = Object.keys(body as Record<string, unknown>).filter(
        (key) => !UI_EDITABLE_ENGINE_CONFIG_KEYS.has(key)
      )
      if (disallowedKeys.length > 0) {
        sendJson(res, 400, {
          ok: false,
          error: `Field(s) cannot be modified via HTTP API: ${disallowedKeys.join(", ")}`,
        })
        return true
      }

      const validated = validateServerConfigPatch(body)
      if (!validated.ok) {
        sendJson(res, 400, { ok: false, error: validated.error })
        return true
      }

      const patch = { ...validated.patch }
      if (patch.downloadDir !== undefined) {
        patch.downloadDir = expandHomeDir(patch.downloadDir)
        await assertSafeFilesystemPath(patch.downloadDir)
      }

      const nextConfig = { ...supervisor.getConfig(), ...patch }
      await saveServerConfig(nextConfig, nextConfig.dataDir)
      runtimeCtx.defaultRqbitUrl = rqbitUrlFromConfig(nextConfig)
      await supervisor.restart(nextConfig)
      sendJson(res, 200, await buildEngineStatusPayload(supervisor))
    } catch (err) {
      const status = err instanceof HttpError ? err.status : err instanceof SyntaxError ? 400 : 500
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
        assertJsonContentType(req)
        const raw = await readBodyBuffer(req, MAX_JSON_BODY_BYTES)
        const parsed = JSON.parse(raw.toString("utf8")) as unknown
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          sendJson(res, 400, { ok: false, error: "State payload must be a JSON object" })
          return true
        }
        await enqueueStateWrite(raw)
        sendJson(res, 200, { ok: true })
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 400
        sendJson(res, status, { ok: false, error: errorMessage(err) })
      }
      return true
    }
    sendJson(res, 405, { ok: false, error: "Method not allowed" })
    return true
  }

  if (pathname === "/api/shoal/move") {
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    try {
      assertJsonContentType(req)
      const raw = await readBodyBuffer(req, MAX_JSON_BODY_BYTES)
      const parsed = JSON.parse(raw.toString("utf8")) as unknown
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        sendJson(res, 400, { ok: false, error: "Request body must be a JSON object" })
        return true
      }
      const body = parsed as MoveRequestBody
      if (
        typeof body.targetFolder !== "string" ||
        !body.targetFolder.trim() ||
        typeof body.torrentId !== "number" ||
        !Number.isFinite(body.torrentId)
      ) {
        sendJson(res, 400, { ok: false, error: "torrentId and targetFolder are required" })
        return true
      }
      if (body.infoHash !== undefined && typeof body.infoHash !== "string") {
        sendJson(res, 400, { ok: false, error: "infoHash must be a string" })
        return true
      }
      const result = await handleMoveTorrent(body)
      sendJson(res, 200, result)
    } catch (err) {
      const status =
        err instanceof HttpError
          ? err.status
          : err instanceof SyntaxError || err instanceof DriveNotMountedError
            ? 400
            : 500
      sendJson(res, status, {
        ok: false,
        error: errorMessage(err),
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
      const status = err instanceof HttpError ? err.status : message === "Invalid path" ? 400 : 500
      sendJson(res, status, { ok: false, error: message })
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
      const status = err instanceof HttpError ? err.status : message === "Invalid path" ? 400 : 500
      sendJson(res, status, { ok: false, error: message })
    }
    return true
  }

  if (pathname === "/api/shoal/fs/mkdir") {
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, error: "Method not allowed" })
      return true
    }
    try {
      assertJsonContentType(req)
      const raw = await readBodyBuffer(req, MAX_JSON_BODY_BYTES)
      const body = JSON.parse(raw.toString("utf8")) as { parentPath?: unknown; name?: unknown }
      if (typeof body.parentPath !== "string" || typeof body.name !== "string") {
        sendJson(res, 400, { ok: false, error: "parentPath and name are required" })
        return true
      }
      sendJson(res, 200, await createFolder(body.parentPath, body.name))
    } catch (err) {
      const message = errorMessage(err)
      const status =
        err instanceof HttpError
          ? err.status
          : message === "Folder already exists"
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
    await ensureWatchReady()
    if (req.method === "GET") {
      sendJson(res, 200, watchStatusPayload())
      return true
    }
    if (req.method === "PUT") {
      try {
        assertJsonContentType(req)
        const raw = await readBodyBuffer(req, MAX_JSON_BODY_BYTES)
        const parsed = parseWatchConfig(
          JSON.parse(raw.toString("utf8")) as unknown,
          watchConfig.authHeader
        )
        if (parsed.folder) {
          await assertSafeFilesystemPath(parsed.folder)
        }
        watchConfig = parsed
        await persistWatchState()
        restartWatchTimer()
        sendJson(res, 200, { ok: true, ...watchStatusPayload() })
      } catch (err) {
        const message = errorMessage(err)
        const status =
          err instanceof HttpError
            ? err.status
            : err instanceof SyntaxError ||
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
      await ensureWatchReady()
      const importedCount = await runWatchScan()
      sendJson(res, 200, { ok: true, importedCount, recentImports })
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500
      sendJson(res, status, { ok: false, error: errorMessage(err) })
    }
    return true
  }

  if (pathname === "/api/shoal" || pathname.startsWith("/api/shoal/")) {
    sendJson(res, 404, { ok: false, error: "Not found" })
    return true
  }

  if (pathname === "/api/rqbit" || pathname.startsWith("/api/rqbit/")) {
    try {
      assertSameOriginCsrf(req)
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 403
      sendJson(res, status, { ok: false, error: errorMessage(err) })
      return true
    }

    let rqbitBase: string
    let targetUrl: string
    try {
      rqbitBase = resolveRqbitBaseUrl(req.headers["x-rqbit-url"] as string | undefined)
      const upstreamPath = url.slice("/api/rqbit".length) || "/"
      targetUrl = buildUpstreamUrl(rqbitBase, upstreamPath)
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 400
      sendJson(res, status, { ok: false, error: errorMessage(err) })
      return true
    }

    const abortController = new AbortController()
    activeProxyControllers.add(abortController)
    // NOTE: Do NOT attach to req.on("close") — Node/Bun fires `req` close as soon
    // as the request body finishes reading, which would abort POST requests before
    // the upstream fetch even starts. `res` close before `writableEnded` signals
    // an actual client disconnect.
    const onClientClose = () => {
      if (!res.writableEnded) abortController.abort()
    }
    if (typeof res.on === "function") {
      res.on("close", onClientClose)
    }

    try {
      const method = req.method || "GET"
      const hasBody = method !== "GET" && method !== "HEAD"
      const body = hasBody ? await readBodyBuffer(req, MAX_RQBIT_BODY_BYTES) : undefined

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
        "content-length",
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
        let clientDisconnected = false
        const markDisconnected = () => {
          clientDisconnected = true
        }
        if (typeof res.once === "function") {
          res.once("close", markDisconnected)
          res.once("error", markDisconnected)
        }
        try {
          while (true) {
            if (clientDisconnected || res.writableEnded || res.destroyed) {
              await reader.cancel().catch(() => {})
              break
            }
            const { done, value } = await reader.read()
            if (done) break
            if (clientDisconnected || res.writableEnded || res.destroyed) {
              await reader.cancel().catch(() => {})
              break
            }
            const canContinue = res.write(Buffer.from(value))
            if (!canContinue && typeof res.once === "function") {
              await new Promise<void>((resolve) => {
                const finish = () => {
                  res.off?.("drain", finish)
                  res.off?.("close", finish)
                  res.off?.("error", finish)
                  resolve()
                }
                res.once("drain", finish)
                res.once("close", finish)
                res.once("error", finish)
              })
            }
          }
        } catch {
          await reader.cancel().catch(() => {})
        } finally {
          res.off?.("close", markDisconnected)
          res.off?.("error", markDisconnected)
          reader.releaseLock()
          if (!res.writableEnded) res.end()
        }
      } else {
        res.end()
      }
    } catch (err) {
      if (!res.headersSent) {
        if (err instanceof HttpError) {
          sendJson(res, err.status, { ok: false, error: err.message })
        } else {
          sendJson(res, 502, {
            human_readable: `Cannot reach rqbit at ${rqbitBase}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          })
        }
      }
    } finally {
      activeProxyControllers.delete(abortController)
      res.off?.("close", onClientClose)
    }
    return true
  }

  return false
}
