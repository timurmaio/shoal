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

export interface CheckMountOptions {
  platform?: NodeJS.Platform
  statFn?: DriveStatFn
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
  "Macintosh HD",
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
    if (segments[0] === "Volumes" && segments.length >= 2) {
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

export async function checkMountAvailability(
  targetPath: string,
  opts?: CheckMountOptions
): Promise<MountCheckResult> {
  const detected = extractExternalMountRoot(targetPath, opts?.platform)
  if (!detected) {
    return {
      mounted: true,
      mountRoot: null,
      driveName: null,
    }
  }

  const statFn: DriveStatFn = opts?.statFn ?? fs.stat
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

export async function assertDriveMounted(
  targetPath: string,
  opts?: CheckMountOptions
): Promise<void> {
  const result = await checkMountAvailability(targetPath, opts)
  if (!result.mounted) {
    throw new DriveNotMountedError(result)
  }
}
