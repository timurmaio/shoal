import { describe, expect, test } from "bun:test"
import type { IncomingMessage, ServerResponse } from "node:http"
import { Readable } from "node:stream"
import { ShoalAutomationEngine, type MoveTorrentRequest } from "../apps/server/src/automation.ts"
import {
  assertDriveMounted,
  checkMountAvailability,
  DriveNotMountedError,
  extractExternalMountRoot,
  type DriveStatFn,
  type DriveStatResult,
} from "../apps/server/src/drives.ts"
import { handleShoalApiRequest } from "../apps/server/src/middleware.ts"
import type { TorrentListItem } from "../packages/shared/src/index.ts"

function makeStat(dev: number, isDir = true): DriveStatResult {
  return {
    dev,
    isDirectory: () => isDir,
  }
}

describe("extractExternalMountRoot", () => {
  test("detects macOS /Volumes/<Name> roots case-insensitively and nested paths", () => {
    expect(extractExternalMountRoot("/Volumes/WD_BLACK", "darwin")).toEqual({
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
    expect(extractExternalMountRoot("/volumes/WD_BLACK/Downloads/Movies", "darwin")).toEqual({
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
    expect(extractExternalMountRoot("/VOLUMES/WD_BLACK/", "darwin")).toEqual({
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
  })

  test("ignores macOS system pseudo-volumes and internal paths", () => {
    expect(extractExternalMountRoot("/Volumes/Recovery", "darwin")).toBeNull()
    expect(extractExternalMountRoot("/Volumes/Preboot", "darwin")).toBeNull()
    expect(extractExternalMountRoot("/Volumes/VM", "darwin")).toBeNull()
    expect(extractExternalMountRoot("/Volumes/Update", "darwin")).toBeNull()
    expect(extractExternalMountRoot("/Volumes", "darwin")).toBeNull()
    expect(extractExternalMountRoot("/Users/timur/Downloads", "darwin")).toBeNull()
    expect(extractExternalMountRoot("/tmp/shoal", "darwin")).toBeNull()
  })

  test("detects Linux /mnt/<Name> and /media/<user>/<Name> mounts", () => {
    expect(extractExternalMountRoot("/mnt/nas/media", "linux")).toEqual({
      mountRoot: "/mnt/nas",
      driveName: "nas",
    })
    expect(extractExternalMountRoot("/mnt/nas", "linux")).toEqual({
      mountRoot: "/mnt/nas",
      driveName: "nas",
    })
    expect(extractExternalMountRoot("/media/timur/usb/torrents", "linux")).toEqual({
      mountRoot: "/media/timur/usb",
      driveName: "usb",
    })
    expect(extractExternalMountRoot("/media/timur/usb", "linux")).toEqual({
      mountRoot: "/media/timur/usb",
      driveName: "usb",
    })
  })

  test("ignores non-mount Linux paths", () => {
    expect(extractExternalMountRoot("/mnt", "linux")).toBeNull()
    expect(extractExternalMountRoot("/media/timur", "linux")).toBeNull()
    expect(extractExternalMountRoot("/home/timur/Downloads", "linux")).toBeNull()
  })
})

describe("checkMountAvailability", () => {
  test("returns mounted: true when mountStat.dev !== parentStat.dev", async () => {
    const statFn: DriveStatFn = async (targetPath) => {
      if (targetPath === "/Volumes/WD_BLACK") return makeStat(200)
      if (targetPath === "/Volumes") return makeStat(100)
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" })
    }

    const res = await checkMountAvailability("/Volumes/WD_BLACK/Movies", {
      platform: "darwin",
      statFn,
    })
    expect(res).toEqual({
      mounted: true,
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
  })

  test("returns mounted: false when mountRoot throws ENOENT", async () => {
    const statFn: DriveStatFn = async (targetPath) => {
      if (targetPath === "/Volumes") return makeStat(100)
      throw Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" })
    }

    const res = await checkMountAvailability("/Volumes/WD_BLACK/Movies", {
      platform: "darwin",
      statFn,
    })
    expect(res).toEqual({
      mounted: false,
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
  })

  test("returns mounted: false when mountStat.dev === parentStat.dev (stale folder inside /Volumes)", async () => {
    const statFn: DriveStatFn = async (targetPath) => {
      if (targetPath === "/Volumes/WD_BLACK") return makeStat(100)
      if (targetPath === "/Volumes") return makeStat(100)
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" })
    }

    const res = await checkMountAvailability("/Volumes/WD_BLACK/Downloads", {
      platform: "darwin",
      statFn,
    })
    expect(res).toEqual({
      mounted: false,
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
  })

  test("returns mounted: false when mountRoot exists but is not a directory", async () => {
    const statFn: DriveStatFn = async (targetPath) => {
      if (targetPath === "/Volumes/WD_BLACK") return makeStat(200, false)
      if (targetPath === "/Volumes") return makeStat(100, true)
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" })
    }

    const res = await checkMountAvailability("/Volumes/WD_BLACK", {
      platform: "darwin",
      statFn,
    })
    expect(res).toEqual({
      mounted: false,
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
  })

  test("returns mounted: true for normal non-external paths without calling statFn", async () => {
    let calls = 0
    const statFn: DriveStatFn = async () => {
      calls += 1
      return makeStat(100)
    }

    const res = await checkMountAvailability("/Users/timur/Downloads", {
      platform: "darwin",
      statFn,
    })
    expect(res).toEqual({
      mounted: true,
      mountRoot: null,
      driveName: null,
    })
    expect(calls).toBe(0)
  })

  test("detects macOS boot disk via realpath === '/' instead of hardcoding Macintosh HD", async () => {
    let statCalls = 0
    const res = await checkMountAvailability("/Volumes/MacMini SSD/Users/timur/Downloads", {
      platform: "darwin",
      realpathFn: async (p) => (p === "/Volumes/MacMini SSD" ? "/" : p),
      statFn: async () => {
        statCalls += 1
        return makeStat(100)
      },
    })
    expect(res).toEqual({
      mounted: true,
      mountRoot: null,
      driveName: null,
    })
    expect(statCalls).toBe(0)
  })

  test("checks case-insensitive /volumes paths on darwin", async () => {
    const statFn: DriveStatFn = async (targetPath) => {
      if (targetPath === "/Volumes") return makeStat(100)
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" })
    }

    const res = await checkMountAvailability("/volumes/WD_BLACK/Movies", {
      platform: "darwin",
      statFn,
    })
    expect(res).toEqual({
      mounted: false,
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
  })

  test("follows symlinks along path prefixes pointing into an unmounted /Volumes drive", async () => {
    const readlinkFn = async (p: string) => {
      if (p === "/Users/timur/Movies") return "/Volumes/WD_BLACK/Movies"
      throw Object.assign(new Error("EINVAL"), { code: "EINVAL" })
    }
    const statFn: DriveStatFn = async (targetPath) => {
      if (targetPath === "/Volumes") return makeStat(100)
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" })
    }

    const res = await checkMountAvailability("/Users/timur/Movies/SciFi/Dune", {
      platform: "darwin",
      readlinkFn,
      statFn,
    })
    expect(res).toEqual({
      mounted: false,
      mountRoot: "/Volumes/WD_BLACK",
      driveName: "WD_BLACK",
    })
  })
})

describe("assertDriveMounted", () => {
  test("throws readable error when unmounted", async () => {
    const statFn: DriveStatFn = async () => {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" })
    }

    let caught: unknown
    try {
      await assertDriveMounted("/Volumes/WD_BLACK/Movies", {
        platform: "darwin",
        statFn,
      })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(Error)
    expect(caught).toBeInstanceOf(DriveNotMountedError)
    expect((caught as Error).message).toBe(
      'External drive "WD_BLACK" is not connected (/Volumes/WD_BLACK)'
    )
  })

  test("resolves when drive is mounted", async () => {
    const statFn: DriveStatFn = async (targetPath) => {
      if (targetPath === "/Volumes/WD_BLACK") return makeStat(200)
      return makeStat(100)
    }

    await expect(
      assertDriveMounted("/Volumes/WD_BLACK/Movies", {
        platform: "darwin",
        statFn,
      })
    ).resolves.toBeUndefined()
  })
})

describe("ShoalAutomationEngine drive mount safety", () => {
  test("skips auto-move and deduplicates warning while disconnected, then moves once reconnected", async () => {
    let mounted = false
    const moveCalls: MoveTorrentRequest[] = []
    let state: Record<string, unknown> = {
      tags: [
        {
          id: "tag-movies",
          name: "Movies",
          color: "#0ea5a4",
          targetFolder: "/Volumes/WD_BLACK/Movies",
          autoMoveOnComplete: true,
          matchPattern: "",
        },
      ],
      torrentTags: {
        "hash-ext": ["tag-movies"],
      },
      moveHistory: [],
      movedHashes: {},
    }

    const torrent: TorrentListItem = {
      id: 7,
      info_hash: "hash-ext",
      name: "Movie.mkv",
      output_folder: "/Users/timur/Downloads",
      total_pieces: 10,
      stats: {
        state: "live",
        error: null,
        file_progress: [],
        progress_bytes: 1000,
        finished: true,
        total_bytes: 1000,
        live: null,
      },
    }

    const fetchFn: typeof fetch = (async () =>
      new Response(JSON.stringify({ torrents: [torrent] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch

    const engine = new ShoalAutomationEngine({
      getRqbitUrl: () => "http://127.0.0.1:3030",
      readState: async () => structuredClone(state),
      writeState: async (next) => {
        state = structuredClone(next)
      },
      moveTorrent: async (req) => {
        moveCalls.push(req)
        return {
          ok: true,
          newId: 107,
          fromFolder: torrent.output_folder,
          toFolder: req.targetFolder,
          movedCount: 1,
        }
      },
      checkMountAvailability: async () => ({
        mounted,
        mountRoot: "/Volumes/WD_BLACK",
        driveName: "WD_BLACK",
      }),
      fetchFn,
      now: () => 1_700_000_000_000,
    })

    // Tick 1 while disconnected: skip move, record 1 clean error action.
    await engine.tick()
    expect(moveCalls.length).toBe(0)
    const actionsAfterTick1 = engine.getStatus().recentActions
    expect(actionsAfterTick1.length).toBe(1)
    expect(actionsAfterTick1[0].kind).toBe("error")
    expect(actionsAfterTick1[0].detail).toBe(
      'Drive "WD_BLACK" is disconnected — skipped auto-move to /Volumes/WD_BLACK/Movies'
    )

    // Tick 2 while still disconnected: still skipped, no duplicate warning.
    await engine.tick()
    expect(moveCalls.length).toBe(0)
    expect(engine.getStatus().recentActions.length).toBe(1)

    // Reconnect drive: tick 3 clears warning state and performs auto-move.
    mounted = true
    await engine.tick()
    expect(moveCalls.length).toBe(1)
    expect(moveCalls[0].targetFolder).toBe("/Volumes/WD_BLACK/Movies")
    expect(engine.getStatus().recentActions[0].kind).toBe("auto-move")
  })
})

function invokeMiddleware(method: string, url: string, body?: unknown) {
  const payload = body !== undefined ? JSON.stringify(body) : ""
  const req = Readable.from(payload ? [Buffer.from(payload)] : []) as unknown as IncomingMessage
  req.method = method
  req.url = url
  req.headers = body !== undefined ? { "content-type": "application/json" } : {}

  let statusCode = 200
  let rawBody = ""
  const headers: Record<string, string> = {}
  const res = {
    get statusCode() {
      return statusCode
    },
    set statusCode(code: number) {
      statusCode = code
    },
    setHeader(key: string, value: string) {
      headers[key.toLowerCase()] = value
    },
    end(chunk?: string | Buffer) {
      if (chunk) rawBody += chunk.toString()
    },
  } as unknown as ServerResponse

  return handleShoalApiRequest(req, res).then((handled) => ({
    handled,
    statusCode,
    headers,
    json: rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null,
  }))
}

describe("middleware unmounted external drive guards", () => {
  const unmountedRoot =
    process.platform === "darwin"
      ? "/Volumes/__shoal_unmounted_test_drive__"
      : process.platform === "linux"
        ? "/mnt/__shoal_unmounted_test_drive__"
        : null

  if (unmountedRoot) {
    const targetPath = `${unmountedRoot}/Movies`

    test("GET /api/shoal/disk returns mounted: false with zeroed stats instead of root disk space", async () => {
      const res = await invokeMiddleware(
        "GET",
        `/api/shoal/disk?path=${encodeURIComponent(targetPath)}`
      )
      expect(res.handled).toBe(true)
      expect(res.statusCode).toBe(200)
      expect(res.json).toEqual({
        ok: true,
        path: targetPath,
        totalBytes: 0,
        freeBytes: 0,
        availableBytes: 0,
        usedPercent: 0,
        mounted: false,
        mountRoot: unmountedRoot,
        driveName: "__shoal_unmounted_test_drive__",
      })
    })

    test("POST /api/shoal/fs/mkdir rejects unmounted external drive with 400", async () => {
      const res = await invokeMiddleware("POST", "/api/shoal/fs/mkdir", {
        parentPath: targetPath,
        name: "Action",
      })
      expect(res.handled).toBe(true)
      expect(res.statusCode).toBe(400)
      expect(res.json).toEqual({
        ok: false,
        error: `External drive "__shoal_unmounted_test_drive__" is not connected (${unmountedRoot})`,
      })
    })

    test("POST /api/shoal/move rejects unmounted external drive safely before touching rqbit", async () => {
      const res = await invokeMiddleware("POST", "/api/shoal/move", {
        rqbitUrl: "http://127.0.0.1:1",
        torrentId: 1,
        infoHash: "abc123",
        targetFolder: targetPath,
      })
      expect(res.handled).toBe(true)
      expect(res.statusCode).toBe(400)
      expect(res.json).toEqual({
        ok: false,
        error: `External drive "__shoal_unmounted_test_drive__" is not connected (${unmountedRoot})`,
      })
    })
  }
})
