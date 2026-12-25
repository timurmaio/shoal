import { describe, expect, test } from "bun:test"
import {
  ShoalAutomationEngine,
  type MoveTorrentRequest,
  type MoveTorrentResult,
} from "../server/automation.ts"
import type { TorrentListItem } from "../src/shared/types/rqbit.ts"
import type { TagDefinition } from "../src/shared/types/shoal.ts"

function makeTorrent(overrides: Partial<TorrentListItem> & {
  id: number
  info_hash: string
  finished?: boolean
  state?: "initializing" | "paused" | "live" | "error"
  uploaded?: number
  downloaded?: number
}): TorrentListItem {
  const downloaded = overrides.downloaded ?? 1_000
  const uploaded = overrides.uploaded ?? 0
  const finished = overrides.finished ?? false
  const state = overrides.state ?? "live"
  return {
    id: overrides.id,
    info_hash: overrides.info_hash,
    name: overrides.name ?? `Torrent ${overrides.id}`,
    output_folder: overrides.output_folder ?? "/downloads/incoming",
    total_pieces: overrides.total_pieces ?? 10,
    stats: overrides.stats ?? {
      state,
      error: null,
      file_progress: [],
      progress_bytes: finished ? downloaded : Math.floor(downloaded / 2),
      finished,
      total_bytes: downloaded,
      live:
        state === "live"
          ? {
              snapshot: {
                have_bytes: finished ? downloaded : Math.floor(downloaded / 2),
                downloaded_and_checked_bytes: finished ? downloaded : Math.floor(downloaded / 2),
                downloaded_and_checked_pieces: finished ? 10 : 5,
                fetched_bytes: downloaded,
                uploaded_bytes: uploaded,
                initially_needed_bytes: downloaded,
                remaining_bytes: finished ? 0 : Math.floor(downloaded / 2),
                total_bytes: downloaded,
                total_piece_download_ms: 0,
                peer_stats: {
                  queued: 0,
                  connecting: 0,
                  live: 1,
                  seen: 1,
                  dead: 0,
                  not_needed: 0,
                },
              },
              average_piece_download_time: { secs: 0, nanos: 0 },
              download_speed: { mbps: 0, human_readable: "0" },
              upload_speed: { mbps: 0, human_readable: "0" },
              all_time_download_speed: { mbps: 0, human_readable: "0" },
              time_remaining: null,
            }
          : null,
    },
  }
}

function makeTag(partial: Partial<TagDefinition> & Pick<TagDefinition, "id" | "name">): TagDefinition {
  return {
    color: "#0ea5a4",
    targetFolder: "/downloads",
    autoMoveOnComplete: false,
    matchPattern: "",
    ...partial,
  }
}

