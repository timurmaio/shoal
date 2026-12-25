import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import {
  IconCheckCircle,
  IconDownload,
  IconFolder,
  IconHardDrive,
  IconLayers,
  IconPause,
  IconPlay,
  IconPlus,
  IconSearch,
  IconSparkleMove,
  IconUpload,
  ShoalMark,
} from "./Icons"

export interface DemoTorrent {
  id: number
  name: string
  tagId: string
  status: "downloading" | "seeding" | "paused"
  progress: number
  sizeLabel: string
  downMbps: number
  upMbps: number
  peers: number
  eta: string
  ratio: number
  maxRatio: number
  folder: string
  autoMoveTo?: string
  seedRule: string
  infoHash: string
  pieceSeed: number
}

interface DemoTag {
  id: string
  name: string
  color: string
  folder: string
  autoMove: boolean
  regex: string
  maxRatio: number
  seedRule: string
}

const DEMO_TAGS: DemoTag[] = [
  {
    id: "movies",
    name: "Movies",
    color: "#e26449",
    folder: "/Volumes/WD_BLACK/Movies",
    autoMove: true,
    regex: "2160p|1080p|Remux",
    maxRatio: 2.0,
    seedRule: "Ratio 2.00 -> Pause",
  },
  {
    id: "linux",
    name: "Linux ISOs",
    color: "#1a8a9c",
    folder: "/Volumes/WD_BLACK/ISOs",
    autoMove: true,
    regex: "ubuntu|debian|archlinux|fedora",
    maxRatio: 3.0,
    seedRule: "Ratio 3.00 or 7d -> Pause",
  },
  {
    id: "audio",
    name: "Lossless Audio",
    color: "#2f9e6f",
    folder: "/Volumes/WD_BLACK/Music",
    autoMove: true,
    regex: "FLAC|24bit|Vinyl",
    maxRatio: 1.5,
    seedRule: "Ratio 1.50 -> Remove (keep files)",
  },
]

const INITIAL_TORRENTS: DemoTorrent[] = [
  {
    id: 1,
    name: "Big.Buck.Bunny.2160p.HDR10.60fps.AV1.Remux",
    tagId: "movies",
    status: "downloading",
    progress: 74.2,
    sizeLabel: "6.42 GB",
    downMbps: 44.8,
    upMbps: 6.2,
    peers: 38,
    eta: "36s",
    ratio: 0.42,
    maxRatio: 2.0,
    folder: "~/Downloads/incomplete",
    autoMoveTo: "/Volumes/WD_BLACK/Movies",
    seedRule: "Ratio 2.00 -> Pause",
    infoHash: "9f84a2d7e60c31b58d7a4c9e21f3b4d0e67a1c5b",
    pieceSeed: 17,
  },
  {
    id: 2,
    name: "ubuntu-25.04-desktop-arm64.iso",
    tagId: "linux",
    status: "seeding",
    progress: 100,
    sizeLabel: "3.18 GB",
    downMbps: 0,
    upMbps: 11.4,
    peers: 19,
    eta: "Seeding",
    ratio: 1.68,
    maxRatio: 3.0,
    folder: "/Volumes/WD_BLACK/ISOs",
    seedRule: "Ratio 3.00 or 7d -> Pause",
    infoHash: "4c19e0f27ab8d3541c92a0e77b6f4a8d2c1e9f03",
    pieceSeed: 31,
  },
  {
    id: 3,
    name: "Nordic.Ambient.Sessions.Vol.4.2026.FLAC.24bit",
    tagId: "audio",
    status: "downloading",
    progress: 41.6,
    sizeLabel: "1.24 GB",
    downMbps: 18.6,
    upMbps: 2.1,
    peers: 14,
    eta: "39s",
    ratio: 0.19,
    maxRatio: 1.5,
    folder: "~/Downloads/incomplete",
    autoMoveTo: "/Volumes/WD_BLACK/Music",
    seedRule: "Ratio 1.50 -> Remove (keep files)",
    infoHash: "7a3b5e91c4d20f8e1a6b9c3d4f2e8a7c5b1d0e9f",
    pieceSeed: 53,
  },
  {
    id: 4,
    name: "debian-13.0.0-arm64-netinst.iso",
    tagId: "linux",
    status: "paused",
    progress: 100,
    sizeLabel: "648 MB",
    downMbps: 0,
    upMbps: 0,
    peers: 0,
    eta: "Ratio reached",
    ratio: 2.01,
    maxRatio: 2.0,
    folder: "/Volumes/WD_BLACK/ISOs",
    seedRule: "Limit enforced (2.00 ratio)",
    infoHash: "e2d4f8a109c7b3658a1f4d2e9c0b7a5d3f8e1c2a",
    pieceSeed: 71,
  },
]

