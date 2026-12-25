import type { FolderPlace } from "../../../shared/api/rqbit-client"
import type { TagDefinition } from "../../../shared/types/shoal"
import { normalizeFolderPath } from "../../../shared/utils/format"

/** Root the starter tags ship with (Docker-style default before adopting the real download folder). */
const STARTER_ROOT = "/downloads"

export const STARTER_TAGS: TagDefinition[] = [
  {
    id: "tag-movies",
    name: "Movies",
    color: "#0ea5a4",
    targetFolder: `${STARTER_ROOT}/movies`,
    autoMoveOnComplete: true,
    matchPattern: "2160p|1080p|remux|bluray|criterion|movie",
  },
  {
    id: "tag-tv",
    name: "TV Shows",
    color: "#2563eb",
    targetFolder: `${STARTER_ROOT}/tv`,
    autoMoveOnComplete: true,
    matchPattern: "s\\d{2}e\\d{2}|s\\d{2}\\.|season",
  },
  {
    id: "tag-music",
    name: "Music",
    color: "#9333ea",
    targetFolder: `${STARTER_ROOT}/music`,
    autoMoveOnComplete: true,
    matchPattern: "flac|mp3|24bit|96khz|album",
  },
  {
    id: "tag-isos",
    name: "ISOs",
    color: "#16a34a",
    targetFolder: `${STARTER_ROOT}/isos`,
    autoMoveOnComplete: true,
    matchPattern: "\\.iso|archlinux|debian|ubuntu|fedora",
  },
]

const STARTER_FOLDERS = new Map(STARTER_TAGS.map((tag) => [tag.id, tag.targetFolder]))

export function isAbsoluteFolder(folder: string): boolean {
  return /^(\/|[A-Za-z]:[\\/])/.test(folder.trim())
}

/** True for the folder itself and anything below it. The filesystem root never counts as a parent. */
export function isInsideFolder(folder: string, root: string): boolean {
  const child = normalizeFolderPath(folder)
  const parent = normalizeFolderPath(root)
  if (!child || !parent || parent === "/") return false
  return child === parent || child.startsWith(`${parent}/`)
}

export function rebaseFolder(folder: string, from: string, to: string): string {
  if (!isInsideFolder(folder, from)) return folder
  const rest = normalizeFolderPath(folder).slice(normalizeFolderPath(from).length)
  const base = normalizeFolderPath(to)
  return normalizeFolderPath(base === "/" ? rest : `${base}${rest}`)
}

/**
 * Tags that would keep sending finished torrents to the old location if only
 * the download folder changed, for example back to the internal disk.
 */
export function tagsLeftBehind(tags: TagDefinition[], from: string, to: string): TagDefinition[] {
  if (!from.trim() || !to.trim() || isInsideFolder(to, from)) return []
  return tags.filter((tag) => isInsideFolder(tag.targetFolder, from))
}

export function rebaseTags(tags: TagDefinition[], from: string, to: string): TagDefinition[] {
  const moving = new Set(tagsLeftBehind(tags, from, to).map((tag) => tag.id))
  if (moving.size === 0) return tags
  return tags.map((tag) =>
    moving.has(tag.id) ? { ...tag, targetFolder: rebaseFolder(tag.targetFolder, from, to) } : tag
  )
}

/**
 * Points untouched starter tags at the real download folder. `/downloads/*`
 * can't be created on macOS, so every auto-move to it would fail. Tags the user
 * edited, and servers that really use `/downloads`, are left alone.
 */
export function adoptStarterTags(tags: TagDefinition[], downloadFolder: string): TagDefinition[] {
  if (!isAbsoluteFolder(downloadFolder) || isInsideFolder(downloadFolder, STARTER_ROOT)) return tags
  let changed = false
  const next = tags.map((tag) => {
    if (STARTER_FOLDERS.get(tag.id) !== normalizeFolderPath(tag.targetFolder)) return tag
    changed = true
    return { ...tag, targetFolder: rebaseFolder(tag.targetFolder, STARTER_ROOT, downloadFolder) }
  })
  return changed ? next : tags
}

/** Two places can share a name, such as Downloads on a drive and at home. Then the parent tells them apart. */
export function placeLabel(place: FolderPlace, all: FolderPlace[]): string {
  if (place.kind === "drive" || !all.some((p) => p !== place && p.name === place.name)) {
    return place.name
  }
  const parent = normalizeFolderPath(place.path).split("/").slice(0, -1).pop()
  return parent ? `${place.name} (${parent})` : place.name
}
