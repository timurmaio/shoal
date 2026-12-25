import type { Stats } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"

export interface MountCheckResult {
  mounted: boolean
  mountRoot: string | null
  driveName: string | null
}

export interface ExternalMountInfo {
  mountRoot: string
  driveName: string
}

export type DriveStatResult = Pick<Stats, "isDirectory" | "dev">
export type DriveStatFn = (targetPath: string) => Promise<DriveStatResult>
export type DriveRealpathFn = (targetPath: string) => Promise<string>
export type DriveReadlinkFn = (targetPath: string) => Promise<string>

export interface CheckMountOptions {
  platform?: NodeJS.Platform
  statFn?: DriveStatFn
  realpathFn?: DriveRealpathFn
  readlinkFn?: DriveReadlinkFn
}

export class DriveNotMountedError extends Error {
  readonly mountRoot: string | null
  readonly driveName: string | null

  constructor(result: MountCheckResult) {
    super(`External drive "${result.driveName}" is not connected (${result.mountRoot})`)
    this.name = "DriveNotMountedError"
    this.mountRoot = result.mountRoot
    this.driveName = result.driveName
  }
}

const DARWIN_IGNORED_VOLUMES = new Set([
  "Recovery",
  "Preboot",
  "VM",
  "Update",
])

export function extractExternalMountRoot(
  targetPath: string,
  platform: NodeJS.Platform = process.platform
): ExternalMountInfo | null {
  const trimmed = targetPath.trim()
  if (!trimmed) return null

  const normalized = path.resolve(trimmed)
  const segments = normalized.split(path.sep).filter(Boolean)

  if (platform === "darwin") {
    if (segments[0]?.toLowerCase() === "volumes" && segments.length >= 2) {
      const driveName = segments[1]
      if (!driveName || DARWIN_IGNORED_VOLUMES.has(driveName)) {
        return null
      }
      return {
        mountRoot: `/Volumes/${driveName}`,
        driveName,
      }
    }
    return null
  }

  if (platform === "linux") {
    if (segments[0] === "media" && segments.length >= 3) {
      const user = segments[1]
      const driveName = segments[2]
      if (!user || !driveName) return null
      return {
        mountRoot: `/media/${user}/${driveName}`,
        driveName,
      }
    }
    if (segments[0] === "mnt" && segments.length >= 2) {
      const driveName = segments[1]
      if (!driveName) return null
      return {
        mountRoot: `/mnt/${driveName}`,
        driveName,
      }
    }
    return null
  }

  return null
}

async function resolveSymlinkPrefixes(
  targetPath: string,
  readlinkFn: DriveReadlinkFn,
  maxHops = 16
): Promise<string> {
  let current = path.resolve(targetPath)
  for (let hop = 0; hop < maxHops; hop++) {
    const parsed = path.parse(current)
    const rel = current.slice(parsed.root.length)
    const parts = rel.split(path.sep).filter(Boolean)
    let prefix = parsed.root
    let expanded = false

    for (let i = 0; i < parts.length; i++) {
      prefix = path.join(prefix, parts[i])
      let linkTarget: string
      try {
        linkTarget = await readlinkFn(prefix)
      } catch (err) {
        const code = (err as NodeJS.ErrnoException | undefined)?.code
        if (code === "ENOENT" || code === "ENOTDIR") {
          return current
        }
        continue
      }
      const resolvedLink = path.resolve(path.dirname(prefix), linkTarget)
      const rest = parts.slice(i + 1)
      current = rest.length > 0 ? path.join(resolvedLink, ...rest) : resolvedLink
      expanded = true
      break
    }

    if (!expanded) return current
  }
  return current
}

async function checkDetectedMount(
  detected: ExternalMountInfo,
  platform: NodeJS.Platform,
  statFn: DriveStatFn,
  realpathFn: DriveRealpathFn
): Promise<MountCheckResult> {
  if (platform === "darwin") {
    try {
      const realMount = await realpathFn(detected.mountRoot)
      if (realMount === "/") {
        return {
          mounted: true,
          mountRoot: null,
          driveName: null,
        }
      }
    } catch {
      // Mount root may not exist or cannot be resolved; continue to stat check.
    }
  }

  let mountStat: DriveStatResult
  try {
    mountStat = await statFn(detected.mountRoot)
  } catch {
    return {
      mounted: false,
      mountRoot: detected.mountRoot,
      driveName: detected.driveName,
    }
  }

  if (!mountStat.isDirectory()) {
    return {
      mounted: false,
      mountRoot: detected.mountRoot,
      driveName: detected.driveName,
    }
  }

  const parentDir = path.dirname(detected.mountRoot)
  try {
    const parentStat = await statFn(parentDir)
    if (parentStat && mountStat.dev === parentStat.dev) {
      return {
        mounted: false,
        mountRoot: detected.mountRoot,
        driveName: detected.driveName,
      }
    }
  } catch {
    // Parent could not be inspected; fall through since mountRoot exists as a directory.
  }

  return {
    mounted: true,
    mountRoot: detected.mountRoot,
    driveName: detected.driveName,
  }
}

export async function checkMountAvailability(
  targetPath: string,
  opts?: CheckMountOptions
): Promise<MountCheckResult> {
  const platform = opts?.platform ?? process.platform
  const statFn: DriveStatFn = opts?.statFn ?? fs.stat
  const realpathFn: DriveRealpathFn = opts?.realpathFn ?? fs.realpath
  const readlinkFn: DriveReadlinkFn = opts?.readlinkFn ?? fs.readlink

  const directDetected = extractExternalMountRoot(targetPath, platform)
  if (directDetected) {
    const directResult = await checkDetectedMount(directDetected, platform, statFn, realpathFn)
    if (!directResult.mounted) return directResult
    // Also follow any symlinks within the path in case a subfolder points to another external volume.
    const symlinkTarget = await resolveSymlinkPrefixes(targetPath, readlinkFn)
    const linkedDetected = extractExternalMountRoot(symlinkTarget, platform)
    if (linkedDetected && linkedDetected.mountRoot !== directDetected.mountRoot) {
      return checkDetectedMount(linkedDetected, platform, statFn, realpathFn)
    }
    return directResult
  }

  const trimmed = targetPath.trim()
  if (!trimmed) {
    return {
      mounted: true,
      mountRoot: null,
      driveName: null,
    }
  }

  const symlinkTarget = await resolveSymlinkPrefixes(trimmed, readlinkFn)
  const linkedDetected = extractExternalMountRoot(symlinkTarget, platform)
  if (!linkedDetected) {
    return {
      mounted: true,
      mountRoot: null,
      driveName: null,
    }
  }

  return checkDetectedMount(linkedDetected, platform, statFn, realpathFn)
}

export async function assertDriveMounted(
  targetPath: string,
  opts?: CheckMountOptions
): Promise<void> {
  const result = await checkMountAvailability(targetPath, opts)
  if (!result.mounted) {
    throw new DriveNotMountedError(result)
  }
}
