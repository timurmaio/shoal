import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"

export interface ShoalServerConfig {
  host: string
  port: number
  dataDir: string
  downloadDir: string
  managedRqbit: boolean
  rqbitBin: string
  rqbitListenAddr: string
  rqbitListenPort: number
  bindDevice: string
  fastresume: boolean
  disableUpnp: boolean
  ipv4Only: boolean
  peerLimit: number | null
  extraArgs: string[]
}

export interface NetworkInterfaceInfo {
  name: string
  addresses: string[]
  familySummary: string
}

export type ConfigValidationResult =
  | { ok: true; patch: Partial<ShoalServerConfig> }
  | { ok: false; errors: string[]; error: string }

const BIND_DEVICE_RE = /^[a-zA-Z0-9._:-]*$/

export function expandHomeDir(filePath: string): string {
  if (filePath === "~") return os.homedir()
  if (filePath.startsWith("~/") || filePath.startsWith("~\\")) {
    return path.join(os.homedir(), filePath.slice(2))
  }
  return filePath
}

export function getDefaultServerConfig(): ShoalServerConfig {
  return {
    host: "0.0.0.0",
    port: 3031,
    dataDir: path.join(os.homedir(), ".shoal"),
    downloadDir: path.join(os.homedir(), "Downloads"),
    managedRqbit: true,
    rqbitBin: "",
    rqbitListenAddr: "127.0.0.1:3032",
    rqbitListenPort: 4240,
    bindDevice: "",
    fastresume: true,
    disableUpnp: false,
    ipv4Only: false,
    peerLimit: null,
    extraArgs: [],
  }
}

export function getConfigPath(dataDir?: string): string {
  const dir = dataDir ?? process.env.SHOAL_DATA_DIR ?? path.join(os.homedir(), ".shoal")
  return path.join(expandHomeDir(dir), "config.json")
}

function interfaceSortTier(name: string): number {
  if (/^(en|eth)\d*/i.test(name)) return 0
  if (/^(utun|tun|bridge)\d*/i.test(name)) return 2
  return 1
}

export function listNetworkInterfaces(): NetworkInterfaceInfo[] {
  const raw = os.networkInterfaces()
  const result: NetworkInterfaceInfo[] = []

  for (const [name, entries] of Object.entries(raw)) {
    if (!entries) continue
    const addresses: string[] = []
    let hasV4 = false
    let hasV6 = false

    for (const entry of entries) {
      if (entry.internal) continue
      addresses.push(entry.address)
      const family = String(entry.family)
      if (family === "IPv4" || family === "4") hasV4 = true
      if (family === "IPv6" || family === "6") hasV6 = true
    }

    if (addresses.length === 0) continue

    let familySummary = "unknown"
    if (hasV4 && hasV6) familySummary = "IPv4/IPv6"
    else if (hasV4) familySummary = "IPv4"
    else if (hasV6) familySummary = "IPv6"

    result.push({ name, addresses, familySummary })
  }

  result.sort((a, b) => {
    const tierDiff = interfaceSortTier(a.name) - interfaceSortTier(b.name)
    if (tierDiff !== 0) return tierDiff
    return a.name.localeCompare(b.name, undefined, { numeric: true })
  })

  return result
}

export const UI_EDITABLE_ENGINE_CONFIG_KEYS = new Set<string>([
  "downloadDir",
  "bindDevice",
  "rqbitListenPort",
  "fastresume",
  "disableUpnp",
  "ipv4Only",
  "peerLimit",
])

function isValidPort(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 65535
}

