import type { TorrentFile } from "../../../shared/types/rqbit"

export interface FileTreeFile {
  id: number
  name: string
  fullPath: string
  length: number
  haveBytes: number
}

export interface FileTreeNode {
  id: string
  name: string
  dirs: FileTreeNode[]
  files: FileTreeFile[]
}

export function buildFileTree(
  files: TorrentFile[] | null | undefined,
  fileProgress?: number[] | null
): FileTreeNode {
  interface DraftEntry {
    id: number
    components: string[]
    fullPath: string
    length: number
    haveBytes: number
  }

  const entries: DraftEntry[] = []
  const list = files ?? []
  for (let idx = 0; idx < list.length; idx++) {
    const f = list[idx]
    if (f.attributes?.padding) continue
    const componentParts =
      f.components && f.components.length > 0 ? f.components.filter(Boolean) : []
    const parts =
      componentParts.length > 0 ? componentParts : f.name.split(/[\\/]/).filter(Boolean)
    entries.push({
      id: idx,
      components: parts.length > 0 ? parts : [f.name],
      fullPath: f.name,
      length: f.length,
      haveBytes: fileProgress?.[idx] ?? 0,
    })
  }

  function buildLevel(
    name: string,
    id: string,
    items: DraftEntry[],
    depth: number
  ): FileTreeNode {
    const directFiles: FileTreeFile[] = []
    const dirMap = new Map<string, DraftEntry[]>()

    for (const item of items) {
      if (depth >= item.components.length - 1) {
        directFiles.push({
          id: item.id,
          name: item.components[item.components.length - 1],
          fullPath: item.fullPath,
          length: item.length,
          haveBytes: item.haveBytes,
        })
      } else {
        const segment = item.components[depth]
        const bucket = dirMap.get(segment)
        if (bucket) bucket.push(item)
        else dirMap.set(segment, [item])
      }
    }

    directFiles.sort((a, b) => a.name.localeCompare(b.name))
    const dirs = Array.from(dirMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dirName, childItems], idx) =>
        buildLevel(dirName, `${id}.${idx}`, childItems, depth + 1)
      )

    return { id, name, dirs, files: directFiles }
  }

  return buildLevel("", "root", entries, 0)
}

export function collectTreeFileIds(node: FileTreeNode): number[] {
  const out: number[] = []
  const visit = (n: FileTreeNode) => {
    for (const d of n.dirs) visit(d)
    for (const f of n.files) out.push(f.id)
  }
  visit(node)
  return out
}

export function collectTreeTotalBytes(
  node: FileTreeNode,
  selectedSet?: Set<number>
): number {
  let total = 0
  const visit = (n: FileTreeNode) => {
    for (const d of n.dirs) visit(d)
    for (const f of n.files) {
      if (!selectedSet || selectedSet.has(f.id)) total += f.length
    }
  }
  visit(node)
  return total
}
