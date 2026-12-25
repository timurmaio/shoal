import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@ui-sdk/solid/drawer"
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/solid/progress"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs"
import { BreakableName } from "../../../shared/components/BreakableName"
import {
  IconClose,
  IconCopy,
  IconDownload,
  IconFolderMove,
  IconMagnet,
  IconPause,
  IconPlay,
  IconSparkleMove,
  IconTrash,
} from "../../../shared/components/Icons"
import { SortableTh } from "../../../shared/components/SortableTh"
import type { PeerStats, PeerStatsSnapshot } from "../../../shared/types/rqbit"
import {
  buildMagnetLink,
  formatBytes,
  formatEta,
  formatPeerSpeed,
  formatRatio,
  formatSpeedMbps,
  getDerivedStatus,
  getNonPaddingFileIndices,
  getProgressPercent,
  getStatusLabel,
  progressTone,
} from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { describeSeedLimit, resolveEffectiveSeedLimit } from "../utils/seed-limits"
import { FileTree } from "./FileTree"
import { PieceMap } from "./PieceMap"

interface InspectorDrawerProps {
  store: ShoalStore
}

interface PeerWithSpeed {
  addr: string
  stats: PeerStats
  downBps: number
  upBps: number
}

type PeerSortCol = "addr" | "proto" | "client" | "downBps" | "upBps" | "fetched" | "uploaded"

const PEER_COLUMNS: Array<{ id: PeerSortCol; label: string; ariaLabel?: string }> = [
  { id: "addr", label: "Peer" },
  { id: "proto", label: "Proto" },
  { id: "client", label: "Client" },
  { id: "downBps", label: "↓/s", ariaLabel: "Download speed" },
  { id: "upBps", label: "↑/s", ariaLabel: "Upload speed" },
  { id: "fetched", label: "Down", ariaLabel: "Downloaded" },
  { id: "uploaded", label: "Up", ariaLabel: "Uploaded" },
]

const SPEED_WINDOW_MS = 5000

const STAT_CARD_CLASS = "px-3 py-2.5 rounded-ui border border-border bg-surface flex flex-col gap-0.5"
const INFO_ROW_CLASS =
  "flex items-center justify-between gap-3 min-h-9 px-3 py-1.5 border-b border-border last:border-b-0 text-xs"
const INFO_VAL_CLASS = "flex-1 min-w-0 text-end tabular-nums truncate font-mono"