function isValidListenAddr(value: string): boolean {
  if (!value || /\s/.test(value) || value.includes("\0") || value.includes("://")) return false
  const lastColon = value.lastIndexOf(":")
  if (lastColon <= 0 || lastColon === value.length - 1) return false
  const hostPart = value.slice(0, lastColon).trim()
  if (!hostPart) return false
  const portPart = value.slice(lastColon + 1)
  if (!/^\d+$/.test(portPart)) return false
  const port = Number(portPart)
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

export function validateServerConfigPatch(raw: unknown): ConfigValidationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    const error = "Configuration patch must be a JSON object."
    return { ok: false, errors: [error], error }
  }

  const input = raw as Record<string, unknown>
  const patch: Partial<ShoalServerConfig> = {}
  const errors: string[] = []

  if (input.host !== undefined) {
    if (typeof input.host !== "string" || input.host.trim().length === 0 || /\s|\0/.test(input.host.trim())) {
      errors.push("host must be a non-empty string without whitespace.")
    } else {
      patch.host = input.host.trim()
    }
  }

  if (input.port !== undefined) {
    if (!isValidPort(input.port)) {
      errors.push("port must be an integer between 1 and 65535.")
    } else {
      patch.port = input.port
    }
  }

  if (input.dataDir !== undefined) {
    if (typeof input.dataDir !== "string" || input.dataDir.trim().length === 0 || input.dataDir.includes("\0")) {
      errors.push("dataDir must be a non-empty string.")
    } else {
      patch.dataDir = input.dataDir.trim()
    }
  }

  if (input.downloadDir !== undefined) {
    if (typeof input.downloadDir !== "string" || input.downloadDir.trim().length === 0 || input.downloadDir.includes("\0")) {
      errors.push("downloadDir must be a non-empty string.")
    } else {
      patch.downloadDir = input.downloadDir.trim()
    }
  }

  if (input.managedRqbit !== undefined) {
    if (typeof input.managedRqbit !== "boolean") {
      errors.push("managedRqbit must be a boolean.")
    } else {
      patch.managedRqbit = input.managedRqbit
    }
  }

  if (input.rqbitBin !== undefined) {
    if (typeof input.rqbitBin !== "string" || input.rqbitBin.includes("\0")) {
      errors.push("rqbitBin must be a string.")
    } else {
      patch.rqbitBin = input.rqbitBin.trim()
    }
  }

  if (input.rqbitListenAddr !== undefined) {
    if (typeof input.rqbitListenAddr !== "string" || !isValidListenAddr(input.rqbitListenAddr.trim())) {
      errors.push("rqbitListenAddr must be a valid host:port address (port 1-65535).")
    } else {
      patch.rqbitListenAddr = input.rqbitListenAddr.trim()
    }
  }

  if (input.rqbitListenPort !== undefined) {
    if (!isValidPort(input.rqbitListenPort)) {
      errors.push("rqbitListenPort must be an integer between 1 and 65535.")
    } else {
      patch.rqbitListenPort = input.rqbitListenPort
    }
  }

  if (input.bindDevice !== undefined) {
    if (typeof input.bindDevice !== "string" || !BIND_DEVICE_RE.test(input.bindDevice.trim())) {
      errors.push("bindDevice must only contain letters, digits, '.', '_', ':', or '-'.")
    } else {
      patch.bindDevice = input.bindDevice.trim()
    }
  }

  if (input.fastresume !== undefined) {
    if (typeof input.fastresume !== "boolean") {
      errors.push("fastresume must be a boolean.")
    } else {
      patch.fastresume = input.fastresume
    }
  }

  if (input.disableUpnp !== undefined) {
    if (typeof input.disableUpnp !== "boolean") {
      errors.push("disableUpnp must be a boolean.")
    } else {
      patch.disableUpnp = input.disableUpnp
    }
  }

  if (input.ipv4Only !== undefined) {
    if (typeof input.ipv4Only !== "boolean") {
      errors.push("ipv4Only must be a boolean.")
    } else {
      patch.ipv4Only = input.ipv4Only
    }
  }

  if (input.peerLimit !== undefined) {
    if (input.peerLimit === null) {
      patch.peerLimit = null
    } else if (typeof input.peerLimit !== "number" || !Number.isInteger(input.peerLimit) || input.peerLimit < 1) {
      errors.push("peerLimit must be null or a positive integer.")
    } else {
      patch.peerLimit = input.peerLimit
    }
  }

  if (input.extraArgs !== undefined) {
    if (!Array.isArray(input.extraArgs) || !input.extraArgs.every((arg) => typeof arg === "string" && !arg.includes("\0"))) {
      errors.push("extraArgs must be an array of strings.")
    } else {
      patch.extraArgs = [...input.extraArgs]
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, error: errors.join(" ") }
  }

  return { ok: true, patch }
}

function parseEnvBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined
  const normalized = value.trim().toLowerCase()
  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") return true
  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") return false
  return undefined
}

function parseEnvPort(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined
  const num = Number(value.trim())
  return isValidPort(num) ? num : undefined
}

function parseEnvPeerLimit(value: string | undefined): number | null | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim().toLowerCase()
  if (!trimmed || trimmed === "null" || trimmed === "none") return null
  const num = Number(trimmed)
  if (Number.isInteger(num) && num >= 1) return num
  return undefined
}

