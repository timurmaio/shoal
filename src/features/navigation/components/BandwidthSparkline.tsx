import { createMemo } from "solid-js"
import type { SpeedSample } from "../../../shared/types/shoal"

interface BandwidthSparklineProps {
  samples: SpeedSample[]
}

export function BandwidthSparkline(props: BandwidthSparklineProps) {
  const width = 220
  const height = 40
  const pad = 2

  const paths = createMemo(() => {
    const list = props.samples
    if (list.length < 2) {
      return { downLine: "", downArea: "", upLine: "" }
    }
    let maxVal = 1
    for (const s of list) {
      if (s.downMbps > maxVal) maxVal = s.downMbps
      if (s.upMbps > maxVal) maxVal = s.upMbps
    }
    const stepX = width / (list.length - 1)
    const usableH = height - pad * 2

    const toY = (val: number) => height - pad - (val / maxVal) * usableH

    const downPts = list.map((s, i) => `${(i * stepX).toFixed(1)},${toY(s.downMbps).toFixed(1)}`)
    const upPts = list.map((s, i) => `${(i * stepX).toFixed(1)},${toY(s.upMbps).toFixed(1)}`)

    const downLine = `M ${downPts.join(" L ")}`
    const downArea = `${downLine} L ${width},${height} L 0,${height} Z`
    const upLine = `M ${upPts.join(" L ")}`

    return { downLine, downArea, upLine }
  })

  return (
    <svg
      class="w-full h-10 block"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-label="Live bandwidth chart"
      role="img"
    >
      <path d={paths().downArea} fill="var(--shoal-down)" opacity="0.14" />
      <path
        d={paths().downLine}
        fill="none"
        stroke="var(--shoal-down)"
        stroke-width="1.6"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
      <path
        d={paths().upLine}
        fill="none"
        stroke="var(--shoal-up)"
        stroke-width="1.4"
        stroke-dasharray="3 2"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
    </svg>
  )
}
