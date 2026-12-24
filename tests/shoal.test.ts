import { describe, expect, test } from "bun:test"
import { DemoRqbitEngine } from "../src/api/demo-engine"
import { buildBasicAuthHeader } from "../src/api/rqbit-client"
import type { TorrentFile, TorrentListItem } from "../src/types/rqbit"
import type { TagDefinition } from "../src/types/shoal"
import {
  describeSeedLimit,
  evaluateSeedLimit,
  resolveEffectiveSeedLimit,
  type EffectiveSeedLimit,
  type SeedLimitSettings,
} from "../src/utils/seed-limits"
import { buildFileTree, collectTreeFileIds } from "../src/utils/file-tree"
import {
  buildMagnetLink,
  computeOnlyFilesParam,
  formatBytes,
  formatEta,
  formatRatio,
  getDerivedStatus,
  getProgressPercent,
  getStatusLabel,
  isMediaFile,
  normalizeFolderPath,
  parseMagnetDisplayName,
} from "../src/utils/format"

const makeFile = (name: string, length: number, padding = false): TorrentFile => ({
  name,
  components: name.split("/"),
  length,
  included: true,
  attributes: { symlink: false, hidden: false, padding, executable: false },
})

describe("format utilities", () => {
  test("formats byte sizes and ratios", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(1024)).toBe("1.00 KB")
    expect(formatBytes(1.5 * 1024 ** 3)).toBe("1.50 GB")
    expect(formatRatio(200, 100)).toBe("2.00")
    expect(formatRatio(100, 0)).toBe("0.00")
  })

  test("formats ETA and magnet helpers", () => {
    expect(formatEta(45)).toBe("45s")
    expect(formatEta(125)).toBe("2m 5s")
    expect(formatEta(3660)).toBe("1h 1m")
    const magnet = buildMagnetLink("a94a8fe5ccb19ba61c4c0873d391e987982fbbd3", "Shoal Test")
    expect(magnet).toContain("btih:a94a8fe5ccb19ba61c4c0873d391e987982fbbd3")
    expect(parseMagnetDisplayName(magnet)).toBe("Shoal Test")
    expect(isMediaFile("movie.mkv")).toBe(true)
    expect(isMediaFile("notes.txt")).toBe(false)
    expect(normalizeFolderPath("/downloads/movies///")).toBe("/downloads/movies")
  })

  test("omits only_files when all non-padding files are selected", () => {
    const files = [
      makeFile("Movie/video.mkv", 1000, false),
      makeFile("Movie/subs.srt", 100, false),
      makeFile(".pad/001", 4096, true),
    ]
    expect(computeOnlyFilesParam(files, [0, 1])).toBeUndefined()
    expect(computeOnlyFilesParam(files, [0])).toEqual([0])
  })

  test("builds basic auth header and status labels", () => {
    expect(buildBasicAuthHeader("", "")).toBeUndefined()
    expect(buildBasicAuthHeader("admin", "secret")).toBe("Basic YWRtaW46c2VjcmV0")
    expect(
      getStatusLabel({
        id: 1,
        info_hash: "abc",
        name: "test",
        output_folder: "/tmp",
        total_pieces: 10,
        stats: {
          state: "initializing",
          initializing_paused: true,
          error: null,
          file_progress: [],
          progress_bytes: 0,
          finished: false,
          total_bytes: 100,
          live: null,
        },
      })
    ).toBe("Initializing (paused)")
  })
})

describe("file tree builder", () => {
  test("groups nested paths and filters padding files", () => {
    const files = [
      makeFile("Season 1/E01.mkv", 500),
      makeFile("Season 1/Subtitles/E01.srt", 20),
      makeFile("README.txt", 10),
      makeFile(".pad/000", 4096, true),
    ]
    const tree = buildFileTree(files, [250, 20, 10, 0])
    expect(tree.files.map((f) => f.name)).toEqual(["README.txt"])
    expect(tree.dirs.map((d) => d.name)).toEqual(["Season 1"])
    expect(tree.dirs[0].dirs.map((d) => d.name)).toEqual(["Subtitles"])
    expect(collectTreeFileIds(tree).sort()).toEqual([0, 1, 2])
  })
})

