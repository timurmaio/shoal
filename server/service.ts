import { execFile } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)

export const LAUNCH_AGENT_LABEL = "io.shoal.server"
const DEFAULT_PATH_ENTRIES = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]

export interface LaunchAgentOptions {
  programArgs: string[]
  workingDirectory: string
  logDir: string
  env?: Record<string, string>
}

export interface LaunchAgentStatus {
  platform: NodeJS.Platform
  supported: boolean
  label: string
  plistPath: string
  installed: boolean
  loaded: boolean
  pid: number | null
  state: string | null
  detail: string | null
}

export function getLaunchAgentPlistPath(): string {
  return path.join(os.homedir(), "Library", "LaunchAgents", `${LAUNCH_AGENT_LABEL}.plist`)
}

function getGuiDomain(): string {
  const uid = typeof process.getuid === "function" ? process.getuid() : 0
  return `gui/${uid}`
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
}

export async function resolveStableBunPath(execPath: string = process.execPath): Promise<string> {
  const home = os.homedir()
  const candidates = [
    "/opt/homebrew/bin/bun",
    path.join(home, ".bun", "bin", "bun"),
    "/usr/local/bin/bun",
  ]

  let currentReal: string | null = null
  try {
    currentReal = await fs.realpath(execPath)
  } catch {
    return execPath
  }

  for (const candidate of candidates) {
    try {
      const candidateReal = await fs.realpath(candidate)
      if (candidateReal === currentReal) {
        return candidate
      }
    } catch {
      // Candidate not present or unreadable.
    }
  }

  return execPath
}

function mergeLaunchPath(existingPath?: string, bunPath?: string): string {
  const seen = new Set<string>()
  const merged: string[] = []
  const parts = existingPath ? existingPath.split(":").filter(Boolean) : []
  const home = os.homedir()
  const extraEntries = [
    path.join(home, ".bun", "bin"),
    path.join(home, ".shoal", "bin"),
    path.join(home, ".cargo", "bin"),
  ]
  if (bunPath && (bunPath.includes("/") || bunPath.includes(path.sep))) {
    extraEntries.push(path.dirname(bunPath))
  }

  for (const entry of [...parts, ...DEFAULT_PATH_ENTRIES, ...extraEntries]) {
    if (!entry || seen.has(entry)) continue
    seen.add(entry)
    merged.push(entry)
  }

  return merged.join(":")
}

export function generateLaunchAgentPlist(opts: LaunchAgentOptions): string {
  const stdoutPath = path.join(opts.logDir, "shoal.out.log")
  const stderrPath = path.join(opts.logDir, "shoal.err.log")

  const env: Record<string, string> = {
    ...(opts.env ?? {}),
    PATH: mergeLaunchPath(opts.env?.PATH, opts.programArgs[0]),
  }

  const programArgsXml = opts.programArgs
    .map((arg) => `    <string>${escapeXml(arg)}</string>`)
    .join("\n")

  const envEntriesXml = Object.entries(env)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([key, value]) =>
        `    <key>${escapeXml(key)}</key>\n    <string>${escapeXml(value)}</string>`,
    )
    .join("\n")

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${escapeXml(LAUNCH_AGENT_LABEL)}</string>
  <key>ProgramArguments</key>
  <array>
${programArgsXml}
  </array>
  <key>WorkingDirectory</key>
  <string>${escapeXml(opts.workingDirectory)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(stdoutPath)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(stderrPath)}</string>
  <key>EnvironmentVariables</key>
  <dict>
${envEntriesXml}
  </dict>
</dict>
</plist>
`
}

function assertMacOS(): void {
  if (process.platform !== "darwin") {
    throw new Error(`launchd services are only supported on macOS (current platform: ${process.platform}).`)
  }
}

export async function installLaunchAgent(opts: LaunchAgentOptions): Promise<{
  label: string
  plistPath: string
  domain: string
}> {
  assertMacOS()

  const plistPath = getLaunchAgentPlistPath()
  const domain = getGuiDomain()

  await fs.mkdir(opts.logDir, { recursive: true })
  await fs.mkdir(path.dirname(plistPath), { recursive: true })

  const plistXml = generateLaunchAgentPlist(opts)
  await fs.writeFile(plistPath, plistXml, "utf8")

  try {
    await execFileAsync("launchctl", ["bootout", `${domain}/${LAUNCH_AGENT_LABEL}`])
  } catch {
    // Ignore if service was not previously loaded.
  }

  const maxAttempts = 3
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await execFileAsync("launchctl", ["bootstrap", domain, plistPath])
      break
    } catch (err) {
      const code = (err as { code?: number | string } | undefined)?.code
      const isTransient = code === 5 || code === "5"
      if (!isTransient || attempt === maxAttempts) {
        throw err
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }

  return {
    label: LAUNCH_AGENT_LABEL,
    plistPath,
    domain,
  }
}

export async function uninstallLaunchAgent(): Promise<{
  label: string
  plistPath: string
  removed: boolean
}> {
  assertMacOS()

  const plistPath = getLaunchAgentPlistPath()
  const domain = getGuiDomain()

  try {
    await execFileAsync("launchctl", ["bootout", `${domain}/${LAUNCH_AGENT_LABEL}`])
  } catch {
    // Ignore if service was not loaded.
  }

  let removed = false
  try {
    await fs.unlink(plistPath)
    removed = true
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code
    if (code !== "ENOENT") throw err
  }

  return {
    label: LAUNCH_AGENT_LABEL,
    plistPath,
    removed,
  }
}

export async function getLaunchAgentStatus(): Promise<LaunchAgentStatus> {
  const plistPath = getLaunchAgentPlistPath()
  let installed = false
  try {
    await fs.access(plistPath)
    installed = true
  } catch {
    installed = false
  }

  if (process.platform !== "darwin") {
    return {
      platform: process.platform,
      supported: false,
      label: LAUNCH_AGENT_LABEL,
      plistPath,
      installed,
      loaded: false,
      pid: null,
      state: null,
      detail: "launchd is only available on macOS.",
    }
  }

  const domain = getGuiDomain()
  try {
    const { stdout } = await execFileAsync(
      "launchctl",
      ["print", `${domain}/${LAUNCH_AGENT_LABEL}`],
      { timeout: 2000 }
    )
    const pidMatch = stdout.match(/\bpid\s*=\s*(\d+)/)
    const stateMatch = stdout.match(/\bstate\s*=\s*([^\n]+)/)

    return {
      platform: process.platform,
      supported: true,
      label: LAUNCH_AGENT_LABEL,
      plistPath,
      installed,
      loaded: true,
      pid: pidMatch ? Number(pidMatch[1]) : null,
      state: stateMatch ? stateMatch[1].trim() : null,
      detail: null,
    }
  } catch {
    return {
      platform: process.platform,
      supported: true,
      label: LAUNCH_AGENT_LABEL,
      plistPath,
      installed,
      loaded: false,
      pid: null,
      state: null,
      detail: installed ? "Service plist exists but is not loaded." : "Service is not installed.",
    }
  }
}