const EXTRA_TORRENTS: Array<Omit<DemoTorrent, "id">> = [
  {
    name: "Sintel.2010.2160p.OpenMovie.HDR.MKV",
    tagId: "movies",
    status: "downloading",
    progress: 12.5,
    sizeLabel: "4.85 GB",
    downMbps: 31.2,
    upMbps: 3.4,
    peers: 27,
    eta: "2m 14s",
    ratio: 0.08,
    maxRatio: 2.0,
    folder: "~/Downloads/incomplete",
    autoMoveTo: "/Volumes/WD_BLACK/Movies",
    seedRule: "Ratio 2.00 -> Pause",
    infoHash: "b1c2d3e4f5a60718293a4b5c6d7e8f901a2b3c4d",
    pieceSeed: 89,
  },
  {
    name: "archlinux-2026.12.01-x86_64.iso",
    tagId: "linux",
    status: "downloading",
    progress: 26.8,
    sizeLabel: "1.12 GB",
    downMbps: 24.5,
    upMbps: 4.8,
    peers: 42,
    eta: "34s",
    ratio: 0.14,
    maxRatio: 3.0,
    folder: "~/Downloads/incomplete",
    autoMoveTo: "/Volumes/WD_BLACK/ISOs",
    seedRule: "Ratio 3.00 -> Pause",
    infoHash: "c3d4e5f6a7b8091a2b3c4d5e6f708192a3b4c5d6",
    pieceSeed: 97,
  },
]

interface InteractiveDemoProps {
  onNotify: (title: string, detail?: string) => void
  addTrigger: number
}

function buildPieceCells(progress: number, seed: number): boolean[] {
  const total = 96
  if (progress >= 99.9) return Array.from({ length: total }, () => true)
  const threshold = progress / 100
  const cells: boolean[] = []
  for (let i = 0; i < total; i++) {
    const hash = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
    const frac = hash - Math.floor(hash)
    const bias = (i / total) * 0.28
    cells.push(frac * 0.72 + bias < threshold)
  }
  return cells
}

