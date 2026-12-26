import path from "node:path"
import {
  expandHomeDir,
  getConfigPath,
  getDefaultServerConfig,
  listNetworkInterfaces,
  loadServerConfig,
  readEnvOverrides,
  saveServerConfig,
  validateServerConfigPatch,
  type ShoalServerConfig,
} from "./config.ts"
import {
  getLaunchAgentStatus,
  installLaunchAgent,
  resolveStableBunPath,
  uninstallLaunchAgent,
} from "./service.ts"
import { discoverRqbitBinary, probeRqbitVersion } from "./supervisor.ts"

export type CliCommand =
  | "start"
  | "service-install"
  | "service-uninstall"
  | "service-status"
  | "doctor"
  | "help"

export interface ParsedCliArgs {
  command: CliCommand
  overrides: Partial<ShoalServerConfig>
  errors: string[]
}

export interface CliHooks {
  startServer?: (config: ShoalServerConfig) => Promise<void>
}

const HELP_TEXT = `Shoal server CLI

Usage:
  shoal [start] [options]
  shoal service install [options]
  shoal service uninstall
  shoal service status
  shoal doctor
  shoal status
  shoal help

Options:
  --host <addr>           Server bind host (default: 0.0.0.0)
  --port <port>           Server HTTP port (default: 3031)
  --download-dir <dir>    Default rqbit download directory
  --bind-device <iface>   Bind BitTorrent traffic to a network interface (e.g. en0)
  --data-dir <dir>        Shoal config & rqbit session directory (default: ~/.shoal)
  --listen-port <port>    rqbit BitTorrent listen port (default: 4240)
  --rqbit-bin <path>      Explicit path to rqbit binary
  --no-rqbit              Do not spawn a managed rqbit process
  -h, --help              Show this help text
`

const VALUE_FLAGS = new Set([
  "--port",
  "--host",
  "--download-dir",
  "--bind-device",
  "--data-dir",
  "--listen-port",
  "--rqbit-bin",
])

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const overrides: Partial<ShoalServerConfig> = {}
  const errors: string[] = []
  let command: CliCommand = "start"
  let i = 0

  if (argv.length > 0 && !argv[0].startsWith("-")) {
    const first = argv[0]
    if (first === "start") {
      command = "start"
      i = 1
    } else if (first === "doctor" || first === "status") {
      command = "doctor"
      i = 1
    } else if (first === "help") {
      command = "help"
      i = 1
    } else if (first === "service") {
      const sub = argv[1]
      if (sub === "install") {
        command = "service-install"
        i = 2
      } else if (sub === "uninstall") {
        command = "service-uninstall"
        i = 2
      } else if (sub === "status") {
        command = "service-status"
        i = 2
      } else {
        errors.push(`Unknown service subcommand "${sub ?? ""}". Expected install, uninstall, or status.`)
        return { command: "help", overrides, errors }
      }
    } else {
      errors.push(`Unknown command "${first}".`)
      return { command: "help", overrides, errors }
    }
  }

  for (; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === "-h" || token === "--help") {
      return { command: "help", overrides, errors }
    }
    if (token === "--no-rqbit") {
      overrides.managedRqbit = false
      continue
    }

    let flag = token
    let value: string | undefined
    const eqIndex = token.indexOf("=")
    if (eqIndex !== -1) {
      flag = token.slice(0, eqIndex)
      value = token.slice(eqIndex + 1)
    }

    if (!VALUE_FLAGS.has(flag)) {
      errors.push(`Unknown flag "${token}".`)
      continue
    }

    if (value === undefined) {
      const next = argv[i + 1]
      if (next === undefined || next.startsWith("-")) {
        errors.push(`Missing value for flag "${flag}".`)
        continue
      }
      value = next
      i += 1
    }

    switch (flag) {
      case "--port": {
        const parsed = Number(value)
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
          errors.push(`Invalid port "${value}" for --port. Expected 1-65535.`)
        } else {
          overrides.port = parsed
        }
        break
      }
      case "--listen-port": {
        const parsed = Number(value)
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
          errors.push(`Invalid port "${value}" for --listen-port. Expected 1-65535.`)
        } else {
          overrides.rqbitListenPort = parsed
        }
        break
      }
      case "--host":
        overrides.host = value
        break
      case "--download-dir":
        overrides.downloadDir = value
        break
      case "--bind-device":
        overrides.bindDevice = value
        break
      case "--data-dir":
        overrides.dataDir = value
        break
      case "--rqbit-bin":
        overrides.rqbitBin = value
        break
    }
  }

  return { command, overrides, errors }
}

async function buildServiceProgramArgs(dataDir?: string): Promise<string[]> {
  const cliPath = path.resolve(import.meta.dirname, "cli.ts")
  const bunPath = await resolveStableBunPath(process.execPath)
  const args = [bunPath, "run", cliPath, "start"]
  // Only pin --data-dir in the plist when non-default; all other overrides are saved to
  // config.json so edits made later in the Shoal Engine UI persist across Mac mini reboots.
  if (dataDir !== undefined) args.push("--data-dir", dataDir)
  return args
}