export function readEnvOverrides(env: NodeJS.ProcessEnv = process.env): Partial<ShoalServerConfig> {
  const rawOverrides: Record<string, unknown> = {}

  if (env.SHOAL_HOST !== undefined && env.SHOAL_HOST.trim() !== "") {
    rawOverrides.host = env.SHOAL_HOST.trim()
  }

  const rawPort = env.SHOAL_PORT?.trim() ? env.SHOAL_PORT : env.PORT
  if (rawPort !== undefined && rawPort.trim() !== "") {
    const port = parseEnvPort(rawPort)
    if (port !== undefined) {
      rawOverrides.port = port
    } else {
      console.warn(`[shoal] Ignoring invalid port env value: ${rawPort}`)
    }
  }

  if (env.SHOAL_DATA_DIR !== undefined && env.SHOAL_DATA_DIR.trim() !== "") {
    rawOverrides.dataDir = env.SHOAL_DATA_DIR.trim()
  }
  if (env.SHOAL_DOWNLOAD_DIR !== undefined && env.SHOAL_DOWNLOAD_DIR.trim() !== "") {
    rawOverrides.downloadDir = env.SHOAL_DOWNLOAD_DIR.trim()
  }

  if (env.SHOAL_MANAGED_RQBIT !== undefined && env.SHOAL_MANAGED_RQBIT.trim() !== "") {
    const managedRqbit = parseEnvBoolean(env.SHOAL_MANAGED_RQBIT)
    if (managedRqbit !== undefined) {
      rawOverrides.managedRqbit = managedRqbit
    } else {
      console.warn(`[shoal] Ignoring invalid SHOAL_MANAGED_RQBIT value: ${env.SHOAL_MANAGED_RQBIT}`)
    }
  }

  if (env.SHOAL_RQBIT_BIN !== undefined) {
    rawOverrides.rqbitBin = env.SHOAL_RQBIT_BIN.trim()
  }
  if (env.SHOAL_RQBIT_LISTEN_ADDR !== undefined && env.SHOAL_RQBIT_LISTEN_ADDR.trim() !== "") {
    rawOverrides.rqbitListenAddr = env.SHOAL_RQBIT_LISTEN_ADDR.trim()
  }

  if (env.SHOAL_LISTEN_PORT !== undefined && env.SHOAL_LISTEN_PORT.trim() !== "") {
    const listenPort = parseEnvPort(env.SHOAL_LISTEN_PORT)
    if (listenPort !== undefined) {
      rawOverrides.rqbitListenPort = listenPort
    } else {
      console.warn(`[shoal] Ignoring invalid SHOAL_LISTEN_PORT value: ${env.SHOAL_LISTEN_PORT}`)
    }
  }

  if (env.SHOAL_BIND_DEVICE !== undefined) {
    rawOverrides.bindDevice = env.SHOAL_BIND_DEVICE.trim()
  }

  if (env.SHOAL_FASTRESUME !== undefined && env.SHOAL_FASTRESUME.trim() !== "") {
    const fastresume = parseEnvBoolean(env.SHOAL_FASTRESUME)
    if (fastresume !== undefined) {
      rawOverrides.fastresume = fastresume
    } else {
      console.warn(`[shoal] Ignoring invalid SHOAL_FASTRESUME value: ${env.SHOAL_FASTRESUME}`)
    }
  }

  if (env.SHOAL_DISABLE_UPNP !== undefined && env.SHOAL_DISABLE_UPNP.trim() !== "") {
    const disableUpnp = parseEnvBoolean(env.SHOAL_DISABLE_UPNP)
    if (disableUpnp !== undefined) {
      rawOverrides.disableUpnp = disableUpnp
    } else {
      console.warn(`[shoal] Ignoring invalid SHOAL_DISABLE_UPNP value: ${env.SHOAL_DISABLE_UPNP}`)
    }
  }

  if (env.SHOAL_IPV4_ONLY !== undefined && env.SHOAL_IPV4_ONLY.trim() !== "") {
    const ipv4Only = parseEnvBoolean(env.SHOAL_IPV4_ONLY)
    if (ipv4Only !== undefined) {
      rawOverrides.ipv4Only = ipv4Only
    } else {
      console.warn(`[shoal] Ignoring invalid SHOAL_IPV4_ONLY value: ${env.SHOAL_IPV4_ONLY}`)
    }
  }

  if (env.SHOAL_PEER_LIMIT !== undefined) {
    const peerLimit = parseEnvPeerLimit(env.SHOAL_PEER_LIMIT)
    if (peerLimit !== undefined) {
      rawOverrides.peerLimit = peerLimit
    } else {
      console.warn(`[shoal] Ignoring invalid SHOAL_PEER_LIMIT value: ${env.SHOAL_PEER_LIMIT}`)
    }
  }

  const overrides: Partial<ShoalServerConfig> = {}
  for (const [key, value] of Object.entries(rawOverrides)) {
    const check = validateServerConfigPatch({ [key]: value })
    if (check.ok) {
      Object.assign(overrides, check.patch)
    } else {
      console.warn(`[shoal] Ignoring invalid env override for ${key}: ${check.error}`)
    }
  }

  return overrides
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key as keyof T] = value as T[keyof T]
    }
  }
  return out
}