function createHarness(options: {
  initialState: Record<string, unknown> | null
  torrents: TorrentListItem[]
  nowMs?: number
  moveImpl?: (req: MoveTorrentRequest) => Promise<MoveTorrentResult>
  authHeader?: string
}) {
  let state = options.initialState ? structuredClone(options.initialState) : null
  let writeCount = 0
  let currentNow = options.nowMs ?? 1_700_000_000_000
  const moveCalls: MoveTorrentRequest[] = []
  const fetchCalls: Array<{ url: string; method: string; auth: string | null }> = []
  let currentTorrents = options.torrents

  const fetchFn: typeof fetch = (async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
    const method = (init?.method ?? "GET").toUpperCase()
    const headers = new Headers(init?.headers)
    fetchCalls.push({ url, method, auth: headers.get("Authorization") })

    if (method === "GET" && url.endsWith("/torrents?with_stats=true")) {
      return new Response(JSON.stringify({ torrents: currentTorrents }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    }

    if (method === "POST" && /\/torrents\/\d+\/(pause|forget)$/.test(url)) {
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    }

    return new Response("not found", { status: 404 })
  }) as typeof fetch

  const engine = new ShoalAutomationEngine({
    getRqbitUrl: () => "http://127.0.0.1:3030/",
    getAuthHeader: options.authHeader ? () => options.authHeader : undefined,
    readState: async () => (state ? structuredClone(state) : null),
    writeState: async (next) => {
      writeCount += 1
      state = structuredClone(next)
    },
    moveTorrent: async (req) => {
      moveCalls.push(req)
      if (options.moveImpl) return options.moveImpl(req)
      return {
        ok: true,
        newId: req.torrentId + 100,
        fromFolder: "/downloads/incoming",
        toFolder: req.targetFolder,
        movedCount: 1,
      }
    },
    fetchFn,
    now: () => currentNow,
  })

  return {
    engine,
    getState: () => state,
    getWriteCount: () => writeCount,
    moveCalls,
    fetchCalls,
    setTorrents: (next: TorrentListItem[]) => {
      currentTorrents = next
    },
    advanceNow: (ms: number) => {
      currentNow += ms
    },
  }
}

describe("ShoalAutomationEngine", () => {
  test("regex matchPattern assigns tag to untagged torrent and preserves unknown keys", async () => {
    const h = createHarness({
      initialState: {
        tags: [
          makeTag({
            id: "tag-movies",
            name: "Movies",
            targetFolder: "/downloads/movies",
            matchPattern: "2160p|remux",
          }),
          makeTag({
            id: "tag-broken",
            name: "Broken",
            matchPattern: "[invalid(regex",
          }),
        ],
        torrentTags: {
          "existing-hash": ["tag-custom"],
        },
        moveHistory: [],
        movedHashes: {},
        customFrontendKey: { keep: true, count: 42 },
      },
      torrents: [
        makeTorrent({ id: 1, info_hash: "movie-hash", name: "Dune.2160p.REMUX.mkv" }),
        makeTorrent({ id: 2, info_hash: "existing-hash", name: "Already.Tagged.2160p.mkv" }),
        makeTorrent({ id: 3, info_hash: "other-hash", name: "notes.txt" }),
      ],
      authHeader: "Basic dXNlcjpwYXNz",
    })

    await h.engine.tick()

    const state = h.getState()!
    expect(state.customFrontendKey).toEqual({ keep: true, count: 42 })
    expect(state.torrentTags).toEqual({
      "existing-hash": ["tag-custom"],
      "movie-hash": ["tag-movies"],
    })
    expect(h.getWriteCount()).toBe(1)
    expect(h.fetchCalls[0].auth).toBe("Basic dXNlcjpwYXNz")

    const status = h.engine.getStatus()
    expect(status.lastError).toBeNull()
    expect(status.lastTickAt).not.toBeNull()
    expect(status.recentActions.some((a) => a.kind === "tag-match" && a.infoHash === "movie-hash")).toBe(true)
  })

  test("auto-moves finished torrent once and skips when already moved or in target folder", async () => {
    const h = createHarness({
      initialState: {
        tags: [
          makeTag({
            id: "tag-movies",
            name: "Movies",
            targetFolder: "/downloads/movies",
            autoMoveOnComplete: true,
          }),
        ],
        torrentTags: {
          "hash-move": ["tag-movies"],
          "hash-there": ["tag-movies"],
          "hash-downloading": ["tag-movies"],
        },
        moveHistory: [],
        movedHashes: {},
      },
      torrents: [
        makeTorrent({
          id: 10,
          info_hash: "hash-move",
          name: "Movie A",
          output_folder: "/downloads/incoming",
          finished: true,
        }),
        makeTorrent({
          id: 11,
          info_hash: "hash-there",
          name: "Movie B",
          output_folder: "/downloads/movies/",
          finished: true,
        }),
        makeTorrent({
          id: 12,
          info_hash: "hash-downloading",
          name: "Movie C",
          output_folder: "/downloads/incoming",
          finished: false,
        }),
      ],
    })

    await h.engine.tick()
    expect(h.moveCalls.length).toBe(1)
    expect(h.moveCalls[0]).toEqual({
      rqbitUrl: "http://127.0.0.1:3030",
      authHeader: undefined,
      torrentId: 10,
      infoHash: "hash-move",
      targetFolder: "/downloads/movies",
      resumeAfterMove: true,
    })

    const state = h.getState()!
    expect((state.movedHashes as Record<string, string>)["hash-move"]).toBe("/downloads/movies")
    expect(Array.isArray(state.moveHistory)).toBe(true)
    expect((state.moveHistory as Array<{ infoHash: string; reason: string }>)[0].infoHash).toBe("hash-move")
    expect((state.moveHistory as Array<{ infoHash: string; reason: string }>)[0].reason).toBe("auto-tag")

    // Second tick should NOT re-move even if output_folder still appears as incoming.
    await h.engine.tick()
    expect(h.moveCalls.length).toBe(1)

    const status = h.engine.getStatus()
    expect(status.activeMoveHashes).toEqual([])
    expect(status.recentActions.some((a) => a.kind === "auto-move" && a.infoHash === "hash-move")).toBe(true)
  })

  test("enforces tag/global ratio limit with pause and does not re-pause after manual resume", async () => {
    const h = createHarness({
      initialState: {
        tags: [
          makeTag({
            id: "tag-tv",
            name: "TV",
            maxRatio: 1.5,
            seedLimitAction: "pause",
          }),
        ],
        torrentTags: {
          "hash-tv": ["tag-tv"],
        },
        settings: {
          globalMaxRatio: 3,
          globalMaxSeedMinutes: null,
          globalSeedLimitAction: "pause",
        },
        moveHistory: [],
        movedHashes: {},
        completedAt: {
          "hash-tv": 1_700_000_000_000,
        },
        seedLimitEnforced: {},
      },
      torrents: [
        makeTorrent({
          id: 20,
          info_hash: "hash-tv",
          name: "Show S01E01",
          finished: true,
          state: "live",
          downloaded: 1_000,
          uploaded: 1_500,
        }),
        makeTorrent({
          id: 21,
          info_hash: "hash-global-ok",
          name: "Other",
          finished: true,
          state: "live",
          downloaded: 1_000,
          uploaded: 2_000,
        }),
      ],
    })

    await h.engine.tick()

    const pauseCalls = h.fetchCalls.filter((c) => c.method === "POST")
    expect(pauseCalls.length).toBe(1)
    expect(pauseCalls[0].url).toBe("http://127.0.0.1:3030/torrents/20/pause")

    const stateAfter = h.getState()!
    expect((stateAfter.seedLimitEnforced as Record<string, boolean>)["hash-tv"]).toBe(true)
    expect((stateAfter.completedAt as Record<string, number>)["hash-global-ok"]).toBe(1_700_000_000_000)

    const status = h.engine.getStatus()
    expect(status.recentActions.some((a) => a.kind === "seed-limit-pause" && a.infoHash === "hash-tv")).toBe(true)

    // Simulate user manually resuming the torrent while still at ratio 1.5.
    await h.engine.tick()
    expect(h.fetchCalls.filter((c) => c.method === "POST").length).toBe(1)
  })

  test("enforces global forget action keeping files and clears enforced flag when limit is raised", async () => {
    const h = createHarness({
      initialState: {
        tags: [],
        torrentTags: {},
        settings: {
          globalMaxRatio: 2,
          globalMaxSeedMinutes: null,
          globalSeedLimitAction: "forget",
        },
        moveHistory: [],
        movedHashes: {},
      },
      torrents: [
        makeTorrent({
          id: 30,
          info_hash: "hash-forget",
          name: "Archive.iso",
          finished: true,
          state: "live",
          downloaded: 1_000,
          uploaded: 2_500,
        }),
      ],
    })

    await h.engine.tick()

    const postCalls = h.fetchCalls.filter((c) => c.method === "POST")
    expect(postCalls.length).toBe(1)
    expect(postCalls[0].url).toBe("http://127.0.0.1:3030/torrents/30/forget")
    expect((h.getState()!.seedLimitEnforced as Record<string, boolean>)["hash-forget"]).toBe(true)
    expect(h.engine.getStatus().recentActions[0].kind).toBe("seed-limit-forget")

    // If ratio drops below limit on a later tick, seedLimitEnforced is cleared.
    h.setTorrents([
      makeTorrent({
        id: 30,
        info_hash: "hash-forget",
        name: "Archive.iso",
        finished: true,
        state: "live",
        downloaded: 2_000,
        uploaded: 1_000,
      }),
    ])
    await h.engine.tick()
    expect((h.getState()!.seedLimitEnforced as Record<string, boolean>)["hash-forget"]).toBeUndefined()
  })

  test("handles unreachable rqbit cleanly without throwing", async () => {
    const engine = new ShoalAutomationEngine({
      getRqbitUrl: () => "http://127.0.0.1:3030",
      readState: async () => ({
        tags: [],
        torrentTags: {},
        moveHistory: [],
        movedHashes: {},
      }),
      writeState: async () => {
        throw new Error("should not write when rqbit is unreachable")
      },
      moveTorrent: async () => ({ ok: false }),
      fetchFn: (async () => {
        throw new Error("ECONNREFUSED")
      }) as typeof fetch,
      now: () => 1_700_000_000_000,
    })

    await expect(engine.tick()).resolves.toBeUndefined()
    const status = engine.getStatus()
    expect(status.lastError).toContain("ECONNREFUSED")
    expect(status.lastTickAt).toBe(new Date(1_700_000_000_000).toISOString())
  })

  test("preserves concurrent browser state edits made during a slow EXDEV auto-move", async () => {
    let state: Record<string, unknown> = {
      tags: [
        makeTag({
          id: "tag-movies",
          name: "Movies",
          targetFolder: "/downloads/movies",
          autoMoveOnComplete: true,
        }),
        makeTag({
          id: "tag-manual",
          name: "Manual",
          targetFolder: "/downloads/manual",
        }),
      ],
      torrentTags: {
        "hash-slow": ["tag-movies"],
      },
      moveHistory: [],
      movedHashes: {},
    }

    const fetchFn: typeof fetch = (async () =>
      new Response(
        JSON.stringify({
          torrents: [
            makeTorrent({
              id: 50,
              info_hash: "hash-slow",
              name: "BigMovie.mkv",
              output_folder: "/downloads/incoming",
              finished: true,
            }),
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch

    const engine = new ShoalAutomationEngine({
      getRqbitUrl: () => "http://127.0.0.1:3030",
      readState: async () => structuredClone(state),
      updateState: async (mutator) => {
        const next = mutator(structuredClone(state))
        if (next) state = structuredClone(next)
        return next
      },
      moveTorrent: async (req) => {
        // Simulate a concurrent browser tag edit happening while this EXDEV move is running.
        state = {
          ...state,
          torrentTags: {
            ...(state.torrentTags as Record<string, string[]>),
            "hash-browser-edited": ["tag-manual"],
          },
          browserCustomFlag: "preserved",
        }
        return {
          ok: true,
          newId: 500,
          fromFolder: "/downloads/incoming",
          toFolder: req.targetFolder,
          movedCount: 1,
        }
      },
      fetchFn,
      now: () => 1_700_000_000_000,
    })

    await engine.tick()

    // Both the concurrent browser edit AND the automation move delta must be present!
    expect((state.torrentTags as Record<string, string[]>)["hash-browser-edited"]).toEqual(["tag-manual"])
    expect(state.browserCustomFlag).toBe("preserved")
    expect((state.movedHashes as Record<string, string>)["hash-slow"]).toBe("/downloads/movies")
  })

  test("skips seed-limit enforcement in the same tick for torrents just auto-moved", async () => {
    const h = createHarness({
      initialState: {
        tags: [
          makeTag({
            id: "tag-movies",
            name: "Movies",
            targetFolder: "/downloads/movies",
            autoMoveOnComplete: true,
            maxRatio: 1.0,
            seedLimitAction: "pause",
          }),
        ],
        torrentTags: {
          "hash-move-and-ratio": ["tag-movies"],
        },
        moveHistory: [],
        movedHashes: {},
      },
      torrents: [
        makeTorrent({
          id: 60,
          info_hash: "hash-move-and-ratio",
          name: "Movie.mkv",
          output_folder: "/downloads/incoming",
          finished: true,
          state: "live",
          downloaded: 1_000,
          uploaded: 2_000,
        }),
      ],
    })

    await h.engine.tick()

    expect(h.moveCalls.length).toBe(1)
    // Must NOT call /torrents/60/pause in the same tick because torrent #60 was just forgotten & re-added.
    const seedPostCalls = h.fetchCalls.filter((c) => c.method === "POST")
    expect(seedPostCalls.length).toBe(0)
  })
})
