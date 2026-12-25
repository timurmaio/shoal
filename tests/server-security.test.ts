import { afterEach, describe, expect, test } from "bun:test"
import fs from "node:fs/promises"
import type { IncomingMessage, ServerResponse } from "node:http"
import os from "node:os"
import path from "node:path"
import { Readable } from "node:stream"
import { getDefaultServerConfig } from "../apps/server/src/config.ts"
import {
  handleMoveTorrent,
  handleShoalApiRequest,
  readShoalState,
  setShoalRuntimeContext,
  stopWatchFolder,
  updateShoalState,
} from "../apps/server/src/middleware.ts"
import { RqbitSupervisor } from "../apps/server/src/supervisor.ts"

interface InvokeOptions {
  body?: unknown
  rawBody?: string | Buffer
  headers?: Record<string, string>
}

async function invoke(method: string, url: string, opts: InvokeOptions = {}) {
  const payload =
    opts.rawBody !== undefined
      ? typeof opts.rawBody === "string"
        ? Buffer.from(opts.rawBody)
        : opts.rawBody
      : opts.body !== undefined
        ? Buffer.from(JSON.stringify(opts.body))
        : Buffer.alloc(0)

  const req = Readable.from(payload.length > 0 ? [payload] : []) as unknown as IncomingMessage
  req.method = method
  req.url = url
  const headers: Record<string, string> = {}
  if (opts.body !== undefined && !opts.headers?.["content-type"]) {
    headers["content-type"] = "application/json"
  }
  if (opts.headers) {
    for (const [k, v] of Object.entries(opts.headers)) {
      headers[k.toLowerCase()] = v
    }
  }
  req.headers = headers

  let statusCode = 200
  let rawBody = ""
  let ended = false
  const resHeaders: Record<string, string> = {}
  const res = {
    get statusCode() {
      return statusCode
    },
    set statusCode(code: number) {
      statusCode = code
    },
    get writableEnded() {
      return ended
    },
    get headersSent() {
      return ended
    },
    setHeader(key: string, value: string) {
      resHeaders[key.toLowerCase()] = value
    },
    write(chunk: string | Buffer) {
      rawBody += chunk.toString()
      return true
    },
    end(chunk?: string | Buffer) {
      if (chunk) rawBody += chunk.toString()
      ended = true
    },
    on() {},
    once() {},
    off() {},
  } as unknown as ServerResponse

  const handled = await handleShoalApiRequest(req, res)
  let json: Record<string, unknown> | null = null
  if (rawBody) {
    try {
      json = JSON.parse(rawBody) as Record<string, unknown>
    } catch {
      json = null
    }
  }
  return { handled, statusCode, headers: resHeaders, rawBody, json }
}

const originalFetch = globalThis.fetch
const tempDirs: string[] = []

