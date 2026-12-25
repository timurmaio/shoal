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
      <DrawerContent class="shoal-inspector-drawer" initialFocus="content">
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
                <div class="shoal-drawer-header">
                  <div class="shoal-drawer-title-group">
                    <DrawerTitle dir="auto" title={t().name || t().info_hash}>
                      <BreakableName name={t().name || t().info_hash} />
                    </DrawerTitle>
                    <DrawerDescription>
                      <span>{getStatusLabel(t())}</span>
                      {" · "}
                      <span class="tabular">{pct().toFixed(1)}%</span>
                      {" · "}
                      <span class="tabular">{formatBytes(t().stats?.total_bytes || 0)}</span>
                    </DrawerDescription>
                  </div>
                  <DrawerClose aria-label="Close inspector">
                    <IconClose width={15} height={15} />
                  </DrawerClose>
                </div>

                <Tabs
                  defaultValue="overview"
                  class="shoal-drawer-tabs"
                  style={{ flex: 1, "min-height": 0, overflow: "hidden" }}
                >
                  <TabsList aria-label="Torrent details sections">
                    <TabsTab value="overview">Overview</TabsTab>
                    <TabsTab value="files">Files ({visibleFileCount()})</TabsTab>
                    <TabsTab value="pieces">Pieces</TabsTab>
                    <TabsTab value="peers">Peers ({sortedPeers().length})</TabsTab>
                  </TabsList>

                  <TabsPanel value="overview" style={{ overflow: "auto", flex: 1 }}>
                    <div class="shoal-form-stack">
                      <div class="shoal-inspector-actions">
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
                            void navigator.clipboard.writeText(
                              buildMagnetLink(t().info_hash, t().name)
                            )
                            props.store.toaster("Magnet link copied")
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

                      <div class="shoal-progress-wrap" data-tone={progressTone(status())}>
                        <Progress value={pct()} max={100} aria-label="Overall progress">
                          <ProgressTrack>
                            <ProgressIndicator />
                          </ProgressTrack>
                        </Progress>
                        <span class="shoal-progress-pct mono">{pct().toFixed(1)}%</span>
                      </div>

                      <div class="shoal-kv-grid">
                        <div class="shoal-stat-card">
                          <span class="shoal-stat-label">Download</span>
                          <span class="shoal-stat-value" style={{ color: "var(--shoal-down)" }}>
                            {formatSpeedMbps(t().stats?.live?.download_speed.mbps)}
                          </span>
                        </div>
                        <div class="shoal-stat-card">
                          <span class="shoal-stat-label">Upload</span>
                          <span class="shoal-stat-value" style={{ color: "var(--shoal-up)" }}>
                            {formatSpeedMbps(t().stats?.live?.upload_speed.mbps)}
                          </span>
                        </div>
                        <div class="shoal-stat-card">
                          <span class="shoal-stat-label">Uploaded / Ratio</span>
                          <span class="shoal-stat-value">
                            {formatBytes(uploaded())} ({formatRatio(uploaded(), downloaded())})
                          </span>
                        </div>
                        <div class="shoal-stat-card">
                          <span class="shoal-stat-label">ETA</span>
                          <span class="shoal-stat-value">
                            {t().stats?.finished
                              ? "Finished"
                              : formatEta(t().stats?.live?.time_remaining?.duration?.secs)}
                          </span>
                        </div>
                      </div>

                      <div class="shoal-form-stack" style={{ gap: "0.5rem" }}>
                        <div class="shoal-form-row">
                          <span class="shoal-section-title">Tags</span>
                          <button
                            type="button"
                            class="shoal-text-btn"
                            onClick={() => {
                              props.store.setEditingTagId(null)
                              props.store.setTagManagerOpen(true)
                            }}
                          >
                            Manage
                          </button>
                        </div>
                        <div style={{ display: "flex", "flex-wrap": "wrap", gap: "0.375rem" }}>
                          <For each={props.store.tags()}>
                            {(tag) => {
                              const active = () => assignedIds().includes(tag.id)
                              return (
                                <button
                                  type="button"
                                  class="shoal-tag-pill shoal-tag-toggle"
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
                                  <span class="shoal-tag-pill-dot" />
                                  <span class="shoal-truncate">{tag.name}</span>
                                  <Show when={tag.autoMoveOnComplete}>
                                    <IconSparkleMove width={11} height={11} />
                                  </Show>
                                </button>
                              )
                            }}
                          </For>
                        </div>
                      </div>

                      <div class="shoal-info-list">
                        <div class="shoal-info-row">
                          <span class="shoal-info-key">Folder</span>
                          <span class="shoal-info-val" title={t().output_folder}>
                            {t().output_folder}
                          </span>
                        </div>
                        <Show when={seedLimitText()}>
                          {(label) => (
                            <div class="shoal-info-row">
                              <span class="shoal-info-key">Seed limit</span>
                              <span class="shoal-info-val">{label()}</span>
                            </div>
                          )}
                        </Show>
                        <div class="shoal-info-row">
                          <span class="shoal-info-key">Infohash</span>
                          <span class="shoal-info-val" title={t().info_hash}>
                            {t().info_hash}
                          </span>
                          <button
                            type="button"
                            class="shoal-nav-heading-btn"
                            aria-label="Copy infohash"
                            onClick={() => {
                              void navigator.clipboard.writeText(t().info_hash)
                              props.store.toaster("Infohash copied")
                            }}
                          >
                            <IconCopy width={12} height={12} />
                          </button>
                        </div>
                        <div class="shoal-info-row">
                          <span class="shoal-info-key">Pieces</span>
                          <span class="shoal-info-val">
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
                            <div class="shoal-info-row">
                              <span class="shoal-info-key">Peers</span>
                              <span class="shoal-info-val">
                                <span style={{ color: "var(--shoal-up)" }}>{p().live} live</span>
                                {" · "}
                                {p().connecting} conn · {p().queued} queued · {p().seen} seen ·{" "}
                                <span style={{ color: "var(--ui-destructive)" }}>
                                  {p().dead} dead
                                </span>
                              </span>
                            </div>
                          )}
                        </Show>
                      </div>
                    </div>
                  </TabsPanel>

                  <TabsPanel value="files" style={{ overflow: "auto", flex: 1 }}>
                    <div class="shoal-form-stack">
                      <div class="shoal-form-row">
                        <span class="shoal-section-desc">Unticked files aren't downloaded.</span>
                        <Button onClick={() => void props.store.copyPlaylistUrl(t().id)}>
                          <IconCopy width={12} height={12} />
                          <span>Playlist URL</span>
                        </Button>
                      </div>

                      <Show
                        when={details()}
                        fallback={
                          <div class="shoal-empty">
                            <p>Loading files…</p>
                          </div>
                        }
                      >
                        {(d) => (
                          <FileTree
                            files={d().files}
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

                  <TabsPanel value="pieces" style={{ overflow: "auto", flex: 1 }}>
                    <div class="shoal-form-stack">
                      <div class="shoal-form-row">
                        <span class="shoal-section-desc">Filled squares are on disk.</span>
                        <span class="mono" style={{ "font-size": "0.75rem" }}>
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

                  <TabsPanel value="peers" style={{ overflow: "auto", flex: 1 }}>
                    <Show
                      when={sortedPeers().length > 0}
                      fallback={
                        <div class="shoal-empty">
                          <p>No peers connected right now.</p>
                        </div>
                      }
                    >
                      <div class="shoal-peers-wrap">
                        <table class="shoal-peers-table">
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
                                  <td class="mono">{peer().addr}</td>
                                  <td class="mono">
                                    {peer().stats.conn_kind?.toUpperCase() || "—"}
                                  </td>
                                  <td
                                    class="shoal-peer-client"
                                    title={peer().stats.client_name ?? undefined}
                                  >
                                    {peer().stats.client_name || "Unknown"}
                                  </td>
                                  <td class="mono" style={{ color: "var(--shoal-down)" }}>
                                    {formatPeerSpeed(peer().downBps)}
                                  </td>
                                  <td class="mono" style={{ color: "var(--shoal-up)" }}>
                                    {formatPeerSpeed(peer().upBps)}
                                  </td>
                                  <td class="mono">
                                    {formatBytes(peer().stats.counters.fetched_bytes)}
                                  </td>
                                  <td class="mono">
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