export function InspectorDrawer(props: InspectorDrawerProps) {
  const torrent = () => props.store.inspectedTorrent()
  const details = () => props.store.inspectedDetails()
  const isOpen = () => props.store.inspectedId() !== null && torrent() !== null

  const [peerSortCol, setPeerSortCol] = createSignal<PeerSortCol>("downBps")
  const [peerSortDir, setPeerSortDir] = createSignal<"asc" | "desc">("desc")
  const [peersWithSpeed, setPeersWithSpeed] = createSignal<PeerWithSpeed[]>([])

  let prevPeerSnap: { torrentId: number; snapshot: PeerStatsSnapshot; ts: number } | null = null
  const peerHistory = new Map<string, Array<{ down: number; up: number; ts: number }>>()

  createEffect(
    () => ({ id: props.store.inspectedId(), snap: props.store.inspectedPeers() }),
    ({ id, snap }) => {
      if (id === null || !snap) {
        setPeersWithSpeed([])
        if (id === null) {
          prevPeerSnap = null
          peerHistory.clear()
        }
        return
      }

      if (prevPeerSnap && prevPeerSnap.torrentId !== id) {
        prevPeerSnap = null
        peerHistory.clear()
      }

      const now = Date.now()
      const prev = prevPeerSnap
      const next: PeerWithSpeed[] = Object.entries(snap.peers).map(([addr, stats]) => {
        let instDown = 0
        let instUp = 0
        if (prev && prev.snapshot.peers[addr]) {
          const dt = (now - prev.ts) / 1000
          if (dt > 0.05) {
            const p = prev.snapshot.peers[addr]
            instDown = Math.max(0, (stats.counters.fetched_bytes - p.counters.fetched_bytes) / dt)
            instUp = Math.max(0, (stats.counters.uploaded_bytes - p.counters.uploaded_bytes) / dt)
          }
        }

        const samples = (peerHistory.get(addr) ?? []).filter((s) => now - s.ts <= SPEED_WINDOW_MS)
        samples.push({ down: instDown, up: instUp, ts: now })
        peerHistory.set(addr, samples)

        const downBps = samples.reduce((sum, s) => sum + s.down, 0) / samples.length
        const upBps = samples.reduce((sum, s) => sum + s.up, 0) / samples.length
        return { addr, stats, downBps, upBps }
      })

      for (const addr of peerHistory.keys()) {
        if (!snap.peers[addr]) peerHistory.delete(addr)
      }

      prevPeerSnap = { torrentId: id, snapshot: snap, ts: now }
      setPeersWithSpeed(next)
    }
  )

  const sortedPeers = createMemo(() => {
    const col = peerSortCol()
    const mult = peerSortDir() === "asc" ? 1 : -1
    return [...peersWithSpeed()].sort((a, b) => {
      switch (col) {
        case "addr":
          return a.addr.localeCompare(b.addr) * mult
        case "proto":
          return (a.stats.conn_kind || "").localeCompare(b.stats.conn_kind || "") * mult
        case "client":
          return (a.stats.client_name || "").localeCompare(b.stats.client_name || "") * mult
        case "downBps":
          return (a.downBps - b.downBps) * mult
        case "upBps":
          return (a.upBps - b.upBps) * mult
        case "fetched":
          return (a.stats.counters.fetched_bytes - b.stats.counters.fetched_bytes) * mult
        case "uploaded":
          return (a.stats.counters.uploaded_bytes - b.stats.counters.uploaded_bytes) * mult
      }
    })
  })

  function handlePeerSort(col: PeerSortCol) {
    if (peerSortCol() === col) {
      setPeerSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setPeerSortCol(col)
      setPeerSortDir("desc")
    }
  }

  function handleFileSelectionChange(nextIndices: number[]) {
    const t = torrent()
    if (!t) return
    if (nextIndices.length === 0) {
      props.store.toaster("At least one file must stay selected", { type: "error" })
      return
    }
    void props.store.updateOnlyFiles(t.id, nextIndices)
  }

  return (
    <Drawer
      side="right"
      open={isOpen()}
      onOpenChange={(open) => {
        if (!open) props.store.setInspectedId(null)
      }}
    >
      <DrawerBackdrop />
      <DrawerContent
        class="w-[min(36rem,94vw)] max-w-[94vw] max-h-dvh h-full p-0 gap-0 max-[860px]:w-screen max-[860px]:max-w-[100vw] max-[860px]:rounded-none max-[860px]:border-0"
        initialFocus="content"
      >
        <Show when={torrent()}>
          {(t) => {
            const pct = () => getProgressPercent(t())
            const status = () => getDerivedStatus(t())
            const isRunning = () =>
              t().stats?.state === "live" || t().stats?.state === "initializing"
            const assignedIds = () => props.store.torrentTags()[t().info_hash] || []
            const uploaded = () => t().stats?.live?.snapshot.uploaded_bytes || 0
            const downloaded = () => t().stats?.progress_bytes || 0
            const totalPieces = () => t().total_pieces || 0
            const pieceSize = () =>
              totalPieces() > 0 && t().stats?.total_bytes
                ? t().stats!.total_bytes / totalPieces()
                : 0
            const peerStats = () => t().stats?.live?.snapshot.peer_stats || null
            const seedLimitText = () =>
              describeSeedLimit(
                resolveEffectiveSeedLimit(
                  props.store.getTagsForTorrent(t().info_hash),
                  props.store.settings()
                )
              )

            const visibleFileCount = () =>
              details() ? getNonPaddingFileIndices(details()!.files).length : 0

            const includedFileIndices = () =>
              (details()?.files || [])
                .map((f, idx) => (!f.attributes?.padding && f.included ? idx : -1))
                .filter((idx) => idx >= 0)

            return (
              <>
                <div class="flex items-start justify-between gap-3 px-5 pt-[1.125rem] pb-3.5 border-b border-border max-[860px]:pt-[max(1rem,env(safe-area-inset-top))]">
                  <div class="flex flex-col gap-1 min-w-0 [&_[data-slot=drawer-title]]:line-clamp-3 [&_[data-slot=drawer-title]]:text-[0.9375rem] [&_[data-slot=drawer-title]]:leading-[1.35] [&_[data-slot=drawer-title]]:[overflow-wrap:anywhere] [&_[data-slot=drawer-description]]:m-0 [&_[data-slot=drawer-description]]:text-xs">
                    <DrawerTitle dir="auto" title={t().name || t().info_hash}>
                      <BreakableName name={t().name || t().info_hash} />
                    </DrawerTitle>
                    <DrawerDescription>
                      <span>{getStatusLabel(t())}</span>
                      {" · "}
                      <span class="tabular-nums">{pct().toFixed(1)}%</span>
                      {" · "}
                      <span class="tabular-nums">{formatBytes(t().stats?.total_bytes || 0)}</span>
                    </DrawerDescription>
                  </div>
                  <DrawerClose
                    class="size-11 p-0 border-transparent bg-transparent shrink-0"
                    aria-label="Close inspector"
                  >
                    <IconClose width={15} height={15} />
                  </DrawerClose>
                </div>

                <Tabs
                  defaultValue="overview"
                  class="flex-1 min-h-0 overflow-hidden [&_[data-slot=tabs-list]]:px-5 [&_[data-slot=tabs-list]]:bg-sidebar [&_[data-slot=tabs-panel]]:px-5 [&_[data-slot=tabs-panel]]:pt-4 [&_[data-slot=tabs-panel]]:pb-6 max-[860px]:[&_[data-slot=tabs-panel]]:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-[860px]:[&_[data-slot=tabs-panel]]:overscroll-contain max-[640px]:[&_[data-slot=tabs-panel]]:px-4"
                >
                  <TabsList aria-label="Torrent details sections">
                    <TabsTab value="overview">Overview</TabsTab>
                    <TabsTab value="files">Files ({visibleFileCount()})</TabsTab>
                    <TabsTab value="pieces">Pieces</TabsTab>
                    <TabsTab value="peers">Peers ({sortedPeers().length})</TabsTab>
                  </TabsList>

                  <TabsPanel value="overview" class="overflow-auto flex-1">
                    <div class="flex flex-col gap-3.5">
                      <div class="flex flex-wrap gap-1.5 max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&>[data-slot=button]]:h-10">
                        <Button
                          data-variant="solid"
                          onClick={() => {
                            if (isRunning()) void props.store.pauseTorrent(t().id)
                            else void props.store.startTorrent(t().id)
                          }}
                        >
                          {isRunning() ? (
                            <>
                              <IconPause width={14} height={14} />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <IconPlay width={14} height={14} />
                              <span>Start</span>
                            </>
                          )}
                        </Button>
                        <Button onClick={() => props.store.setMoveTargetIds([t().id])}>
                          <IconFolderMove width={14} height={14} />
                          <span>Move</span>
                        </Button>
                        <Button
                          onClick={() => {
                            void props.store.copyText(
                              buildMagnetLink(t().info_hash, t().name),
                              "Magnet link copied"
                            )
                          }}
                        >
                          <IconMagnet width={14} height={14} />
                          <span>Magnet</span>
                        </Button>
                        <Button onClick={() => void props.store.copyPlaylistUrl(t().id)}>
                          <IconCopy width={14} height={14} />
                          <span>Playlist URL</span>
                        </Button>
                        <Button onClick={() => void props.store.downloadTorrentMetadata(t().id)}>
                          <IconDownload width={14} height={14} />
                          <span>.torrent</span>
                        </Button>
                        <Button
                          data-variant="destructive"
                          onClick={() => props.store.setDeleteTargetIds([t().id])}
                        >
                          <IconTrash width={14} height={14} />
                          <span>Remove</span>
                        </Button>
                      </div>

                      <div
                        class="flex items-center gap-2.5 max-[640px]:gap-2 [&_[data-slot=progress]]:min-w-0 [&_[data-slot=progress]]:gap-0 [&_[data-slot=progress-track]]:h-1.5 [&_[data-slot=progress-track]]:rounded-full"
                        data-tone={progressTone(status())}
                      >
                        <Progress value={pct()} max={100} aria-label="Overall progress">
                          <ProgressTrack>
                            <ProgressIndicator />
                          </ProgressTrack>
                        </Progress>
                        <span class="shrink-0 w-[6ch] text-xs text-end whitespace-nowrap font-mono tabular-nums">
                          {pct().toFixed(1)}%
                        </span>
                      </div>

                      <div class="grid grid-cols-2 gap-2.5">
                        <div class={STAT_CARD_CLASS}>
                          <span class="text-[0.6875rem] text-muted-foreground">Download</span>
                          <span class="font-mono text-sm font-semibold tabular-nums truncate text-down">
                            {formatSpeedMbps(t().stats?.live?.download_speed.mbps)}
                          </span>
                        </div>
                        <div class={STAT_CARD_CLASS}>
                          <span class="text-[0.6875rem] text-muted-foreground">Upload</span>
                          <span class="font-mono text-sm font-semibold tabular-nums truncate text-up">
                            {formatSpeedMbps(t().stats?.live?.upload_speed.mbps)}
                          </span>
                        </div>
                        <div class={STAT_CARD_CLASS}>
                          <span class="text-[0.6875rem] text-muted-foreground">
                            Uploaded / Ratio
                          </span>
                          <span class="font-mono text-sm font-semibold tabular-nums truncate">
                            {formatBytes(uploaded())} ({formatRatio(uploaded(), downloaded())})
                          </span>
                        </div>
                        <div class={STAT_CARD_CLASS}>
                          <span class="text-[0.6875rem] text-muted-foreground">ETA</span>
                          <span class="font-mono text-sm font-semibold tabular-nums truncate">
                            {t().stats?.finished
                              ? "Finished"
                              : formatEta(t().stats?.live?.time_remaining?.duration?.secs)}
                          </span>
                        </div>
                      </div>

                      <div class="flex flex-col gap-2">
                        <div class="flex items-center justify-between gap-3">
                          <span class="text-[0.8125rem] font-semibold">Tags</span>
                          <button
                            type="button"
                            class="shrink-0 px-1 py-0.5 border-0 rounded-[calc(var(--ui-radius)*0.75)] bg-transparent text-primary text-xs font-medium cursor-pointer hover:underline hover:underline-offset-[0.1875rem]"
                            onClick={() => {
                              props.store.setEditingTagId(null)
                              props.store.setTagManagerOpen(true)
                            }}
                          >
                            Manage
                          </button>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                          <For each={props.store.tags()}>
                            {(tag) => {
                              const active = () => assignedIds().includes(tag.id)
                              return (
                                <button
                                  type="button"
                                  class="inline-flex items-center gap-[0.3rem] px-[0.6rem] py-[0.2rem] max-[860px]:min-h-9 max-[860px]:px-3 rounded-full text-[0.6875rem] font-medium border border-[color-mix(in_oklab,var(--tag-color,var(--ui-primary))_35%,var(--ui-border))] bg-[color-mix(in_oklab,var(--tag-color,var(--ui-primary))_12%,var(--ui-background))] text-foreground whitespace-nowrap min-w-0 max-w-44 cursor-pointer aria-[pressed=false]:border-border aria-[pressed=false]:bg-transparent aria-[pressed=false]:text-muted-foreground [&_svg]:shrink-0 [&_svg]:text-move"
                                  aria-pressed={active() ? "true" : "false"}
                                  title={
                                    tag.autoMoveOnComplete
                                      ? `Moves to ${tag.targetFolder} when finished`
                                      : tag.targetFolder
                                  }
                                  style={{ "--tag-color": tag.color }}
                                  onClick={() =>
                                    props.store.toggleTagForTorrent(t().info_hash, tag.id)
                                  }
                                >
                                  <span class="shrink-0 size-1.5 rounded-full bg-[var(--tag-color,var(--ui-primary))]" />
                                  <span class="min-w-0 truncate">{tag.name}</span>
                                  <Show when={tag.autoMoveOnComplete}>
                                    <IconSparkleMove width={11} height={11} />
                                  </Show>
                                </button>
                              )
                            }}
                          </For>
                        </div>
                      </div>

                      <div class="flex flex-col border border-border rounded-ui overflow-hidden">
                        <div class={INFO_ROW_CLASS}>
                          <span class="text-muted-foreground shrink-0">Folder</span>
                          <span class={INFO_VAL_CLASS} title={t().output_folder}>
                            {t().output_folder}
                          </span>
                        </div>
                        <Show when={seedLimitText()}>
                          {(label) => (
                            <div class={INFO_ROW_CLASS}>
                              <span class="text-muted-foreground shrink-0">Seed limit</span>
                              <span class={INFO_VAL_CLASS}>{label()}</span>
                            </div>
                          )}
                        </Show>
                        <div class={INFO_ROW_CLASS}>
                          <span class="text-muted-foreground shrink-0">Infohash</span>
                          <span class={INFO_VAL_CLASS} title={t().info_hash}>
                            {t().info_hash}
                          </span>
                          <button
                            type="button"
                            class="inline-flex items-center justify-center size-[1.375rem] border border-transparent rounded-ui bg-transparent text-muted-foreground cursor-pointer p-0 hover:bg-hover hover:border-border hover:text-foreground"
                            aria-label="Copy infohash"
                            onClick={() => {
                              void props.store.copyText(t().info_hash, "Infohash copied")
                            }}
                          >
                            <IconCopy width={12} height={12} />
                          </button>
                        </div>
                        <div class={INFO_ROW_CLASS}>
                          <span class="text-muted-foreground shrink-0">Pieces</span>
                          <span class={INFO_VAL_CLASS}>
                            {(
                              t().stats?.live?.snapshot.downloaded_and_checked_pieces ??
                              (t().stats?.finished ? totalPieces() : 0)
                            ).toLocaleString()}{" "}
                            / {totalPieces().toLocaleString()}
                            {pieceSize() > 0 ? ` (${formatBytes(pieceSize())} each)` : ""}
                          </span>
                        </div>
                        <Show when={peerStats()}>
                          {(p) => (
                            <div class={INFO_ROW_CLASS}>
                              <span class="text-muted-foreground shrink-0">Peers</span>
                              <span class={INFO_VAL_CLASS}>
                                <span class="text-up">{p().live} live</span>
                                {" · "}
                                {p().connecting} conn · {p().queued} queued · {p().seen} seen ·{" "}
                                <span class="text-destructive">{p().dead} dead</span>
                              </span>
                            </div>
                          )}
                        </Show>
                      </div>
                    </div>
                  </TabsPanel>

                  <TabsPanel value="files" class="overflow-auto flex-1">
                    <div class="flex flex-col gap-3.5">
                      <div class="flex items-center justify-between gap-3">
                        <span class="text-xs leading-[1.45] text-muted-foreground">
                          Unticked files aren't downloaded.
                        </span>
                        <Button onClick={() => void props.store.copyPlaylistUrl(t().id)}>
                          <IconCopy width={12} height={12} />
                          <span>Playlist URL</span>
                        </Button>
                      </div>

                      <Show
                        when={details()}
                        fallback={
                          <div class="m-auto max-w-md px-6 py-10 text-center flex flex-col items-center gap-3">
                            <p class="m-0 text-muted-foreground text-[0.8125rem]">Loading files…</p>
                          </div>
                        }
                      >
                        {(d) => (
                          <FileTree
                            files={d().files ?? []}
                            fileProgress={t().stats?.file_progress}
                            selectedIndices={includedFileIndices()}
                            onSelectionChange={handleFileSelectionChange}
                            showProgress
                            getStreamUrl={(fileIdx, filename) =>
                              props.store.getStreamUrl(t().id, fileIdx, filename)
                            }
                          />
                        )}
                      </Show>
                    </div>
                  </TabsPanel>

                  <TabsPanel value="pieces" class="overflow-auto flex-1">
                    <div class="flex flex-col gap-3.5">
                      <div class="flex items-center justify-between gap-3">
                        <span class="text-xs leading-[1.45] text-muted-foreground">
                          Filled squares are on disk.
                        </span>
                        <span class="font-mono tabular-nums text-xs">
                          {totalPieces().toLocaleString()} pieces
                          {pieceSize() > 0 ? ` · ${formatBytes(pieceSize())}/pc` : ""}
                        </span>
                      </div>
                      <PieceMap
                        haves={props.store.inspectedHaves()}
                        totalPieces={totalPieces() || 1}
                        finished={Boolean(t().stats?.finished)}
                      />
                    </div>
                  </TabsPanel>

                  <TabsPanel value="peers" class="overflow-auto flex-1">
                    <Show
                      when={sortedPeers().length > 0}
                      fallback={
                        <div class="m-auto max-w-md px-6 py-10 text-center flex flex-col items-center gap-3">
                          <p class="m-0 text-muted-foreground text-[0.8125rem]">
                            No peers connected right now.
                          </p>
                        </div>
                      }
                    >
                      <div class="overflow-x-auto border border-border rounded-ui">
                        <table class="w-full border-collapse text-xs [&_th]:px-2.5 [&_th]:py-[0.45rem] [&_th]:text-left [&_th]:border-b [&_th]:border-border [&_th]:bg-sidebar [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:text-muted-foreground [&_td]:px-2.5 [&_td]:py-[0.45rem] [&_td]:text-left [&_td]:border-b [&_td]:border-border [&_td]:whitespace-nowrap [&_tr:last-child_td]:border-b-0">
                          <thead>
                            <tr>
                              <For each={PEER_COLUMNS}>
                                {(col) => (
                                  <SortableTh
                                    label={col.label}
                                    ariaLabel={col.ariaLabel}
                                    active={peerSortCol() === col.id}
                                    dir={peerSortDir()}
                                    onSort={() => handlePeerSort(col.id)}
                                  />
                                )}
                              </For>
                            </tr>
                          </thead>
                          <tbody>
                            <For each={sortedPeers()} keyed={(peer) => peer.addr}>
                              {(peer) => (
                                <tr>
                                  <td class="font-mono tabular-nums">{peer().addr}</td>
                                  <td class="font-mono tabular-nums">
                                    {peer().stats.conn_kind?.toUpperCase() || "—"}
                                  </td>
                                  <td
                                    class="max-w-36 truncate"
                                    title={peer().stats.client_name ?? undefined}
                                  >
                                    {peer().stats.client_name || "Unknown"}
                                  </td>
                                  <td class="font-mono tabular-nums text-down">
                                    {formatPeerSpeed(peer().downBps)}
                                  </td>
                                  <td class="font-mono tabular-nums text-up">
                                    {formatPeerSpeed(peer().upBps)}
                                  </td>
                                  <td class="font-mono tabular-nums">
                                    {formatBytes(peer().stats.counters.fetched_bytes)}
                                  </td>
                                  <td class="font-mono tabular-nums">
                                    {formatBytes(peer().stats.counters.uploaded_bytes)}
                                  </td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                      </div>
                    </Show>
                  </TabsPanel>
                </Tabs>
              </>
            )
          }}
        </Show>
      </DrawerContent>
    </Drawer>
  )
}
