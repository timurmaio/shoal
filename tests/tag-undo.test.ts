import { describe, expect, test } from "bun:test"
import {
  applyTagRestore,
  captureDeletedTag,
  type DeletedTagSnapshot,
} from "../apps/web/src/features/tags/utils/tag-undo"
import type { TagDefinition } from "../packages/shared/src/index.ts"

const TAG_MOVIES: TagDefinition = {
  id: "tag-movies",
  name: "Movies",
  color: "#0ea5a4",
  targetFolder: "/Volumes/WD_BLACK/Movies",
  autoMoveOnComplete: true,
  matchPattern: "2160p|1080p",
  maxRatio: 2,
  maxSeedMinutes: 1440,
  seedLimitAction: "pause",
}

const TAG_TV: TagDefinition = {
  id: "tag-tv",
  name: "TV Shows",
  color: "#2563eb",
  targetFolder: "/Volumes/WD_BLACK/TV",
  autoMoveOnComplete: true,
  matchPattern: "S\\d+E\\d+",
}

const TAG_MUSIC: TagDefinition = {
  id: "tag-music",
  name: "Music",
  color: "#16a34a",
  targetFolder: "/Volumes/WD_BLACK/Music",
  autoMoveOnComplete: false,
  matchPattern: "flac",
}

describe("captureDeletedTag", () => {
  const tags = [TAG_MOVIES, TAG_TV, TAG_MUSIC]
  const torrentTags: Record<string, string[]> = {
    hash1: ["tag-movies", "tag-tv"],
    hash2: ["tag-tv"],
    hash3: ["tag-music"],
  }

  test("captures exact index, tag definition, assigned hashes, and active filter flag", () => {
    const snap = captureDeletedTag(tags, torrentTags, "tag-tv", "tag-tv")
    expect(snap).not.toBeNull()
    expect(snap!.index).toBe(1)
    expect(snap!.tag).toEqual(TAG_TV)
    expect(snap!.tag).not.toBe(TAG_TV)
    expect(snap!.assignedHashes).toEqual(["hash1", "hash2"])
    expect(snap!.wasActiveFilter).toBe(true)
  })

  test("records wasActiveFilter as false when another tag or no tag is active", () => {
    const snapOther = captureDeletedTag(tags, torrentTags, "tag-movies", "tag-music")
    expect(snapOther?.index).toBe(2)
    expect(snapOther?.assignedHashes).toEqual(["hash3"])
    expect(snapOther?.wasActiveFilter).toBe(false)

    const snapNone = captureDeletedTag(tags, torrentTags, null, "tag-movies")
    expect(snapNone?.index).toBe(0)
    expect(snapNone?.assignedHashes).toEqual(["hash1"])
    expect(snapNone?.wasActiveFilter).toBe(false)
  })

  test("returns null when the tag ID does not exist", () => {
    expect(captureDeletedTag(tags, torrentTags, null, "missing-id")).toBeNull()
  })
})

describe("applyTagRestore", () => {
  test("restores tag at its original index and restores assignments without clobbering other tags", () => {
    const originalTags = [TAG_MOVIES, TAG_TV, TAG_MUSIC]
    const originalTorrentTags: Record<string, string[]> = {
      hash1: ["tag-movies", "tag-tv"],
      hash2: ["tag-tv"],
      hash3: ["tag-music"],
    }

    const snapshot = captureDeletedTag(originalTags, originalTorrentTags, "tag-tv", "tag-tv")!

    // Simulate state after deletion, plus a new tag added to hash2 in the meantime.
    const afterDeleteTags = [TAG_MOVIES, TAG_MUSIC]
    const afterDeleteTorrentTags: Record<string, string[]> = {
      hash1: ["tag-movies"],
      hash2: ["tag-music"],
      hash3: ["tag-music"],
    }

    const restored = applyTagRestore(afterDeleteTags, afterDeleteTorrentTags, snapshot)

    expect(restored.tags).toEqual([TAG_MOVIES, TAG_TV, TAG_MUSIC])
    expect(restored.torrentTags).toEqual({
      hash1: ["tag-movies", "tag-tv"],
      hash2: ["tag-music", "tag-tv"],
      hash3: ["tag-music"],
    })
  })

  test("restores assignments for torrents that had no remaining tags after deletion", () => {
    const snapshot: DeletedTagSnapshot = {
      tag: TAG_TV,
      index: 1,
      assignedHashes: ["hash-only-tv"],
      wasActiveFilter: false,
    }

    const restored = applyTagRestore([TAG_MOVIES], {}, snapshot)
    expect(restored.tags).toEqual([TAG_MOVIES, TAG_TV])
    expect(restored.torrentTags).toEqual({
      "hash-only-tv": ["tag-tv"],
    })
  })

  test("clamps index safely when other tags were also deleted", () => {
    const snapshot: DeletedTagSnapshot = {
      tag: TAG_MUSIC,
      index: 5,
      assignedHashes: ["hash3"],
      wasActiveFilter: false,
    }

    const restored = applyTagRestore([TAG_MOVIES], {}, snapshot)
    expect(restored.tags).toEqual([TAG_MOVIES, TAG_MUSIC])

    const negativeSnap: DeletedTagSnapshot = { ...snapshot, index: -3 }
    const restoredStart = applyTagRestore([TAG_MOVIES], {}, negativeSnap)
    expect(restoredStart.tags).toEqual([TAG_MUSIC, TAG_MOVIES])
  })

  test("is idempotent if called twice", () => {
    const snapshot: DeletedTagSnapshot = {
      tag: TAG_TV,
      index: 1,
      assignedHashes: ["hash1", "hash2"],
      wasActiveFilter: true,
    }

    const first = applyTagRestore([TAG_MOVIES, TAG_MUSIC], { hash1: ["tag-movies"] }, snapshot)
    const second = applyTagRestore(first.tags, first.torrentTags, snapshot)

    expect(second).toEqual(first)
    expect(second.tags.filter((t) => t.id === TAG_TV.id)).toHaveLength(1)
    expect(second.torrentTags.hash1).toEqual(["tag-movies", "tag-tv"])
    expect(second.torrentTags.hash2).toEqual(["tag-tv"])
  })
})