afterEach(async () => {
  globalThis.fetch = originalFetch
  stopWatchFolder()
  setShoalRuntimeContext({})
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe("engine config allowlist", () => {
  test("rejects privileged fields with 400 and accepts UI-safe fields with ~ expansion", async () => {
    const tmpDir = await makeTempDir("shoal-sec-cfg-")
    const supervisor = new RqbitSupervisor(
      {
        ...getDefaultServerConfig(),
        dataDir: tmpDir,
        downloadDir: path.join(tmpDir, "downloads"),
        managedRqbit: false,
      },
      { discoverBinary: async () => null }
    )

    setShoalRuntimeContext({
      dataDir: tmpDir,
      defaultRqbitUrl: "http://127.0.0.1:3032",
      supervisor,
    })

    for (const forbidden of [
      { rqbitBin: "/bin/sh" },
      { extraArgs: ["--evil"] },
      { dataDir: "/tmp/other" },
      { host: "0.0.0.0" },
      { port: 9999 },
      { rqbitListenAddr: "0.0.0.0:3032" },
      { managedRqbit: true },
    ]) {
      const res = await invoke("PUT", "/api/shoal/engine/config", { body: forbidden })
      expect(res.handled).toBe(true)
      expect(res.statusCode).toBe(400)
      expect(res.json?.ok).toBe(false)
    }

    const okRes = await invoke("PUT", "/api/shoal/engine/config", {
      body: {
        downloadDir: "~/Downloads",
        bindDevice: "en0",
        rqbitListenPort: 51413,
        fastresume: false,
        disableUpnp: true,
        ipv4Only: true,
        peerLimit: 150,
      },
    })
    expect(okRes.statusCode).toBe(200)
    expect(okRes.json?.ok).toBe(true)
    const updatedCfg = supervisor.getConfig()
    expect(updatedCfg.downloadDir).toBe(path.join(os.homedir(), "Downloads"))
    expect(updatedCfg.bindDevice).toBe("en0")
    expect(updatedCfg.rqbitListenPort).toBe(51413)
    expect(updatedCfg.peerLimit).toBe(150)

    await supervisor.stop()
  })
})

describe("SSRF & URL authority injection protection", () => {
  test("blocks /api/rqbit@attacker.com authority injection and double-slash origin escape", async () => {
    const resAt = await invoke("GET", "/api/rqbit@attacker.com/torrents")
    expect(resAt.handled).toBe(false)

    const resDoubleSlash = await invoke("GET", "/api/rqbit//attacker.com/torrents")
    expect(resDoubleSlash.handled).toBe(true)
    expect(resDoubleSlash.statusCode).toBe(400)
  })

  test("ignores X-Rqbit-Url when managedRqbit is true and routes to managed defaultRqbitUrl", async () => {
    const requestedUrls: string[] = []
    globalThis.fetch = (async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      requestedUrls.push(url)
      return new Response(JSON.stringify({ source: "managed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    }) as typeof fetch

    const tmpDir = await makeTempDir("shoal-sec-ssrf-")
    const supervisor = new RqbitSupervisor(
      {
        ...getDefaultServerConfig(),
        dataDir: tmpDir,
        managedRqbit: true,
      },
      { discoverBinary: async () => null }
    )
    setShoalRuntimeContext({
      dataDir: tmpDir,
      defaultRqbitUrl: "http://127.0.0.1:3032",
      supervisor,
    })

    const res = await invoke("GET", "/api/rqbit/torrents", {
      headers: { "x-rqbit-url": "http://169.254.169.254" },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json?.source).toBe("managed")
    expect(requestedUrls).toEqual(["http://127.0.0.1:3032/torrents"])
  })

  test("rejects non-http(s) X-Rqbit-Url in external mode", async () => {
    const res = await invoke("GET", "/api/rqbit/torrents", {
      headers: { "x-rqbit-url": "file:///etc/passwd" },
    })
    expect(res.statusCode).toBe(400)
  })
})

describe("CSRF, Content-Type, body limits & method handling", () => {
  test("rejects cross-origin Origin with 403 and allows localhost/127.0.0.1 equivalence", async () => {
    const tmpDir = await makeTempDir("shoal-sec-csrf-")
    setShoalRuntimeContext({ dataDir: tmpDir })

    const blocked = await invoke("PUT", "/api/shoal/state", {
      body: { tags: [] },
      headers: {
        origin: "https://evil.example",
        host: "localhost:3031",
      },
    })
    expect(blocked.statusCode).toBe(403)

    const allowed = await invoke("PUT", "/api/shoal/state", {
      body: { tags: [] },
      headers: {
        origin: "http://localhost:3031",
        host: "127.0.0.1:3031",
      },
    })
    expect(allowed.statusCode).toBe(200)
  })

  test("rejects non-JSON Content-Type on JSON body routes with 415", async () => {
    const tmpDir = await makeTempDir("shoal-sec-ct-")
    setShoalRuntimeContext({ dataDir: tmpDir })

    const resState = await invoke("PUT", "/api/shoal/state", {
      rawBody: '{"tags":[]}',
      headers: { "content-type": "text/plain" },
    })
    expect(resState.statusCode).toBe(415)

    const resMkdir = await invoke("POST", "/api/shoal/fs/mkdir", {
      rawBody: JSON.stringify({ parentPath: tmpDir, name: "sub" }),
      headers: { "content-type": "text/plain" },
    })
    expect(resMkdir.statusCode).toBe(415)

    const resMove = await invoke("POST", "/api/shoal/move", {
      rawBody: JSON.stringify({ torrentId: 1, targetFolder: tmpDir }),
      headers: { "content-type": "text/plain" },
    })
    expect(resMove.statusCode).toBe(415)
  })

  test("rejects oversized JSON body (> 2 MiB) with 413 and non-object state with 400", async () => {
    const tmpDir = await makeTempDir("shoal-sec-limit-")
    setShoalRuntimeContext({ dataDir: tmpDir })

    const huge = Buffer.alloc(2 * 1024 * 1024 + 64, "a")
    const resBig = await invoke("PUT", "/api/shoal/state", {
      rawBody: huge,
      headers: { "content-type": "application/json" },
    })
    expect(resBig.statusCode).toBe(413)

    for (const invalid of ["null", "[]", '"hello"', "42"]) {
      const resBad = await invoke("PUT", "/api/shoal/state", {
        rawBody: invalid,
        headers: { "content-type": "application/json" },
      })
      expect(resBad.statusCode).toBe(400)
    }
  })

  test("returns 405 for unsupported methods on /api/shoal/* routes and includes automationActive in health", async () => {
    expect((await invoke("POST", "/api/shoal/health")).statusCode).toBe(405)
    expect((await invoke("DELETE", "/api/shoal/state")).statusCode).toBe(405)
    expect((await invoke("GET", "/api/shoal/move")).statusCode).toBe(405)

    const health = await invoke("GET", "/api/shoal/health")
    expect(health.statusCode).toBe(200)
    expect(health.json?.automationActive).toBe(false)
  })
})

describe("sensitive filesystem path guard", () => {
  test("rejects ~/.ssh and ~/Library/LaunchAgents across fs/list, fs/mkdir, move, and watch", async () => {
    const tmpDir = await makeTempDir("shoal-sec-paths-")
    setShoalRuntimeContext({ dataDir: tmpDir })

    const sshPath = path.join(os.homedir(), ".ssh")
    const launchAgents = path.join(os.homedir(), "Library", "LaunchAgents")

    expect(
      (await invoke("GET", `/api/shoal/fs/list?path=${encodeURIComponent(sshPath)}`)).statusCode
    ).toBe(403)
    expect(
      (await invoke("GET", `/api/shoal/fs/list?path=${encodeURIComponent(launchAgents)}`)).statusCode
    ).toBe(403)

    expect(
      (
        await invoke("POST", "/api/shoal/fs/mkdir", {
          body: { parentPath: sshPath, name: "test" },
        })
      ).statusCode
    ).toBe(403)

    expect(
      (
        await invoke("POST", "/api/shoal/move", {
          body: { torrentId: 1, infoHash: "abc", targetFolder: launchAgents },
        })
      ).statusCode
    ).toBe(403)

    expect(
      (
        await invoke("PUT", "/api/shoal/watch", {
          body: {
            enabled: true,
            folder: sshPath,
            pollSeconds: 30,
            deleteAfterAdd: false,
            tagBySubfolder: true,
          },
        })
      ).statusCode
    ).toBe(403)
  })

  test("rejects mkdir directly inside /Volumes or /mnt", async () => {
    const resVolumes = await invoke("POST", "/api/shoal/fs/mkdir", {
      body: { parentPath: "/Volumes", name: "WD_BLACK" },
    })
    expect(resVolumes.statusCode).toBe(400)

    const resMnt = await invoke("POST", "/api/shoal/fs/mkdir", {
      body: { parentPath: "/mnt", name: "nas" },
    })
    expect(resMnt.statusCode).toBe(400)
  })
})

describe("updateShoalState concurrency and watch authHeader preservation", () => {
  test("serializes concurrent updateShoalState calls without clobbering deltas", async () => {
    const tmpDir = await makeTempDir("shoal-sec-state-")
    setShoalRuntimeContext({ dataDir: tmpDir })

    await updateShoalState(() => ({ torrentTags: {}, counter: 0 }))

    await Promise.all([
      updateShoalState((cur) => ({
        ...cur,
        torrentTags: { ...(cur.torrentTags as Record<string, string[]>), hashA: ["tag1"] },
        counter: Number(cur.counter ?? 0) + 1,
      })),
      updateShoalState((cur) => ({
        ...cur,
        torrentTags: { ...(cur.torrentTags as Record<string, string[]>), hashB: ["tag2"] },
        counter: Number(cur.counter ?? 0) + 1,
      })),
      updateShoalState((cur) => ({
        ...cur,
        movedHashes: { hashC: "/downloads/movies" },
        counter: Number(cur.counter ?? 0) + 1,
      })),
    ])

    const finalState = await readShoalState()
    expect(finalState?.counter).toBe(3)
    expect(finalState?.torrentTags).toEqual({
      hashA: ["tag1"],
      hashB: ["tag2"],
    })
    expect(finalState?.movedHashes).toEqual({ hashC: "/downloads/movies" })
  })

  test("writes .shoal-watch.json with 0o600 and preserves authHeader when omitted", async () => {
    const tmpDir = await makeTempDir("shoal-sec-watch-")
    const watchDir = path.join(tmpDir, "watch")
    await fs.mkdir(watchDir, { recursive: true })
    setShoalRuntimeContext({ dataDir: tmpDir })

    const setRes = await invoke("PUT", "/api/shoal/watch", {
      body: {
        enabled: false,
        folder: watchDir,
        pollSeconds: 30,
        deleteAfterAdd: false,
        tagBySubfolder: true,
        authHeader: "Basic c2VjcmV0",
      },
    })
    expect(setRes.statusCode).toBe(200)

    const watchFile = path.join(tmpDir, ".shoal-watch.json")
    const stat = await fs.stat(watchFile)
    expect(stat.mode & 0o777).toBe(0o600)

    // Update config omitting authHeader -> must preserve existing authHeader.
    const updateRes = await invoke("PUT", "/api/shoal/watch", {
      body: {
        enabled: false,
        folder: watchDir,
        pollSeconds: 60,
        deleteAfterAdd: true,
        tagBySubfolder: false,
      },
    })
    expect(updateRes.statusCode).toBe(200)
    const savedAfterOmit = JSON.parse(await fs.readFile(watchFile, "utf8")) as {
      config: { authHeader?: string }
    }
    expect(savedAfterOmit.config.authHeader).toBe("Basic c2VjcmV0")

    // Explicitly passing empty string clears authHeader.
    const clearRes = await invoke("PUT", "/api/shoal/watch", {
      body: {
        enabled: false,
        folder: watchDir,
        pollSeconds: 60,
        deleteAfterAdd: true,
        tagBySubfolder: false,
        authHeader: "",
      },
    })
    expect(clearRes.statusCode).toBe(200)
    const savedAfterClear = JSON.parse(await fs.readFile(watchFile, "utf8")) as {
      config: { authHeader?: string }
    }
    expect(savedAfterClear.config.authHeader).toBeUndefined()
  })
})

describe("crash-safe move guards", () => {
  test("refuses to forget when /metadata fails unless allowMagnetFallback is true", async () => {
    const tmpDir = await makeTempDir("shoal-sec-move-")
    const srcDir = path.join(tmpDir, "src")
    const dstDir = path.join(tmpDir, "dst")
    await fs.mkdir(srcDir, { recursive: true })
    await fs.writeFile(path.join(srcDir, "movie.mkv"), "data")

    let forgetCalled = false
    globalThis.fetch = (async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      const pathname = new URL(url).pathname
      if (pathname === "/torrents/1") {
        return new Response(
          JSON.stringify({
            id: 1,
            info_hash: "deadbeef",
            name: "movie.mkv",
            output_folder: srcDir,
            files: [{ name: "movie.mkv", components: ["movie.mkv"], included: true }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      }
      if (pathname === "/torrents/1/metadata") {
        return new Response("not found", { status: 404 })
      }
      if (pathname === "/torrents/1/forget") {
        forgetCalled = true
        return new Response("{}", { status: 200 })
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch

    setShoalRuntimeContext({ dataDir: tmpDir })

    await expect(
      handleMoveTorrent({
        rqbitUrl: "http://127.0.0.1:3032",
        torrentId: 1,
        infoHash: "deadbeef",
        targetFolder: dstDir,
      })
    ).rejects.toThrow("metadata")
    expect(forgetCalled).toBe(false)
  })

  test("rejects conflicting in-flight move to a different targetFolder with 409", async () => {
    const tmpDir = await makeTempDir("shoal-sec-conflict-")
    const srcDir = path.join(tmpDir, "src")
    const dst1 = path.join(tmpDir, "dst1")
    const dst2 = path.join(tmpDir, "dst2")
    await fs.mkdir(srcDir, { recursive: true })
    await fs.writeFile(path.join(srcDir, "file.bin"), "abc")

    let releaseDetails!: () => void
    const detailsGate = new Promise<void>((resolve) => {
      releaseDetails = resolve
    })

    globalThis.fetch = (async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      const parsed = new URL(url)
      if (parsed.pathname === "/torrents/7") {
        await detailsGate
        return new Response(
          JSON.stringify({
            id: 7,
            info_hash: "cafe0123",
            name: "file.bin",
            output_folder: srcDir,
            files: [{ name: "file.bin", components: ["file.bin"], included: true }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      }
      if (parsed.pathname === "/torrents/7/metadata") {
        return new Response(Buffer.from("d8:announce4:test4:infod4:name8:file.binee"), {
          status: 200,
        })
      }
      if (parsed.pathname === "/torrents/7/stats/v1") {
        return new Response(JSON.stringify({ state: "paused" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      }
      if (parsed.pathname === "/torrents" && parsed.search.includes("overwrite=true")) {
        return new Response(JSON.stringify({ id: 8 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch

    setShoalRuntimeContext({ dataDir: tmpDir })

    const firstMove = handleMoveTorrent({
      rqbitUrl: "http://127.0.0.1:3032",
      torrentId: 7,
      infoHash: "cafe0123",
      targetFolder: dst1,
    })

    const conflictRes = await invoke("POST", "/api/shoal/move", {
      body: {
        rqbitUrl: "http://127.0.0.1:3032",
        torrentId: 7,
        infoHash: "cafe0123",
        targetFolder: dst2,
      },
    })
    expect(conflictRes.statusCode).toBe(409)

    releaseDetails()
    const result = await firstMove
    expect(result.ok).toBe(true)
    expect(result.newId).toBe(8)
    // Verify pending-moves backup was cleaned up on success.
    const backupExists = await fs
      .access(path.join(tmpDir, "pending-moves", "cafe0123.torrent"))
      .then(() => true)
      .catch(() => false)
    expect(backupExists).toBe(false)
  })

  test("refuses move with 409 when destination already contains a same-named folder without touching existing files or forgetting torrent", async () => {
    const tmpDir = await makeTempDir("shoal-sec-collision-")
    const srcDir = path.join(tmpDir, "src")
    const dstDir = path.join(tmpDir, "dst")
    await fs.mkdir(path.join(srcDir, "Subs"), { recursive: true })
    await fs.mkdir(path.join(dstDir, "Subs"), { recursive: true })
    await fs.writeFile(path.join(srcDir, "Subs", "new.srt"), "new-sub")
    await fs.writeFile(path.join(dstDir, "Subs", "keep.srt"), "precious-existing-data")

    const calledEndpoints: string[] = []
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      const parsed = new URL(url)
      calledEndpoints.push(parsed.pathname)
      if (parsed.pathname === "/torrents/9") {
        return new Response(
          JSON.stringify({
            id: 9,
            info_hash: "deadbeef99",
            name: "Movie",
            output_folder: srcDir,
            files: [{ name: "Subs/new.srt", components: ["Subs", "new.srt"], included: true }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      }
      if (parsed.pathname === "/torrents/9/metadata") {
        return new Response(Buffer.from("d8:announce4:test4:infod4:name5:Movieee"), {
          status: 200,
        })
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch

    setShoalRuntimeContext({ dataDir: tmpDir })

    const res = await invoke("POST", "/api/shoal/move", {
      body: {
        rqbitUrl: "http://127.0.0.1:3032",
        torrentId: 9,
        infoHash: "deadbeef99",
        targetFolder: dstDir,
      },
    })
    expect(res.statusCode).toBe(409)
    expect(String(res.json?.error)).toContain('Destination already contains "Subs"')
    // Neither pause nor forget was called, and existing destination data is untouched.
    expect(calledEndpoints).not.toContain("/torrents/9/pause")
    expect(calledEndpoints).not.toContain("/torrents/9/forget")
    expect(await fs.readFile(path.join(dstDir, "Subs", "keep.srt"), "utf8")).toBe(
      "precious-existing-data"
    )
    expect(await fs.readFile(path.join(srcDir, "Subs", "new.srt"), "utf8")).toBe("new-sub")
  })
})