export async function loadServerConfig(overrides?: Partial<ShoalServerConfig>): Promise<ShoalServerConfig> {
  const defaults = getDefaultServerConfig()
  const envOverrides = readEnvOverrides()
  const cleanOverrides = overrides ? stripUndefined(overrides as Record<string, unknown>) : {}

  const effectiveDataDir = expandHomeDir(
    (cleanOverrides.dataDir as string | undefined) ?? envOverrides.dataDir ?? defaults.dataDir,
  )
  const configPath = getConfigPath(effectiveDataDir)

  let filePatch: Partial<ShoalServerConfig> = {}
  try {
    const rawText = await fs.readFile(configPath, "utf8")
    const parsed = JSON.parse(rawText) as unknown
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      console.warn(`[shoal] Ignoring invalid config at ${configPath}: Configuration must be a JSON object.`)
    } else {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        const check = validateServerConfigPatch({ [key]: value })
        if (check.ok) {
          Object.assign(filePatch, check.patch)
        } else {
          console.warn(`[shoal] Skipping invalid config field "${key}" in ${configPath}: ${check.error}`)
        }
      }
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code
    if (code !== "ENOENT") {
      console.warn(`[shoal] Could not read config at ${configPath}:`, err)
    }
  }

  const merged: ShoalServerConfig = {
    ...defaults,
    ...filePatch,
    ...envOverrides,
    ...cleanOverrides,
    extraArgs: Array.isArray(cleanOverrides.extraArgs)
      ? [...cleanOverrides.extraArgs]
      : Array.isArray(envOverrides.extraArgs)
        ? [...envOverrides.extraArgs]
        : Array.isArray(filePatch.extraArgs)
          ? [...filePatch.extraArgs]
          : [...defaults.extraArgs],
  }

  merged.dataDir = expandHomeDir(merged.dataDir)
  merged.downloadDir = expandHomeDir(merged.downloadDir)
  if (merged.rqbitBin) merged.rqbitBin = expandHomeDir(merged.rqbitBin)

  return merged
}

export async function saveServerConfig(config: ShoalServerConfig, dataDir?: string): Promise<string> {
  const validation = validateServerConfigPatch(config)
  if (!validation.ok) {
    throw new Error(`Invalid Shoal server config: ${validation.error}`)
  }

  const targetDir = expandHomeDir(dataDir ?? config.dataDir)
  const targetPath = getConfigPath(targetDir)
  await fs.mkdir(targetDir, { recursive: true })

  const payload = JSON.stringify(
    {
      ...config,
      extraArgs: [...config.extraArgs],
    },
    null,
    2,
  ) + "\n"

  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`
  try {
    await fs.writeFile(tmpPath, payload, "utf8")
    await fs.rename(tmpPath, targetPath)
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {})
    throw err
  }
  return targetPath
}

export function rqbitUrlFromConfig(config: Pick<ShoalServerConfig, "rqbitListenAddr">): string {
  const raw = config.rqbitListenAddr.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "")
  const lastColon = raw.lastIndexOf(":")
  if (lastColon === -1) {
    return `http://${raw}`
  }

  let host = raw.slice(0, lastColon).trim()
  const port = raw.slice(lastColon + 1).trim()

  if (!host || host === "0.0.0.0" || host === "*" || host === "::" || host === "[::]") {
    host = "127.0.0.1"
  }

  return `http://${host}:${port}`
}