export function InteractiveDemo(props: InteractiveDemoProps) {
  const [torrents, setTorrents] = createSignal<DemoTorrent[]>(INITIAL_TORRENTS)
  const [statusFilter, setStatusFilter] = createSignal<"all" | "downloading" | "seeding" | "paused">("all")
  const [activeTagId, setActiveTagId] = createSignal<string | null>(null)
  const [search, setSearch] = createSignal("")
  const [selectedId, setSelectedId] = createSignal<number>(1)
  const [extraIndex, setExtraIndex] = createSignal(0)
  const [dragOverTagId, setDragOverTagId] = createSignal<string | null>(null)
  const [samples, setSamples] = createSignal<Array<{ down: number; up: number }>>([
    { down: 42, up: 14 },
    { down: 48, up: 16 },
    { down: 53, up: 15 },
    { down: 51, up: 18 },
    { down: 58, up: 17 },
    { down: 61, up: 19 },
    { down: 59, up: 20 },
    { down: 63, up: 18 },
    { down: 60, up: 21 },
    { down: 64, up: 19 },
    { down: 62, up: 20 },
    { down: 63.4, up: 19.7 },
  ])

  let nextId = 5

  function addDemoTorrent() {
    const template = EXTRA_TORRENTS[extraIndex() % EXTRA_TORRENTS.length]
    setExtraIndex((i) => i + 1)
    const id = nextId++
    const created: DemoTorrent = { ...template, id }
    setTorrents((list) => [created, ...list])
    setSelectedId(id)
    setStatusFilter("all")
    setActiveTagId(null)
    const tag = DEMO_TAGS.find((t) => t.id === created.tagId)
    props.onNotify(
      "Torrent added & auto-tagged",
      tag ? `Matched "${tag.name}" -> auto-move to ${tag.folder}` : created.name
    )
  }

  let lastTrigger = 0
  createEffect(
    () => props.addTrigger,
    (val) => {
      if (val > lastTrigger) {
        lastTrigger = val
        addDemoTorrent()
      }
    }
  )

  createEffect(
    () => undefined,
    () => {
      const timer = window.setInterval(() => {
        const nextList = torrents().map((t): DemoTorrent => {
          if (t.status === "downloading") {
            const jitter = (Math.random() - 0.45) * 4.5
            const nextDown = Math.max(8, Math.min(72, Number((t.downMbps + jitter).toFixed(1))))
            const nextUp = Math.max(
              1.2,
              Math.min(14, Number((t.upMbps + (Math.random() - 0.5) * 1.1).toFixed(1)))
            )
            const nextProgress = Math.min(100, Number((t.progress + 0.55).toFixed(1)))
            if (nextProgress >= 100) {
              return {
                ...t,
                progress: 100,
                status: "seeding",
                downMbps: 0,
                upMbps: Math.max(6.4, nextUp),
                peers: Math.max(12, t.peers),
                eta: "Seeding",
                folder: t.autoMoveTo || t.folder,
                autoMoveTo: undefined,
              }
            }
            return { ...t, progress: nextProgress, downMbps: nextDown, upMbps: nextUp }
          }
          if (t.status === "seeding") {
            const nextRatio = Number((t.ratio + 0.01).toFixed(2))
            if (nextRatio >= t.maxRatio) {
              return {
                ...t,
                status: "paused",
                downMbps: 0,
                upMbps: 0,
                peers: 0,
                ratio: nextRatio,
                eta: "Ratio reached",
                seedRule: `Limit enforced (${t.maxRatio.toFixed(2)} ratio)`,
              }
            }
            const nextUp = Math.max(
              3.5,
              Math.min(22, Number((t.upMbps + (Math.random() - 0.5) * 1.8).toFixed(1)))
            )
            return { ...t, upMbps: nextUp, ratio: nextRatio }
          }
          return t
        })

        setTorrents(nextList)
        const totalDownSample = nextList.reduce(
          (acc, t) => acc + (t.status === "downloading" ? t.downMbps : 0),
          0
        )
        const totalUpSample = nextList.reduce(
          (acc, t) => acc + (t.status !== "paused" ? t.upMbps : 0),
          0
        )
        setSamples((prev) => [...prev.slice(1), { down: totalDownSample, up: totalUpSample }])
      }, 1500)

      return () => window.clearInterval(timer)
    }
  )

  const totalDown = createMemo(() =>
    torrents().reduce((acc, t) => acc + (t.status === "downloading" ? t.downMbps : 0), 0)
  )
  const totalUp = createMemo(() =>
    torrents().reduce((acc, t) => acc + (t.status !== "paused" ? t.upMbps : 0), 0)
  )

  const filtered = createMemo(() => {
    const q = search().trim().toLowerCase()
    const st = statusFilter()
    const tagId = activeTagId()
    return torrents().filter((t) => {
      if (tagId && t.tagId !== tagId) return false
      if (!tagId && st !== "all" && t.status !== st) return false
      if (q && !t.name.toLowerCase().includes(q) && !t.folder.toLowerCase().includes(q)) return false
      return true
    })
  })

  const inspected = createMemo(
    () => torrents().find((t) => t.id === selectedId()) ?? filtered()[0] ?? torrents()[0]
  )

  const sparkPaths = createMemo(() => {
    const list = samples()
    const w = 180
    const h = 34
    const maxVal = Math.max(10, ...list.map((s) => Math.max(s.down, s.up)))
    const stepX = w / (list.length - 1)
    const toY = (v: number) => h - 2 - (v / maxVal) * (h - 4)
    const downPts = list.map((s, i) => `${(i * stepX).toFixed(1)},${toY(s.down).toFixed(1)}`)
    const upPts = list.map((s, i) => `${(i * stepX).toFixed(1)},${toY(s.up).toFixed(1)}`)
    const downLine = `M ${downPts.join(" L ")}`
    return {
      downLine,
      downArea: `${downLine} L ${w},${h} L 0,${h} Z`,
      upLine: `M ${upPts.join(" L ")}`,
    }
  })

  function togglePause(id: number) {
    setTorrents((list) =>
      list.map((t) => {
        if (t.id !== id) return t
        if (t.status === "paused") {
          const nextStatus = t.progress >= 100 ? "seeding" : "downloading"
          return {
            ...t,
            status: nextStatus,
            downMbps: nextStatus === "downloading" ? 28.4 : 0,
            upMbps: nextStatus === "seeding" ? 8.2 : 3.1,
            peers: nextStatus === "seeding" ? 16 : 24,
            // Manual resume raises demo ceiling slightly so it doesn't re-pause on the next tick.
            maxRatio: nextStatus === "seeding" && t.ratio >= t.maxRatio ? Number((t.ratio + 1).toFixed(2)) : t.maxRatio,
            eta: nextStatus === "seeding" ? "Seeding" : "1m 08s",
          }
        }
        return { ...t, status: "paused", downMbps: 0, upMbps: 0, peers: 0, eta: "Paused" }
      })
    )
  }

  function assignTag(torrentId: number, tagId: string) {
    const tag = tagFor(tagId)
    if (!tag) return
    setTorrents((list) =>
      list.map((t) => {
        if (t.id !== torrentId) return t
        return {
          ...t,
          tagId,
          maxRatio: tag.maxRatio,
          seedRule: tag.seedRule,
          autoMoveTo: t.progress < 100 ? tag.folder : undefined,
          folder: t.progress >= 100 ? tag.folder : t.folder,
        }
      })
    )
    props.onNotify(`Tagged with ${tag.name}`, `Auto-move target -> ${tag.folder}`)
  }

  function simulateComplete(torrentId: number) {
    const target = torrents().find((t) => t.id === torrentId)
    if (!target || target.progress >= 100) return
    const dest = target.autoMoveTo || target.folder
    setTorrents((list) =>
      list.map((t) =>
        t.id === torrentId
          ? {
              ...t,
              progress: 100,
              status: "seeding",
              downMbps: 0,
              upMbps: 9.8,
              peers: Math.max(14, t.peers),
              eta: "Seeding",
              folder: dest,
              autoMoveTo: undefined,
            }
          : t
      )
    )
    props.onNotify("Completed & auto-moved", `Verified mount -> moved to ${dest}`)
  }

  function tagFor(tagId: string) {
    return DEMO_TAGS.find((t) => t.id === tagId)
  }

  const counts = createMemo(() => {
    const list = torrents()
    return {
      all: list.length,
      downloading: list.filter((t) => t.status === "downloading").length,
      seeding: list.filter((t) => t.status === "seeding").length,
      paused: list.filter((t) => t.status === "paused").length,
    }
  })

  return (
    <div id="demo" class="scroll-mt-24">
      <div class="rounded-2xl border border-border bg-surface shoal-window-shadow overflow-hidden">
        {/* Browser chrome */}
        <div class="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-border bg-sidebar">
          <div class="flex items-center gap-2" aria-hidden="true">
            <span class="size-2.5 rounded-full bg-[#e26449]/75" />
            <span class="size-2.5 rounded-full bg-[#d9a441]/75" />
            <span class="size-2.5 rounded-full bg-[#2f9e6f]/75" />
          </div>
          <div class="flex items-center gap-2 px-3 py-1 rounded-md border border-border bg-background text-[11px] font-mono text-muted-foreground">
            <span class="size-1.5 rounded-full bg-up shoal-pulse" />
            <span>http://mac-mini.local:3031</span>
            <span class="hidden sm:inline text-border">|</span>
            <span class="hidden sm:inline text-foreground/80">rqbit 8.1 · en0</span>
          </div>
          <div class="flex items-center gap-1.5 text-[11px] font-mono text-muted-foreground">
            <span class="hidden md:inline">Interactive preview</span>
          </div>
        </div>

        {/* Shoal App Shell */}
        <div class="grid grid-cols-1 lg:grid-cols-[13.5rem_minmax(0,1fr)_16.5rem] min-h-[27rem]">
          {/* Sidebar */}
          <aside class="hidden lg:flex flex-col border-r border-border bg-sidebar p-3 gap-4 text-xs">
            <div class="flex items-center justify-between px-1">
              <div class="flex items-center gap-2 shoal-brand-swim" data-active={totalDown() > 0 ? "true" : "false"}>
                <ShoalMark width={24} height={24} />
                <div>
                  <div class="font-semibold text-[13px] leading-none text-foreground">Shoal</div>
                  <div class="text-[10px] font-mono text-muted-foreground mt-0.5">24/7 managed</div>
                </div>
              </div>
              <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                3031
              </span>
            </div>

            {/* Status Nav */}
            <div class="flex flex-col gap-0.5">
              <div class="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Transfers
              </div>
              {(
                [
                  { id: "all", label: "All Torrents", icon: IconLayers, count: () => counts().all },
                  { id: "downloading", label: "Downloading", icon: IconDownload, count: () => counts().downloading },
                  { id: "seeding", label: "Seeding", icon: IconUpload, count: () => counts().seeding },
                  { id: "paused", label: "Paused", icon: IconPause, count: () => counts().paused },
                ] as const
              ).map((item) => {
                const Icon = item.icon
                const active = () => !activeTagId() && statusFilter() === item.id
                return (
                  <button
                    type="button"
                    aria-pressed={active() ? "true" : "false"}
                    onClick={() => {
                      setActiveTagId(null)
                      setStatusFilter(item.id)
                    }}
                    class={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border transition-colors cursor-pointer text-left ${
                      active()
                        ? "bg-selected border-primary/30 text-foreground font-semibold"
                        : "border-transparent text-muted-foreground hover:bg-hover hover:text-foreground"
                    }`}
                  >
                    <span class="flex items-center gap-2">
                      <Icon width={13} height={13} />
                      <span>{item.label}</span>
                    </span>
                    <span class="font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded-full bg-muted/80 leading-none">
                      {item.count()}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Tags */}
            <div class="flex flex-col gap-0.5">
              <div class="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Tags &amp; Auto-Move
              </div>
              <For each={DEMO_TAGS}>
                {(tag) => {
                  const active = () => activeTagId() === tag.id
                  const over = () => dragOverTagId() === tag.id
                  const count = () => torrents().filter((t) => t.tagId === tag.id).length
                  return (
                    <button
                      type="button"
                      aria-pressed={active() ? "true" : "false"}
                      onClick={() => setActiveTagId(active() ? null : tag.id)}
                      onDragOver={(e) => {
                        e.preventDefault()
                        setDragOverTagId(tag.id)
                      }}
                      onDragLeave={() => {
                        if (dragOverTagId() === tag.id) setDragOverTagId(null)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDragOverTagId(null)
                        const rawId = e.dataTransfer?.getData("text/shoal-demo-id")
                        const id = rawId ? Number(rawId) : NaN
                        if (Number.isFinite(id)) assignTag(id, tag.id)
                      }}
                      class={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border transition-colors cursor-pointer text-left ${
                        over()
                          ? "bg-primary/18 border-primary text-foreground font-semibold shadow-[inset_0_0_0_1px_var(--ui-primary)]"
                          : active()
                            ? "bg-selected border-primary/30 text-foreground font-semibold"
                            : "border-transparent text-muted-foreground hover:bg-hover hover:text-foreground"
                      }`}
                    >
                      <span class="flex items-center gap-2 min-w-0">
                        <span class="size-2 rounded-full shrink-0" style={{ background: tag.color }} />
                        <span class="truncate">{tag.name}</span>
                      </span>
                      <span class="flex items-center gap-1 shrink-0">
                        <IconSparkleMove width={10} height={10} class="text-move" />
                        <span class="font-mono text-[10px] tabular-nums">{count()}</span>
                      </span>
                    </button>
                  )
                }}
              </For>
            </div>

            {/* Sparkline + Disk footer */}
            <div class="mt-auto pt-3 border-t border-border flex flex-col gap-2.5">
              <div class="rounded-lg border border-border bg-surface p-2">
                <div class="flex items-center justify-between text-[10px] font-mono tabular-nums mb-1">
                  <span class="text-down font-medium">↓ {totalDown().toFixed(1)} MB/s</span>
                  <span class="text-up font-medium">↑ {totalUp().toFixed(1)} MB/s</span>
                </div>
                <svg
                  class="w-full h-8 block"
                  viewBox="0 0 180 34"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path d={sparkPaths().downArea} fill="var(--shoal-down)" opacity="0.14" />
                  <path
                    d={sparkPaths().downLine}
                    fill="none"
                    stroke="var(--shoal-down)"
                    stroke-width="1.6"
                    stroke-linecap="round"
                  />
                  <path
                    d={sparkPaths().upLine}
                    fill="none"
                    stroke="var(--shoal-up)"
                    stroke-width="1.3"
                    stroke-dasharray="3 2"
                    stroke-linecap="round"
                  />
                </svg>
              </div>

              <div class="px-1">
                <div class="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1">
                  <span class="inline-flex items-center gap-1 truncate">
                    <IconHardDrive width={11} height={11} class="text-primary shrink-0" />
                    <span class="truncate">WD_BLACK</span>
                  </span>
                  <span class="tabular-nums text-foreground">1.42 TB free</span>
                </div>
                <div class="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div class="h-full w-[64%] rounded-full bg-down" />
                </div>
              </div>
            </div>
          </aside>

          {/* Main Torrent List */}
          <div class="flex flex-col min-w-0 bg-background">
            {/* Topbar */}
            <div class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-border bg-surface">
              <div class="relative flex-1 min-w-[10rem] max-w-xs">
                <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none">
                  <IconSearch width={13} height={13} />
                </span>
                <input
                  type="search"
                  value={search()}
                  onInput={(e) => setSearch(e.currentTarget.value)}
                  placeholder="Search torrents..."
                  aria-label="Search demo torrents"
                  class="w-full h-8 pl-8 pr-3 rounded-md border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:border-primary"
                />
              </div>

              <div class="flex items-center gap-2">
                <div class="flex lg:hidden items-center gap-1 text-[11px] font-mono tabular-nums text-muted-foreground">
                  <span class="text-down">↓{totalDown().toFixed(0)}</span>
                  <span class="text-up">↑{totalUp().toFixed(0)}</span>
                </div>
                <button
                  type="button"
                  onClick={addDemoTorrent}
                  class="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium cursor-pointer hover:opacity-90 active:scale-[0.98] transition"
                >
                  <IconPlus width={13} height={13} />
                  <span>Drop .torrent</span>
                </button>
              </div>
            </div>

            {/* Mobile Filter Pills */}
            <div class="flex lg:hidden items-center gap-1.5 px-3.5 py-2 border-b border-border overflow-x-auto text-[11px]">
              {(["all", "downloading", "seeding", "paused"] as const).map((st) => (
                <button
                  type="button"
                  aria-pressed={!activeTagId() && statusFilter() === st ? "true" : "false"}
                  onClick={() => {
                    setActiveTagId(null)
                    setStatusFilter(st)
                  }}
                  class={`px-2.5 py-1 rounded-full border capitalize whitespace-nowrap cursor-pointer ${
                    !activeTagId() && statusFilter() === st
                      ? "bg-selected border-primary/40 text-foreground font-medium"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {/* Rows — keyed by stable id so rows update in place across live ticks */}
            <div
              role="list"
              aria-label="Demo torrents"
              class="flex-1 p-3 flex flex-col gap-2 overflow-y-auto max-h-[24rem]"
            >
              <Show
                when={filtered().length > 0}
                fallback={
                  <div class="m-auto py-10 text-center text-xs text-muted-foreground">
                    No torrents match that filter.
                  </div>
                }
              >
                <For each={filtered()} keyed={(t) => t.id}>
                  {(t) => {
                    const tag = createMemo(() => tagFor(t().tagId))
                    const isSelected = createMemo(() => inspected()?.id === t().id)
                    return (
                      <div
                        role="listitem"
                        draggable="true"
                        onDragStart={(e) => {
                          e.dataTransfer?.setData("text/shoal-demo-id", String(t().id))
                        }}
                        onDragEnd={() => setDragOverTagId(null)}
                        class={`group rounded-lg border px-3 py-2.5 transition bg-surface hover:bg-hover ${
                          isSelected()
                            ? "border-primary shadow-[inset_0_0_0_1px_var(--ui-primary)] bg-selected/60"
                            : "border-border"
                        }`}
                      >
                        <div class="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => togglePause(t().id)}
                            aria-label={t().status === "paused" ? `Resume ${t().name}` : `Pause ${t().name}`}
                            title={t().status === "paused" ? "Resume torrent" : "Pause torrent"}
                            class={`mt-0.5 size-7 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition hover:scale-105 ${
                              t().status === "downloading"
                                ? "text-down border-down/35 bg-down/10"
                                : t().status === "seeding"
                                  ? "text-up border-up/35 bg-up/10"
                                  : "text-paused border-paused/35 bg-paused/10"
                            }`}
                          >
                            <Show when={t().status === "paused"} fallback={<IconPause width={12} height={12} />}>
                              <IconPlay width={12} height={12} />
                            </Show>
                          </button>

                          <button
                            type="button"
                            aria-pressed={isSelected() ? "true" : "false"}
                            onClick={() => setSelectedId(t().id)}
                            class="flex-1 min-w-0 text-left cursor-pointer rounded-sm"
                          >
                            <div class="flex items-start justify-between gap-2.5">
                              <div class="min-w-0">
                                <div class="text-[13px] font-medium text-foreground truncate">
                                  {t().name}
                                </div>
                                <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-[11px] text-muted-foreground">
                                  <Show when={tag()}>
                                    {(tg) => (
                                      <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-foreground/90 font-medium text-[10px]">
                                        <span class="size-1.5 rounded-full" style={{ background: tg().color }} />
                                        {tg().name}
                                      </span>
                                    )}
                                  </Show>
                                  <span class="font-mono text-[10.5px] tabular-nums">{t().sizeLabel}</span>
                                  <Show when={t().autoMoveTo}>
                                    <span class="inline-flex items-center gap-1 font-mono text-[10.5px] text-move truncate">
                                      <IconSparkleMove width={10} height={10} />
                                      <span class="truncate">{t().autoMoveTo}</span>
                                    </span>
                                  </Show>
                                  <Show when={!t().autoMoveTo}>
                                    <span class="inline-flex items-center gap-1 font-mono text-[10.5px] truncate">
                                      <IconFolder width={10} height={10} />
                                      <span class="truncate">{t().folder}</span>
                                    </span>
                                  </Show>
                                </div>
                              </div>

                              <div class="text-right shrink-0 font-mono text-[11px] tabular-nums">
                                <div
                                  class={`font-semibold ${
                                    t().status === "downloading"
                                      ? "text-down"
                                      : t().status === "seeding"
                                        ? "text-up"
                                        : "text-paused"
                                  }`}
                                >
                                  {t().progress.toFixed(t().progress === 100 ? 0 : 1)}%
                                </div>
                                <div class="text-[10px] text-muted-foreground mt-0.5">
                                  {t().status === "downloading"
                                    ? `↓ ${t().downMbps.toFixed(1)} MB/s`
                                    : t().status === "seeding"
                                      ? `↑ ${t().upMbps.toFixed(1)} MB/s`
                                      : t().eta}
                                </div>
                              </div>
                            </div>

                            {/* Progress Bar */}
                            <div
                              role="progressbar"
                              aria-label={`${t().name} progress`}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={Math.round(t().progress)}
                              class="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden"
                            >
                              <div
                                class={`h-full rounded-full transition-[width] duration-700 ${
                                  t().status === "downloading"
                                    ? "bg-down"
                                    : t().status === "seeding"
                                      ? "bg-up"
                                      : "bg-paused"
                                }`}
                                style={{ width: `${t().progress}%` }}
                              />
                            </div>
                          </button>
                        </div>
                      </div>
                    )
                  }}
                </For>
              </Show>
            </div>
          </div>

          {/* Inspector Drawer Preview */}
          <aside class="border-t lg:border-t-0 lg:border-l border-border bg-sidebar p-3.5 flex flex-col gap-3 text-xs">
            <Show when={inspected()}>
              {(item) => {
                const cells = createMemo(() => buildPieceCells(item().progress, item().pieceSeed))
                const finished = () => item().progress >= 99.9
                return (
                  <>
                    <div class="flex items-center justify-between gap-2 pb-2 border-b border-border">
                      <span class="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Inspector
                      </span>
                      <span class="font-mono text-[10px] text-muted-foreground">
                        {item().peers} peers · {item().ratio.toFixed(2)}x
                      </span>
                    </div>

                    <div>
                      <div class="font-semibold text-foreground leading-snug break-all text-[12.5px]">
                        {item().name}
                      </div>
                      <div class="font-mono text-[10px] text-muted-foreground mt-1 truncate">
                        {item().infoHash}
                      </div>
                    </div>

                    {/* Piece Availability Map — index-keyed */}
                    <div>
                      <div class="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1.5">
                        <span>Piece map</span>
                        <span class="tabular-nums text-foreground">
                          {finished() ? "96 / 96" : `${cells().filter(Boolean).length} / 96`}
                        </span>
                      </div>
                      <div
                        role="img"
                        aria-label={`Piece availability map: ${finished() ? 96 : cells().filter(Boolean).length} of 96 buckets`}
                        class="grid grid-cols-12 gap-[2px] p-2 rounded-lg border border-border bg-surface"
                      >
                        <For each={cells()} keyed={false}>
                          {(have) => (
                            <span
                              class={`aspect-square rounded-[1.5px] ${
                                have() && finished() ? "bg-up" : have() ? "bg-down" : "bg-muted"
                              }`}
                            />
                          )}
                        </For>
                      </div>
                    </div>

                    {/* Tag switcher (works on mobile & keyboard too) */}
                    <div>
                      <div class="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
                        Tag &amp; Folder
                      </div>
                      <div class="flex flex-wrap gap-1">
                        <For each={DEMO_TAGS}>
                          {(tg) => {
                            const active = () => item().tagId === tg.id
                            return (
                              <button
                                type="button"
                                aria-pressed={active() ? "true" : "false"}
                                onClick={() => assignTag(item().id, tg.id)}
                                class={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] cursor-pointer transition ${
                                  active()
                                    ? "bg-selected border-primary/45 text-foreground font-medium"
                                    : "bg-surface border-border text-muted-foreground hover:text-foreground hover:bg-hover"
                                }`}
                              >
                                <span class="size-1.5 rounded-full" style={{ background: tg.color }} />
                                <span>{tg.name}</span>
                              </button>
                            )
                          }}
                        </For>
                      </div>
                    </div>

                    {/* Automation Rules Summary */}
                    <div class="rounded-lg border border-border bg-surface p-2.5 flex flex-col gap-2">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                          Auto-Move
                        </span>
                        <span class="inline-flex items-center gap-1 text-[10px] font-medium text-move">
                          <IconSparkleMove width={10} height={10} />
                          {item().autoMoveTo ? "Queued on finish" : "Relocated"}
                        </span>
                      </div>
                      <div class="font-mono text-[10.5px] text-foreground truncate">
                        {item().autoMoveTo || item().folder}
                      </div>
                      <div class="pt-1.5 border-t border-border flex items-center justify-between gap-2 text-[10.5px]">
                        <span class="text-muted-foreground">Seed rule</span>
                        <span class="font-mono text-foreground text-right">{item().seedRule}</span>
                      </div>
                    </div>

                    <Show when={!finished()}>
                      <button
                        type="button"
                        onClick={() => simulateComplete(item().id)}
                        class="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-move/40 bg-move/10 text-move text-[11.5px] font-medium hover:bg-move/18 transition cursor-pointer"
                      >
                        <IconSparkleMove width={13} height={13} />
                        <span>Simulate finish &amp; auto-move</span>
                      </button>
                    </Show>

                    <div class="mt-auto flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                      <IconCheckCircle width={13} height={13} class="text-up shrink-0" />
                      <span class="hidden lg:inline">Drag a row to a tag or pick above</span>
                      <span class="lg:hidden">Switch tags or simulate finish above</span>
                    </div>
                  </>
                )
              }}
            </Show>
          </aside>
        </div>
      </div>
    </div>
  )
}
