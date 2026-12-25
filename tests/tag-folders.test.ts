import { describe, expect, test } from "bun:test"
import {
  adoptStarterTags,
  isInsideFolder,
  placeLabel,
  rebaseFolder,
  rebaseTags,
  STARTER_TAGS,
  tagsLeftBehind,
} from "../apps/web/src/features/tags/utils/tag-folders"
import { formatBytes, progressTone } from "../apps/web/src/shared/utils/format"

const folders = (tags: Array<{ targetFolder: string }>) => tags.map((tag) => tag.targetFolder)

describe("folder helpers", () => {
  test("matches whole path segments and never treats / as a parent", () => {
    expect(isInsideFolder("/Users/me/Downloads/movies", "/Users/me/Downloads/")).toBe(true)
    expect(isInsideFolder("/Users/me/Downloads", "/Users/me/Downloads")).toBe(true)
    expect(isInsideFolder("/Users/me/Downloads2", "/Users/me/Downloads")).toBe(false)
    expect(isInsideFolder("/anything", "/")).toBe(false)
  })

  test("rebases nested, exact, and root targets", () => {
    expect(rebaseFolder("/old/a/b", "/old", "/Volumes/WD_BLACK/")).toBe("/Volumes/WD_BLACK/a/b")
    expect(rebaseFolder("/old", "/old", "/new")).toBe("/new")
    expect(rebaseFolder("/old/a", "/old", "/")).toBe("/a")
    expect(rebaseFolder("/elsewhere", "/old", "/new")).toBe("/elsewhere")
  })
})

describe("starter tags", () => {
  test("follow the real download folder instead of /downloads", () => {
    expect(folders(adoptStarterTags(STARTER_TAGS, "/Volumes/WD_BLACK/Downloads"))).toEqual([
      "/Volumes/WD_BLACK/Downloads/movies",
      "/Volumes/WD_BLACK/Downloads/tv",
      "/Volumes/WD_BLACK/Downloads/music",
      "/Volumes/WD_BLACK/Downloads/isos",
    ])
  })

  test("keep edited tags and servers that really use /downloads", () => {
    const edited = [{ ...STARTER_TAGS[0]!, targetFolder: "/Volumes/Media/Films" }]
    expect(adoptStarterTags(edited, "/Users/me/Downloads")).toBe(edited)
    expect(adoptStarterTags(STARTER_TAGS, "/downloads/incoming")).toBe(STARTER_TAGS)
    expect(adoptStarterTags(STARTER_TAGS, "")).toBe(STARTER_TAGS)
  })
})

describe("changing the download folder", () => {
  const tags = adoptStarterTags(STARTER_TAGS, "/Users/me/Downloads")

  test("moves only the tags inside the old folder", () => {
    const custom = { ...STARTER_TAGS[0]!, id: "custom", targetFolder: "/Volumes/Media/Films" }
    const next = rebaseTags([...tags, custom], "/Users/me/Downloads", "/Volumes/WD_BLACK")
    expect(folders(next)).toEqual([
      "/Volumes/WD_BLACK/movies",
      "/Volumes/WD_BLACK/tv",
      "/Volumes/WD_BLACK/music",
      "/Volumes/WD_BLACK/isos",
      "/Volumes/Media/Films",
    ])
  })

  test("leaves tags alone when the new folder is inside the old one", () => {
    expect(tagsLeftBehind(tags, "/Users/me/Downloads", "/Users/me/Downloads/incoming")).toEqual([])
    expect(rebaseTags(tags, "/Users/me/Downloads", "/Users/me/Downloads")).toBe(tags)
  })
})

describe("placeLabel", () => {
  const drive = { name: "WD_BLACK", path: "/Volumes/WD_BLACK", kind: "drive" as const }
  const onDrive = {
    name: "Downloads",
    path: "/Volumes/WD_BLACK/Downloads",
    kind: "folder" as const,
  }
  const atHome = { name: "Downloads", path: "/Users/me/Downloads", kind: "folder" as const }

  test("names the parent only when two places share a name", () => {
    const all = [drive, onDrive, atHome]
    expect(all.map((place) => placeLabel(place, all))).toEqual([
      "WD_BLACK",
      "Downloads (WD_BLACK)",
      "Downloads (me)",
    ])
    expect(placeLabel(atHome, [drive, atHome])).toBe("Downloads")
  })
})

describe("display formatting", () => {
  test("rolls over to the next unit instead of showing 1024", () => {
    const MB = 1024 ** 2
    expect(formatBytes(1023.9 * MB)).toBe("1.00 GB")
    expect(formatBytes(1023 * MB)).toBe("1023 MB")
  })

  test("maps every status to a progress tone", () => {
    expect(progressTone("completed")).toBe("seeding")
    expect(progressTone("initializing")).toBe("downloading")
    expect(progressTone("error")).toBe("error")
  })
})