describe("DemoRqbitEngine", () => {
  test("lists torrents, pauses, starts, toggles files, and moves folders", () => {
    const engine = new DemoRqbitEngine()
    const initial = engine.listTorrents().torrents
    expect(initial.length).toBeGreaterThan(0)

    const target = initial[0]
    expect(getDerivedStatus(target)).toBe("downloading")

    engine.pause(target.id)
    const paused = engine.listTorrents().torrents.find((t) => t.id === target.id)!
    expect(getDerivedStatus(paused)).toBe("paused")

    engine.start(target.id)
    const resumed = engine.listTorrents().torrents.find((t) => t.id === target.id)!
    expect(getDerivedStatus(resumed)).toBe("downloading")

    engine.updateOnlyFiles(target.id, [0])
    const details = engine.getTorrentDetails(target.id)
    expect(details.files[0].included).toBe(true)
    expect(details.files[1].included).toBe(false)

    const moved = engine.move(target.id, "/downloads/movies", true)
    expect(moved.toFolder).toBe("/downloads/movies")
    expect(moved.preservedMetadata).toBe(true)
    expect(engine.getTorrentDetails(target.id).output_folder).toBe("/downloads/movies")
  })

  test("completes near-finished torrent on tick, supports magnet add, DHT stats, and metadata", () => {
    const engine = new DemoRqbitEngine()
    for (let i = 0; i < 20; i++) {
      engine.tick(1)
    }
    const first = engine.listTorrents().torrents.find((t) => t.id === 1)!
    expect(first.stats?.finished).toBe(true)
    expect(getProgressPercent(first)).toBe(100)

    const added = engine.uploadTorrent(
      "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Ubuntu.26.04.iso",
      { output_folder: "/downloads/isos", paused: true }
    )
    expect(added.id).not.toBeNull()
    expect(added.details.name).toBe("Ubuntu.26.04.iso")
    expect(added.output_folder).toBe("/downloads/isos")

    expect(engine.getDhtStats().routing_table_size).toBeGreaterThan(0)
    expect(engine.getTorrentMetadata(1).filename).toContain(".torrent")
  })
})

const GLOBAL_LIMITS: SeedLimitSettings = {
  globalMaxRatio: 4,
  globalMaxSeedMinutes: 60 * 24 * 14,
  globalSeedLimitAction: "forget",
}

function tag(partial: Partial<TagDefinition> & Pick<TagDefinition, "name">): TagDefinition {
  return {
    id: partial.id ?? partial.name.toLowerCase(),
    color: "#0ea5a4",
    targetFolder: "/downloads",
    autoMoveOnComplete: false,
    matchPattern: "",
    ...partial,
  }
}

function makeTorrent(options: {
  finished: boolean
  uploaded?: number
  downloaded?: number
}): TorrentListItem {
  const downloaded = options.downloaded ?? 1_000
  const uploaded = options.uploaded ?? 0
  return {
    id: 1,
    info_hash: "abc123",
    name: "Sample",
    output_folder: "/downloads/incoming",
    total_pieces: 1,
    stats: {
      state: "live",
      error: null,
      file_progress: [],
      progress_bytes: downloaded,
      finished: options.finished,
      total_bytes: downloaded,
      live: {
        snapshot: {
          have_bytes: downloaded,
          downloaded_and_checked_bytes: downloaded,
          downloaded_and_checked_pieces: 1,
          fetched_bytes: downloaded,
          uploaded_bytes: uploaded,
          initially_needed_bytes: downloaded,
          remaining_bytes: options.finished ? 0 : downloaded,
          total_bytes: downloaded,
          total_piece_download_ms: 0,
          peer_stats: {
            queued: 0,
            connecting: 0,
            live: 0,
            seen: 0,
            dead: 0,
            not_needed: 0,
          },
        },
        average_piece_download_time: { secs: 0, nanos: 0 },
        download_speed: { mbps: 0, human_readable: "0" },
        upload_speed: { mbps: 0, human_readable: "0" },
        all_time_download_speed: { mbps: 0, human_readable: "0" },
        time_remaining: null,
      },
    },
  }
}

