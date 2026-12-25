import { createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@ui-sdk/solid/meter"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/solid/popover"
import {
  IconAlert,
  IconCheckCircle,
  IconDownload,
  IconEdit,
  IconGauge,
  IconLayers,
  IconPause,
  IconPlus,
  IconSparkleMove,
  IconUpload,
  ShoalMark,
} from "../../../shared/components/Icons"
import type { StatusFilter, TagDefinition } from "../../../shared/types/shoal"
import { formatBytes, formatSpeedBps, formatSpeedMbps, formatUptime } from "../../../shared/utils/format"
import { NEW_TAG_ID, type ShoalStore } from "../../../state/store"
import { BandwidthSparkline } from "./BandwidthSparkline"

interface SidebarProps {
  store: ShoalStore
}

function diskUsageLevel(usedPercent: number): "ok" | "high" | "critical" {
  if (usedPercent >= 95) return "critical"
  if (usedPercent >= 85) return "high"
  return "ok"
}

const STATUS_ITEMS: Array<{
  id: StatusFilter
  label: string
  icon: () => ReturnType<typeof IconLayers>
}> = [
  { id: "all", label: "All Torrents", icon: () => <IconLayers width={15} height={15} /> },
  { id: "downloading", label: "Downloading", icon: () => <IconDownload width={15} height={15} /> },
  { id: "seeding", label: "Seeding", icon: () => <IconUpload width={15} height={15} /> },
  { id: "completed", label: "Completed", icon: () => <IconCheckCircle width={15} height={15} /> },
  { id: "paused", label: "Paused", icon: () => <IconPause width={15} height={15} /> },
  { id: "error", label: "Errors", icon: () => <IconAlert width={15} height={15} /> },
]

export function Sidebar(props: SidebarProps) {
  const [dragOverTagId, setDragOverTagId] = createSignal<string | null>(null)
  const [downLimitMb, setDownLimitMb] = createSignal("")
  const [upLimitMb, setUpLimitMb] = createSignal("")
  const [limitsOpen, setLimitsOpen] = createSignal(false)

  function openLimitsPopover(open: boolean) {
    setLimitsOpen(open)
    if (open) {
      const lim = props.store.limits()
      setDownLimitMb(
        lim.download_bps && lim.download_bps > 0
          ? String(Number((lim.download_bps / (1024 * 1024)).toFixed(2)))
          : ""
      )
      setUpLimitMb(
        lim.upload_bps && lim.upload_bps > 0
          ? String(Number((lim.upload_bps / (1024 * 1024)).toFixed(2)))
          : ""
      )
    }
  }

  function handleSaveLimits(e: Event) {
    e.preventDefault()
    const d = Number.parseFloat(downLimitMb())
    const u = Number.parseFloat(upLimitMb())
    void props.store.updateSpeedLimits({
      download_bps: Number.isFinite(d) && d > 0 ? Math.round(d * 1024 * 1024) : null,
      upload_bps: Number.isFinite(u) && u > 0 ? Math.round(u * 1024 * 1024) : null,
    })
    setLimitsOpen(false)
  }

  function handleTagDragOver(e: DragEvent, tagId: string) {
    e.preventDefault()
    e.stopPropagation()
    setDragOverTagId(tagId)
  }

  function handleTagDragLeave(tagId: string) {
    if (dragOverTagId() === tagId) setDragOverTagId(null)
  }

  function handleTagDrop(e: DragEvent, tag: TagDefinition) {
    e.preventDefault()
    e.stopPropagation()
    setDragOverTagId(null)

    const torrentHash = e.dataTransfer?.getData("application/x-shoal-torrent-hash")
    if (torrentHash) {
      props.store.assignTagToTorrent(torrentHash, tag.id, true)
      props.store.toaster(`Tagged with ${tag.name}`, {
        description: tag.autoMoveOnComplete
          ? `Will auto-move to ${tag.targetFolder} on finish`
          : `Assigned ${tag.name}`,
      })
      return
    }

    const files = Array.from(e.dataTransfer?.files || []).filter((f) =>
      f.name.toLowerCase().endsWith(".torrent")
    )
    if (files.length > 0) {
      props.store.openAddWithFiles(files, tag.id)
      return
    }

    const text = e.dataTransfer?.getData("text/plain")?.trim()
    if (text && (text.startsWith("magnet:") || text.startsWith("http"))) {
      props.store.openAddWithMagnet(text, tag.id)
    }
  }

  const connLabel = () => {
    const st = props.store.connectionStatus()
    if (st === "connected")
      return props.store.rqbitVersion() ? `v${props.store.rqbitVersion()}` : "Live"
    if (st === "error") return "Offline"
    return "…"
  }

  const diskLabel = () => {
    const disk = props.store.diskUsage()
    return disk
      ? `${formatBytes(disk.availableBytes)} free of ${formatBytes(disk.totalBytes)}`
      : "—"
  }

  const hasLimits = () => {
    const l = props.store.limits()
    return Boolean((l.download_bps && l.download_bps > 0) || (l.upload_bps && l.upload_bps > 0))
  }

  return (
    <aside class="shoal-sidebar" aria-label="Navigation and telemetry">
      <div class="shoal-brand">
        <div class="shoal-brand-identity">
          <div
            class="shoal-brand-mark"
            data-active={props.store.hasActiveTransfer() ? "true" : "false"}
          >
            <ShoalMark width={26} height={26} />
          </div>
          <div class="shoal-brand-text">
            <span class="shoal-brand-name">Shoal</span>
            <span class="shoal-brand-sub">rqbit companion</span>
          </div>
        </div>
        <button
          type="button"
          class="shoal-conn-pill"
          data-status={props.store.connectionStatus()}
          onClick={() => props.store.setSettingsOpen(true)}
          title="Connection & server settings"
        >
          <span class="shoal-conn-dot" />
          <span>{connLabel()}</span>
        </button>
      </div>

      <div class="shoal-sidebar-scroll">
        <nav class="shoal-nav-section" aria-label="Torrent status filters">
          <div class="shoal-nav-heading">
            <span>Transfers</span>
          </div>
          <For each={STATUS_ITEMS}>
            {(item) => {
              const active = () =>
                props.store.statusFilter() === item.id && props.store.activeTagId() === null
              const count = () => props.store.statusCounts()[item.id]
              return (
                <button
                  type="button"
                  class="shoal-nav-item"
                  data-active={active() ? "true" : "false"}
                  onClick={() => {
                    props.store.setStatusFilter(item.id)
                    props.store.setActiveTagId(null)
                  }}
                >
                  <span class="shoal-nav-icon">{item.icon()}</span>
                  <span class="shoal-nav-label">{item.label}</span>
                  <span class="shoal-nav-count">{count()}</span>
                </button>
              )
            }}
          </For>
        </nav>

        <nav class="shoal-nav-section" aria-label="Tags and auto-move folders">
          <div class="shoal-nav-heading">
            <span>Tags</span>
            <button
              type="button"
              class="shoal-nav-heading-btn"
              aria-label="New tag"
              title="New tag"
              onClick={() => {
                props.store.setEditingTagId(NEW_TAG_ID)
                props.store.setTagManagerOpen(true)
              }}
            >
              <IconPlus width={13} height={13} />
            </button>
          </div>
          <For each={props.store.tags()}>
            {(tag) => {
              const active = () => props.store.activeTagId() === tag.id
              const count = () => props.store.tagCounts()[tag.id] || 0
              return (
                <div class="shoal-tag-row-wrap">
                  <button
                    type="button"
                    class="shoal-nav-item"
                    data-active={active() ? "true" : "false"}
                    data-drop-target={dragOverTagId() === tag.id ? "true" : "false"}
                    title={
                      tag.autoMoveOnComplete
                        ? `Auto-moves finished torrents to ${tag.targetFolder}. Drop torrents or .torrent files here.`
                        : `Folder: ${tag.targetFolder}. Drop torrents or .torrent files here.`
                    }
                    onClick={() => {
                      if (active()) {
                        props.store.setActiveTagId(null)
                      } else {
                        props.store.setActiveTagId(tag.id)
                        props.store.setStatusFilter("all")
                      }
                    }}
                    onDragOver={(e) => handleTagDragOver(e, tag.id)}
                    onDragLeave={() => handleTagDragLeave(tag.id)}
                    onDrop={(e) => handleTagDrop(e, tag)}
                  >
                    <span class="shoal-tag-dot" style={{ background: tag.color }} />
                    <span class="shoal-nav-label">{tag.name}</span>
                    <span class="shoal-tag-meta">
                      <Show when={tag.autoMoveOnComplete}>
                        <span class="shoal-tag-auto-icon" title={`Auto-move → ${tag.targetFolder}`}>
                          <IconSparkleMove width={12} height={12} />
                        </span>
                      </Show>
                      <span class="shoal-nav-count">{count()}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="shoal-tag-edit-btn"
                    aria-label={`Edit tag ${tag.name}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      props.store.setEditingTagId(tag.id)
                      props.store.setTagManagerOpen(true)
                    }}
                  >
                    <IconEdit width={12} height={12} />
                  </button>
                </div>
              )
            }}
          </For>
        </nav>
      </div>

      <div class="shoal-telemetry">
        <div class="shoal-telemetry-speeds">
          <div class="shoal-speed-cell">
            <span class="shoal-speed-label">
              <IconDownload width={11} height={11} />
              <span>Down</span>
            </span>
            <span class="shoal-speed-val" data-dir="down">
              {formatSpeedMbps(props.store.sessionStats()?.download_speed.mbps)}
            </span>
          </div>
          <div class="shoal-speed-cell">
            <span class="shoal-speed-label">
              <IconUpload width={11} height={11} />
              <span>Up</span>
            </span>
            <span class="shoal-speed-val" data-dir="up">
              {formatSpeedMbps(props.store.sessionStats()?.upload_speed.mbps)}
            </span>
          </div>
        </div>

        <BandwidthSparkline samples={props.store.speedHistory()} />

        <div class="shoal-telemetry-foot">
          <span class="mono">
            {props.store.sessionStats()
              ? `${props.store.sessionStats()!.peers.live} peers · ${formatUptime(
                  props.store.sessionStats()!.uptime_seconds
                )}`
              : "Idle"}
          </span>

          <Popover open={limitsOpen()} onOpenChange={openLimitsPopover}>
            <PopoverTrigger class="shoal-limits-trigger" aria-label="Speed limits">
              <IconGauge width={12} height={12} />
              <span>{hasLimits() ? "Capped" : "Limits"}</span>
            </PopoverTrigger>
            <PopoverContent side="top" align="end">
              <PopoverTitle>Speed limits</PopoverTitle>
              <PopoverDescription>Leave empty for no limit.</PopoverDescription>
              <form class="shoal-form-stack" onSubmit={handleSaveLimits}>
                <Field>
                  <FieldLabel>Download cap (MB/s)</FieldLabel>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="Unlimited"
                    value={downLimitMb()}
                    onInput={(e) => setDownLimitMb(e.currentTarget.value)}
                  />
                  <FieldDescription>
                    Current: {formatSpeedBps(props.store.limits().download_bps)}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel>Upload cap (MB/s)</FieldLabel>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="Unlimited"
                    value={upLimitMb()}
                    onInput={(e) => setUpLimitMb(e.currentTarget.value)}
                  />
                  <FieldDescription>
                    Current: {formatSpeedBps(props.store.limits().upload_bps)}
                  </FieldDescription>
                </Field>
                <div class="shoal-dialog-footer">
                  <PopoverClose>Cancel</PopoverClose>
                  <Button type="submit" data-variant="solid">
                    Apply
                  </Button>
                </div>
              </form>
            </PopoverContent>
          </Popover>
        </div>

        {/* Always rendered, so the sidebar doesn't grow when the first poll lands. */}
        <div class="shoal-telemetry-foot" data-plain>
          <span class="mono" title="Downloaded this session">
            ↓ {formatBytes(props.store.sessionStats()?.counters.fetched_bytes ?? 0)}
          </span>
          <span class="mono" title="Uploaded this session">
            ↑ {formatBytes(props.store.sessionStats()?.counters.uploaded_bytes ?? 0)}
          </span>
        </div>

        <div
          class="shoal-disk-meter"
          data-usage={diskUsageLevel(props.store.diskUsage()?.usedPercent ?? 0)}
          title={props.store.settings().defaultDownloadFolder}
        >
          <Meter
            min={0}
            max={100}
            value={props.store.diskUsage()?.usedPercent ?? 0}
            getValueLabel={(value) => `${diskLabel()}, ${Math.round(value)}% used`}
          >
            <MeterLabel>Disk</MeterLabel>
            <MeterValue>{diskLabel()}</MeterValue>
            <MeterTrack>
              <MeterIndicator />
            </MeterTrack>
          </Meter>
        </div>
      </div>
    </aside>
  )
}
