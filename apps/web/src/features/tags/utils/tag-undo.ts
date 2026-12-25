import type { TagDefinition } from "../../../shared/types/shoal"

export interface DeletedTagSnapshot {
  tag: TagDefinition
  index: number
  assignedHashes: string[]
  wasActiveFilter: boolean
}

export function captureDeletedTag(
  tags: readonly TagDefinition[],
  torrentTags: Readonly<Record<string, readonly string[]>>,
  activeTagId: string | null,
  tagId: string
): DeletedTagSnapshot | null {
  const index = tags.findIndex((t) => t.id === tagId)
  if (index === -1) return null

  const assignedHashes: string[] = []
  for (const [hash, ids] of Object.entries(torrentTags)) {
    if (ids.includes(tagId)) {
      assignedHashes.push(hash)
    }
  }

  return {
    tag: { ...tags[index]! },
    index,
    assignedHashes,
    wasActiveFilter: activeTagId === tagId,
  }
}

export function applyTagRestore(
  tags: readonly TagDefinition[],
  torrentTags: Readonly<Record<string, readonly string[]>>,
  snapshot: DeletedTagSnapshot
): { tags: TagDefinition[]; torrentTags: Record<string, string[]> } {
  const nextTags = [...tags]
  if (!nextTags.some((t) => t.id === snapshot.tag.id)) {
    const insertAt = Math.max(0, Math.min(snapshot.index, nextTags.length))
    nextTags.splice(insertAt, 0, { ...snapshot.tag })
  }

  const nextTorrentTags: Record<string, string[]> = {}
  for (const [hash, ids] of Object.entries(torrentTags)) {
    nextTorrentTags[hash] = [...ids]
  }
  for (const hash of snapshot.assignedHashes) {
    const current = nextTorrentTags[hash] ?? []
    if (!current.includes(snapshot.tag.id)) {
      nextTorrentTags[hash] = [...current, snapshot.tag.id]
    }
  }

  return {
    tags: nextTags,
    torrentTags: nextTorrentTags,
  }
}