describe("seed limits", () => {
  test("first tag with a limit overrides the global fallback", () => {
    const limit = resolveEffectiveSeedLimit(
      [
        tag({
          name: "Movies",
          maxRatio: 2,
          maxSeedMinutes: 60 * 24 * 7,
          seedLimitAction: "pause",
        }),
        tag({ name: "TV", maxRatio: 9, seedLimitAction: "forget" }),
      ],
      GLOBAL_LIMITS
    )
    expect(limit).toEqual({
      maxRatio: 2,
      maxSeedMinutes: 60 * 24 * 7,
      action: "pause",
      sourceLabel: "Movies",
    })
    expect(describeSeedLimit(limit)).toBe("Ratio 2.00 / 7d (Pause) — from Movies")
  })

  test("falls back to the global limit when tags do not set one", () => {
    const limit = resolveEffectiveSeedLimit(
      [tag({ name: "Music", seedLimitAction: "pause", maxRatio: null, maxSeedMinutes: null })],
      GLOBAL_LIMITS
    )
    expect(limit).toEqual({
      maxRatio: 4,
      maxSeedMinutes: 60 * 24 * 14,
      action: "forget",
      sourceLabel: "Global",
    })
  })

  test("a tag time limit replaces both global ratio and time", () => {
    const limit = resolveEffectiveSeedLimit(
      [tag({ name: "ISOs", maxSeedMinutes: 90, seedLimitAction: "forget" })],
      GLOBAL_LIMITS
    )
    expect(limit.maxRatio).toBeNull()
    expect(limit.maxSeedMinutes).toBe(90)
    expect(limit.action).toBe("forget")
    expect(limit.sourceLabel).toBe("ISOs")
  })

  test("ratio at the limit is exceeded", () => {
    const limit: EffectiveSeedLimit = {
      maxRatio: 2,
      maxSeedMinutes: 10_000,
      action: "pause",
      sourceLabel: "Movies",
    }
    const verdict = evaluateSeedLimit(
      makeTorrent({ finished: true, uploaded: 200, downloaded: 100 }),
      Date.now(),
      Date.now(),
      limit
    )
    expect(verdict.exceeded).toBe(true)
    expect(verdict.reason).toBe("ratio")
    expect(verdict.currentRatio).toBe(2)
  })

  test("seed time at the limit is exceeded when ratio is under", () => {
    const now = 1_700_000_000_000
    const limit: EffectiveSeedLimit = {
      maxRatio: 5,
      maxSeedMinutes: 60,
      action: "pause",
      sourceLabel: "Global",
    }
    const verdict = evaluateSeedLimit(
      makeTorrent({ finished: true, uploaded: 50, downloaded: 100 }),
      now - 60 * 60_000,
      now,
      limit
    )
    expect(verdict.exceeded).toBe(true)
    expect(verdict.reason).toBe("time")
    expect(verdict.seededMinutes).toBe(60)
    expect(verdict.currentRatio).toBe(0.5)
  })

  test("neither ratio nor seed time is exceeded", () => {
    const now = 1_700_000_000_000
    const limit: EffectiveSeedLimit = {
      maxRatio: 2,
      maxSeedMinutes: 120,
      action: "pause",
      sourceLabel: "Movies",
    }
    const verdict = evaluateSeedLimit(
      makeTorrent({ finished: true, uploaded: 50, downloaded: 100 }),
      now - 30 * 60_000,
      now,
      limit
    )
    expect(verdict).toEqual({
      exceeded: false,
      currentRatio: 0.5,
      seededMinutes: 30,
    })
  })

  test("a torrent that is not finished is ignored even if ratio and time are over", () => {
    const now = 1_700_000_000_000
    const limit: EffectiveSeedLimit = {
      maxRatio: 1,
      maxSeedMinutes: 10,
      action: "forget",
      sourceLabel: "Movies",
    }
    const verdict = evaluateSeedLimit(
      makeTorrent({ finished: false, uploaded: 500, downloaded: 100 }),
      now - 5 * 60 * 60_000,
      now,
      limit
    )
    expect(verdict.exceeded).toBe(false)
    expect(verdict.reason).toBeUndefined()
    expect(verdict.currentRatio).toBe(5)
    expect(verdict.seededMinutes).toBe(300)
  })
})
