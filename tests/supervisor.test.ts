import { describe, expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { parseCliArgs } from "../apps/server/src/cli.ts"
import {
  getDefaultServerConfig,
  listNetworkInterfaces,
  loadServerConfig,
  readEnvOverrides,
  rqbitUrlFromConfig,
  saveServerConfig,
  validateServerConfigPatch,
} from "../apps/server/src/config.ts"
import { DriveNotMountedError } from "../apps/server/src/drives.ts"
import { generateLaunchAgentPlist, LAUNCH_AGENT_LABEL } from "../apps/server/src/service.ts"
import {
  buildRqbitArgs,
  discoverRqbitBinary,
  RqbitSupervisor,
} from "../apps/server/src/supervisor.ts"

describe("buildRqbitArgs", () => {
  test("places global flags strictly before `server start` and session/download args after", () => {
    const config = {
      ...getDefaultServerConfig(),
      dataDir: "/tmp/shoal-data",
      downloadDir: "/tmp/shoal-downloads",
      rqbitListenAddr: "127.0.0.1:3030",
      rqbitListenPort: 4240,
      bindDevice: "en0",
      fastresume: true,
      disableUpnp: true,
      ipv4Only: true,
      peerLimit: 120,
      extraArgs: ["--log-level", "debug"],
    }

    const args = buildRqbitArgs(config)
    const serverIdx = args.indexOf("server")
    expect(serverIdx).toBeGreaterThan(0)
    expect(args[serverIdx + 1]).toBe("start")

    const before = args.slice(0, serverIdx)
    const after = args.slice(serverIdx + 2)

    expect(before).toEqual([
      "--http-api-listen-addr",
      "127.0.0.1:3030",
      "--listen-port",
      "4240",
      "--bind-device",
      "en0",
      "--ipv4-only",
      "--disable-upnp-port-forward",
      "--peer-limit",
      "120",
      "--log-level",
      "debug",
    ])

    expect(after).toEqual([
      "--fastresume",
      "--persistence-location",
      path.join("/tmp/shoal-data", "rqbit-session"),
      path.resolve("/tmp/shoal-downloads"),
    ])
  })

  test("omits optional flags when disabled or empty", () => {
    const config = {
      ...getDefaultServerConfig(),
      dataDir: "/tmp/shoal-data",
      downloadDir: "/tmp/shoal-downloads",
      bindDevice: "   ",
      fastresume: false,
      disableUpnp: false,
      ipv4Only: false,
      peerLimit: null,
      extraArgs: [],
    }

    const args = buildRqbitArgs(config)
    expect(args).not.toContain("--bind-device")
    expect(args).not.toContain("--ipv4-only")
    expect(args).not.toContain("--disable-upnp-port-forward")
    expect(args).not.toContain("--peer-limit")
    expect(args).not.toContain("--fastresume")
    expect(args).toEqual([
      "--http-api-listen-addr",
      "127.0.0.1:3032",
      "--listen-port",
      "4240",
      "server",
      "start",
      "--persistence-location",
      path.join("/tmp/shoal-data", "rqbit-session"),
      path.resolve("/tmp/shoal-downloads"),
    ])
  })
})

describe("validateServerConfigPatch", () => {
  test("accepts valid config patches", () => {
    const result = validateServerConfigPatch({
      host: "127.0.0.1",
      port: 3031,
      rqbitListenPort: 51413,
      bindDevice: "en0",
      downloadDir: "/Users/test/Downloads",
      managedRqbit: true,
      fastresume: false,
      disableUpnp: true,
      ipv4Only: false,
      peerLimit: 200,
      extraArgs: ["--foo", "bar"],
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch.bindDevice).toBe("en0")
      expect(result.patch.port).toBe(3031)
      expect(result.patch.peerLimit).toBe(200)
    }
  })

  test("rejects invalid ports, unsafe bindDevice, and bad field types", () => {
    expect(validateServerConfigPatch({ port: 0 }).ok).toBe(false)
    expect(validateServerConfigPatch({ port: 65536 }).ok).toBe(false)
    expect(validateServerConfigPatch({ port: 3.14 }).ok).toBe(false)
    expect(validateServerConfigPatch({ rqbitListenPort: -1 }).ok).toBe(false)
    expect(validateServerConfigPatch({ rqbitListenPort: 70000 }).ok).toBe(false)
    expect(validateServerConfigPatch({ bindDevice: "en0; rm -rf /" }).ok).toBe(false)
    expect(validateServerConfigPatch({ bindDevice: "en0 && id" }).ok).toBe(false)
    expect(validateServerConfigPatch({ bindDevice: "../en0" }).ok).toBe(false)
    expect(validateServerConfigPatch({ downloadDir: "   " }).ok).toBe(false)
    expect(validateServerConfigPatch({ managedRqbit: "true" }).ok).toBe(false)
    expect(validateServerConfigPatch({ peerLimit: 0 }).ok).toBe(false)
    expect(validateServerConfigPatch({ extraArgs: ["--ok", 123] }).ok).toBe(false)
    expect(validateServerConfigPatch({ rqbitListenAddr: ":3032" }).ok).toBe(false)
    expect(validateServerConfigPatch({ rqbitListenAddr: "http://127.0.0.1:3032" }).ok).toBe(false)
    expect(validateServerConfigPatch(null).ok).toBe(false)
  })

  test("accepts safe interface names including empty string", () => {
    for (const iface of ["", "en0", "utun4", "eth0.10", "vlan:1", "br_0"]) {
      const res = validateServerConfigPatch({ bindDevice: iface })
      expect(res.ok).toBe(true)
    }
  })
})

describe("config persistence and helpers", () => {
  test("saves and loads config round-trip", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "shoal-cfg-"))
    try {
      const cfg = {
        ...getDefaultServerConfig(),
        dataDir: tmpDir,
        downloadDir: path.join(tmpDir, "downloads"),
        port: 4040,
        bindDevice: "en0",
        peerLimit: 80,
      }
      await saveServerConfig(cfg, tmpDir)
      const loaded = await loadServerConfig({ dataDir: tmpDir })
      expect(loaded.port).toBe(4040)
      expect(loaded.bindDevice).toBe("en0")
      expect(loaded.peerLimit).toBe(80)
      expect(loaded.downloadDir).toBe(path.join(tmpDir, "downloads"))
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  test("loads valid fields from config.json even when an unrelated field is invalid", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "shoal-partial-cfg-"))
    try {
      await fs.writeFile(
        path.join(tmpDir, "config.json"),
        JSON.stringify({
          bindDevice: "en0",
          port: 99999,
          peerLimit: 150,
          rqbitListenAddr: "http://bad-scheme:3032",
        }),
        "utf8"
      )
      const loaded = await loadServerConfig({ dataDir: tmpDir })
      expect(loaded.bindDevice).toBe("en0")
      expect(loaded.peerLimit).toBe(150)
      expect(loaded.port).toBe(3031)
      expect(loaded.rqbitListenAddr).toBe("127.0.0.1:3032")
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  test("readEnvOverrides supports PORT fallback and SHOAL_PEER_LIMIT", () => {
    const env1 = readEnvOverrides({ PORT: "4321", SHOAL_PEER_LIMIT: "120" })
    expect(env1.port).toBe(4321)
    expect(env1.peerLimit).toBe(120)

    const env2 = readEnvOverrides({ SHOAL_PORT: "5555", PORT: "4321", SHOAL_PEER_LIMIT: "null" })
    expect(env2.port).toBe(5555)
    expect(env2.peerLimit).toBeNull()

    const env3 = readEnvOverrides({ SHOAL_BIND_DEVICE: "en0; rm -rf /", SHOAL_PEER_LIMIT: "-5" })
    expect(env3.bindDevice).toBeUndefined()
    expect(env3.peerLimit).toBeUndefined()
  })

  test("rqbitUrlFromConfig converts listen addresses cleanly", () => {
    expect(rqbitUrlFromConfig({ rqbitListenAddr: "127.0.0.1:3030" })).toBe("http://127.0.0.1:3030")
    expect(rqbitUrlFromConfig({ rqbitListenAddr: "0.0.0.0:3030" })).toBe("http://127.0.0.1:3030")
    expect(rqbitUrlFromConfig({ rqbitListenAddr: "[::]:3030" })).toBe("http://127.0.0.1:3030")
    expect(rqbitUrlFromConfig({ rqbitListenAddr: "192.168.1.25:4040" })).toBe("http://192.168.1.25:4040")
  })
})

describe("generateLaunchAgentPlist", () => {
  test("produces valid XML with proper escaping and PATH", () => {
    const plist = generateLaunchAgentPlist({
      programArgs: ["/opt/homebrew/bin/bun", "run", "/app/server/cli.ts", "start", "--download-dir", "/tmp/A&B <C> \"D\" 'E'"],
      workingDirectory: "/app/shoal",
      logDir: "/Users/test/.shoal/logs",
      env: { SHOAL_TAG: "x&y" },
    })

    expect(plist).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(plist).toContain('<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"')
    expect(plist).toContain(`<string>${LAUNCH_AGENT_LABEL}</string>`)
    expect(plist).toContain("<key>RunAtLoad</key>\n  <true/>")
    expect(plist).toContain("<key>KeepAlive</key>\n  <true/>")
    expect(plist).toContain("<string>/Users/test/.shoal/logs/shoal.out.log</string>")
    expect(plist).toContain("<string>/Users/test/.shoal/logs/shoal.err.log</string>")
    expect(plist).toContain("/tmp/A&amp;B &lt;C&gt; &quot;D&quot; &apos;E&apos;")
    expect(plist).toContain("<key>SHOAL_TAG</key>\n    <string>x&amp;y</string>")
    expect(plist).toContain("/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin")
    expect(plist).toContain(path.join(os.homedir(), ".bun", "bin"))
    expect(plist).toContain(path.join(os.homedir(), ".shoal", "bin"))
    expect(plist).toContain(path.join(os.homedir(), ".cargo", "bin"))
  })
})

describe("parseCliArgs", () => {
  test("defaults to start and parses flags cleanly", () => {
    const parsed = parseCliArgs([
      "--port",
      "3099",
      "--host=127.0.0.1",
      "--download-dir",
      "/tmp/dl",
      "--bind-device",
      "en0",
      "--data-dir",
      "/tmp/data",
      "--listen-port",
      "5000",
      "--rqbit-bin",
      "/opt/homebrew/bin/rqbit",
      "--no-rqbit",
    ])
    expect(parsed.errors).toEqual([])
    expect(parsed.command).toBe("start")
    expect(parsed.overrides).toEqual({
      port: 3099,
      host: "127.0.0.1",
      downloadDir: "/tmp/dl",
      bindDevice: "en0",
      dataDir: "/tmp/data",
      rqbitListenPort: 5000,
      rqbitBin: "/opt/homebrew/bin/rqbit",
      managedRqbit: false,
    })
  })

  test("parses subcommands and help flags", () => {
    expect(parseCliArgs(["start"]).command).toBe("start")
    expect(parseCliArgs(["service", "install"]).command).toBe("service-install")
    expect(parseCliArgs(["service", "uninstall"]).command).toBe("service-uninstall")
    expect(parseCliArgs(["service", "status"]).command).toBe("service-status")
    expect(parseCliArgs(["doctor"]).command).toBe("doctor")
    expect(parseCliArgs(["status"]).command).toBe("doctor")
    expect(parseCliArgs(["help"]).command).toBe("help")
    expect(parseCliArgs(["--help"]).command).toBe("help")
    expect(parseCliArgs(["-h"]).command).toBe("help")
  })

  test("reports errors for invalid commands, flags, and ports", () => {
    expect(parseCliArgs(["service", "bogus"]).errors.length).toBeGreaterThan(0)
    expect(parseCliArgs(["--unknown"]).errors.length).toBeGreaterThan(0)
    expect(parseCliArgs(["--port"]).errors.length).toBeGreaterThan(0)
    expect(parseCliArgs(["--port", "99999"]).errors.length).toBeGreaterThan(0)
  })
})

describe("listNetworkInterfaces", () => {
  test("returns structured non-internal interfaces", () => {
    const interfaces = listNetworkInterfaces()
    expect(Array.isArray(interfaces)).toBe(true)
    for (const iface of interfaces) {
      expect(typeof iface.name).toBe("string")
      expect(iface.name.length).toBeGreaterThan(0)
      expect(Array.isArray(iface.addresses)).toBe(true)
      expect(iface.addresses.length).toBeGreaterThan(0)
      expect(["IPv4", "IPv6", "IPv4/IPv6", "unknown"]).toContain(iface.familySummary)
    }
  })
})

describe("discoverRqbitBinary and RqbitSupervisor", () => {
  test("discovers executable explicit binary and ignores non-executable file", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "shoal-bin-"))
    try {
      const execPath = path.join(tmpDir, "fake-rqbit")
      await fs.writeFile(execPath, "#!/bin/sh\necho rqbit 0.0.0-test\n", { mode: 0o755 })
      expect(await discoverRqbitBinary(execPath)).toBe(execPath)

      const nonExecPath = path.join(tmpDir, "non-exec-rqbit")
      await fs.writeFile(nonExecPath, "not executable", { mode: 0o644 })
      const found = await discoverRqbitBinary(nonExecPath)
      expect(found).not.toBe(nonExecPath)
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  test("sets external state when managedRqbit is false", async () => {
    const supervisor = new RqbitSupervisor({
      ...getDefaultServerConfig(),
      managedRqbit: false,
    })
    const status = await supervisor.start()
    expect(status.state).toBe("external")
    expect(status.managed).toBe(false)
    expect(status.pid).toBeNull()
    await supervisor.stop()
  })

  test("sets missing-binary state deterministically without spawning rqbit", async () => {
    const supervisor = new RqbitSupervisor(
      {
        ...getDefaultServerConfig(),
        managedRqbit: true,
        rqbitBin: "/nonexistent/path/to/rqbit",
      },
      {
        discoverBinary: async () => null,
      }
    )
    const status = await supervisor.start()
    expect(status.state).toBe("missing-binary")
    expect(status.pid).toBeNull()
    expect(status.lastError).toContain("brew install rqbit")
    await supervisor.stop()
  })

  test("sets error state and schedules retry when downloadDir drive is unmounted", async () => {
    let mountChecks = 0
    const supervisor = new RqbitSupervisor(
      {
        ...getDefaultServerConfig(),
        managedRqbit: true,
        downloadDir: "/Volumes/WD_BLACK/Downloads",
      },
      {
        discoverBinary: async () => "/fake/bin/rqbit",
        assertDriveMounted: async () => {
          mountChecks += 1
          throw new DriveNotMountedError({
            mounted: false,
            mountRoot: "/Volumes/WD_BLACK",
            driveName: "WD_BLACK",
          })
        },
        backoffDelaysMs: [25, 25],
      }
    )

    try {
      const status = await supervisor.start()
      expect(status.state).toBe("error")
      expect(status.pid).toBeNull()
      expect(status.lastError).toContain('External drive "WD_BLACK" is not connected')
      expect(mountChecks).toBe(1)

      // Wait for scheduled retry to fire automatically.
      await new Promise((resolve) => setTimeout(resolve, 90))
      expect(mountChecks).toBeGreaterThanOrEqual(2)
    } finally {
      await supervisor.stop()
    }
  })
})