async function runDoctor(overrides: Partial<ShoalServerConfig>): Promise<number> {
  const config = await loadServerConfig(overrides)
  const configPath = getConfigPath(config.dataDir)
  const binaryPath = await discoverRqbitBinary(config.rqbitBin)
  const version = binaryPath ? await probeRqbitVersion(binaryPath) : null
  const interfaces = listNetworkInterfaces()
  const launchStatus = await getLaunchAgentStatus()

  console.log("Shoal Doctor")
  console.log(`  Config path:  ${configPath}`)
  console.log(`  Data dir:     ${config.dataDir}`)
  console.log(`  Download dir: ${config.downloadDir}`)
  console.log(`  Server URL:   http://${config.host}:${config.port}`)
  console.log(`  Managed:      ${config.managedRqbit ? "yes" : "no (external)"}`)
  console.log(`  rqbit binary: ${binaryPath ?? "NOT FOUND (install with: brew install rqbit)"}`)
  if (version) {
    console.log(`  rqbit ver:    ${version}`)
  }
  console.log(`  Bind device:  ${config.bindDevice || "(OS default)"}`)

  console.log("  Network interfaces:")
  if (interfaces.length === 0) {
    console.log("    (none detected)")
  } else {
    for (const iface of interfaces) {
      console.log(`    - ${iface.name} (${iface.familySummary}): ${iface.addresses.join(", ")}`)
    }
  }

  console.log("  launchd service:")
  console.log(`    Label:     ${launchStatus.label}`)
  console.log(`    Plist:     ${launchStatus.plistPath}`)
  console.log(`    Installed: ${launchStatus.installed ? "yes" : "no"}`)
  console.log(`    Loaded:    ${launchStatus.loaded ? "yes" : "no"}`)
  if (launchStatus.pid !== null) console.log(`    PID:       ${launchStatus.pid}`)
  if (launchStatus.state) console.log(`    State:     ${launchStatus.state}`)
  if (launchStatus.detail) console.log(`    Detail:    ${launchStatus.detail}`)

  return 0
}

export async function runCli(argv: string[] = process.argv.slice(2), hooks?: CliHooks): Promise<number> {
  const parsed = parseCliArgs(argv)
  if (parsed.errors.length > 0) {
    for (const err of parsed.errors) {
      console.error(`Error: ${err}`)
    }
    console.error("\nRun `shoal help` for usage information.")
    return 1
  }

  if (parsed.command === "help") {
    console.log(HELP_TEXT.trimEnd())
    return 0
  }

  const patchCheck = validateServerConfigPatch(parsed.overrides)
  if (!patchCheck.ok) {
    console.error(`Error: ${patchCheck.error}`)
    return 1
  }

  switch (parsed.command) {
    case "doctor":
      return runDoctor(patchCheck.patch)

    case "service-status": {
      const status = await getLaunchAgentStatus()
      console.log(`Label:     ${status.label}`)
      console.log(`Supported: ${status.supported ? "yes" : "no"}`)
      console.log(`Plist:     ${status.plistPath}`)
      console.log(`Installed: ${status.installed ? "yes" : "no"}`)
      console.log(`Loaded:    ${status.loaded ? "yes" : "no"}`)
      if (status.pid !== null) console.log(`PID:       ${status.pid}`)
      if (status.state) console.log(`State:     ${status.state}`)
      if (status.detail) console.log(`Detail:    ${status.detail}`)
      return 0
    }

    case "service-install": {
      const envOverrides = readEnvOverrides()
      const config = await loadServerConfig(patchCheck.patch)
      if (Object.keys(patchCheck.patch).length > 0 || Object.keys(envOverrides).length > 0) {
        await saveServerConfig(config, config.dataDir)
      }
      const defaultDataDir = path.resolve(expandHomeDir(getDefaultServerConfig().dataDir))
      const effectiveDataDir = path.resolve(expandHomeDir(config.dataDir))
      const pinnedDataDir = effectiveDataDir !== defaultDataDir ? effectiveDataDir : undefined
      const result = await installLaunchAgent({
        programArgs: await buildServiceProgramArgs(pinnedDataDir),
        workingDirectory: path.resolve(import.meta.dirname, "../../.."),
        logDir: path.join(config.dataDir, "logs"),
      })
      console.log(`Installed launchd service ${result.label}`)
      console.log(`  Plist:  ${result.plistPath}`)
      console.log(`  Domain: ${result.domain}`)
      console.log(`  Config: ${getConfigPath(config.dataDir)}`)
      return 0
    }

    case "service-uninstall": {
      const result = await uninstallLaunchAgent()
      console.log(`Uninstalled launchd service ${result.label}`)
      console.log(`  Plist removed: ${result.removed ? "yes" : "no"} (${result.plistPath})`)
      return 0
    }

    case "start": {
      if (hooks?.startServer) {
        const config = await loadServerConfig(patchCheck.patch)
        await hooks.startServer(config)
        return 0
      }

      const mod = (await import("./index.ts")) as {
        startShoalServer?: (cfg?: Partial<ShoalServerConfig>) => Promise<unknown>
      }
      if (typeof mod.startShoalServer === "function") {
        await mod.startShoalServer(patchCheck.patch)
        return 0
      }

      console.error("apps/server/src/index.ts does not export startShoalServer yet.")
      return 1
    }
  }
}

if (import.meta.main) {
  runCli().then((code) => {
    if (code !== 0) process.exit(code)
  }).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  })
}
