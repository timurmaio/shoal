import { createMemo, For } from "solid-js"

interface PieceMapProps {
  haves: Uint8Array | null
  totalPieces: number
  finished: boolean
}

export function PieceMap(props: PieceMapProps) {
  const cells = createMemo(() => {
    const total = Math.max(1, props.totalPieces)
    const maxCells = 192
    const bucketCount = Math.min(total, maxCells)
    const haves = props.haves
    const result: boolean[] = []

    if (props.finished) {
      for (let i = 0; i < bucketCount; i++) result.push(true)
      return result
    }

    if (!haves || haves.length === 0) {
      for (let i = 0; i < bucketCount; i++) result.push(false)
      return result
    }

    const step = total / bucketCount
    for (let b = 0; b < bucketCount; b++) {
      const start = Math.floor(b * step)
      const end = Math.max(start + 1, Math.floor((b + 1) * step))
      let haveCount = 0
      for (let p = start; p < end; p++) {
        const byte = haves[p >> 3] ?? 0
        if ((byte & (1 << (7 - (p & 7)))) !== 0) haveCount++
      }
      result.push(haveCount >= Math.ceil((end - start) / 2))
    }
    return result
  })

  return (
    <div class="shoal-piece-map" aria-label="Piece availability map">
      <For each={cells()}>
        {(have) => (
          <span
            class="shoal-piece-cell"
            data-have={have ? "true" : undefined}
            data-complete={props.finished && have ? "true" : undefined}
          />
        )}
      </For>
    </div>
  )
}
