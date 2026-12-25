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
import {
  formatBytes,
  formatSpeedBps,
  formatSpeedMbps,
  formatUptime,
} from "../../../shared/utils/format"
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

const NAV_ITEM_CLASS =
  "group flex items-center gap-2 w-full h-8 px-2 border border-transparent rounded-ui bg-transparent text-foreground font-medium text-left cursor-pointer transition-[background-color,border-color] duration-150 ease-shoal hover:bg-hover data-[active=true]:bg-selected data-[active=true]:border-[color-mix(in_oklab,var(--ui-primary)_30%,var(--ui-border))] data-[active=true]:font-semibold data-[drop-target=true]:bg-[color-mix(in_oklab,var(--ui-primary)_16%,var(--shoal-surface))] data-[drop-target=true]:border-primary data-[drop-target=true]:shadow-[inset_0_0_0_1px_var(--ui-primary)]"

const NAV_COUNT_CLASS =
  "font-mono text-[0.6875rem] tabular-nums text-muted-foreground px-1.5 py-[0.0625rem] rounded-full bg-[color-mix(in_oklab,var(--ui-muted)_80%,transparent)] group-data-[active=true]:bg-[color-mix(in_oklab,var(--ui-primary)_18%,var(--shoal-surface))] group-data-[active=true]:text-foreground"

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
    <aside
      class="flex flex-col h-full min-h-0 bg-sidebar border-e border-border select-none max-[860px]:hidden"
      aria-label="Navigation and telemetry"
    >
      <div class="flex items-center justify-between gap-2.5 shrink-0 h-[var(--shoal-header-height)] px-4 border-b border-border">
        <div class="flex items-center gap-2.5 min-w-0">
          <div
            class="shoal-brand-mark inline-flex items-center justify-center size-[2.125rem] rounded-[calc(var(--ui-radius)*1.25)] bg-surface border border-border shadow-[0_1px_2px_light-dark(oklch(0.15_0.02_235/0.05),oklch(0_0_0/0.25))] shrink-0"
            data-active={props.store.hasActiveTransfer() ? "true" : "false"}
          >
            <ShoalMark width={26} height={26} />
          </div>
          <div class="flex flex-col min-w-0">
            <span class="text-[0.9375rem] font-bold tracking-[-0.02em] leading-[1.15]">Shoal</span>
            <span class="text-[0.6875rem] text-muted-foreground leading-[1.25] truncate">
              rqbit companion
            </span>
          </div>
        </div>
        <button
          type="button"
          class="group inline-flex items-center gap-1.5 min-w-0 max-w-28 px-2 py-[0.1875rem] rounded-full border border-border bg-surface text-[0.6875rem] font-medium tabular-nums text-muted-foreground cursor-pointer whitespace-nowrap hover:border-input hover:text-foreground"
          data-status={props.store.connectionStatus()}
          onClick={() => props.store.setSettingsOpen(true)}
          title="Connection & server settings"
        >
          <span class="size-[0.4375rem] rounded-full bg-muted-foreground shrink-0 group-data-[status=connected]:bg-up group-data-[status=error]:bg-destructive" />
          <span class="truncate">{connLabel()}</span>
        </button>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 flex flex-col gap-[1.125rem]">
        <nav class="flex flex-col gap-0.5" aria-label="Torrent status filters">
          <div class="flex items-center justify-between px-2 pb-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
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
                  class={NAV_ITEM_CLASS}
                  data-active={active() ? "true" : "false"}
                  aria-current={active() ? "page" : undefined}
                  onClick={() => {
                    props.store.setStatusFilter(item.id)
                    props.store.setActiveTagId(null)
                  }}
                >
                  <span class="inline-flex items-center justify-center size-4 text-muted-foreground shrink-0 group-data-[active=true]:text-primary">
                    {item.icon()}
                  </span>
                  <span class="flex-1 min-w-0 truncate">{item.label}</span>
                  <span class={NAV_COUNT_CLASS}>{count()}</span>
                </button>
              )
            }}
          </For>
        </nav>

        <nav class="flex flex-col gap-0.5" aria-label="Tags and auto-move folders">
          <div class="flex items-center justify-between px-2 pb-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            <span>Tags</span>
            <button
              type="button"
              class="inline-flex items-center justify-center size-[1.375rem] border border-transparent rounded-ui bg-transparent text-muted-foreground cursor-pointer p-0 hover:bg-hover hover:border-border hover:text-foreground"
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
                <div class="group/tag relative flex items-center">
                  <button
                    type="button"
                    class={`${NAV_ITEM_CLASS} [@media(hover:none)]:pe-9`}
                    data-active={active() ? "true" : "false"}
                    aria-current={active() ? "page" : undefined}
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
                    <span
                      class="size-[0.5625rem] rounded-full shrink-0"
                      style={{ background: tag.color }}
                    />
                    <span class="flex-1 min-w-0 truncate">{tag.name}</span>
                    <span class="inline-flex items-center gap-1 text-muted-foreground shrink-0">
                      <Show when={tag.autoMoveOnComplete}>
                        <span
                          class="text-move inline-flex items-center"
                          title={`Auto-move → ${tag.targetFolder}`}
                        >
                          <IconSparkleMove width={12} height={12} />
                        </span>
                      </Show>
                      <span class={NAV_COUNT_CLASS}>{count()}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="absolute end-1 opacity-0 group-focus-within/tag:opacity-100 group-hover/tag:opacity-100 [@media(hover:none)]:opacity-100 size-6 rounded-ui border border-border bg-surface text-muted-foreground inline-flex items-center justify-center cursor-pointer p-0 hover:text-foreground hover:border-input"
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

      <div class="shrink-0 m-2.5 p-3 rounded-ui border border-border bg-surface flex flex-col gap-2.5">
        <div class="grid grid-cols-2 gap-2">
          <div class="flex flex-col gap-0.5">
            <span class="inline-flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
              <IconDownload width={11} height={11} />
              <span>Down</span>
            </span>
            <span class="font-mono text-sm font-semibold tabular-nums text-down">
              {formatSpeedMbps(props.store.sessionStats()?.download_speed.mbps)}
            </span>
          </div>
          <div class="flex flex-col gap-0.5">
            <span class="inline-flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
              <IconUpload width={11} height={11} />
              <span>Up</span>
            </span>
            <span class="font-mono text-sm font-semibold tabular-nums text-up">
              {formatSpeedMbps(props.store.sessionStats()?.upload_speed.mbps)}
            </span>
          </div>
        </div>

        <BandwidthSparkline samples={props.store.speedHistory()} />

        <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-border text-[0.6875rem] tabular-nums text-muted-foreground">
          <span class="font-mono tabular-nums">
            {props.store.sessionStats()
              ? `${props.store.sessionStats()!.peers.live} peers · ${formatUptime(
                  props.store.sessionStats()!.uptime_seconds
                )}`
              : "Idle"}
          </span>

          <Popover open={limitsOpen()} onOpenChange={openLimitsPopover}>
            <PopoverTrigger
              class="h-6 px-[0.4rem] text-[0.6875rem]"
              aria-label="Speed limits"
            >
              <IconGauge width={12} height={12} />
              <span>{hasLimits() ? "Capped" : "Limits"}</span>
            </PopoverTrigger>
            <PopoverContent side="top" align="end">
              <PopoverTitle>Speed limits</PopoverTitle>
              <PopoverDescription>Leave empty for no limit.</PopoverDescription>
              <form class="flex flex-col gap-3.5" onSubmit={handleSaveLimits}>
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
                <div class="flex items-center justify-end gap-2 pt-1">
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
        <div class="flex items-center justify-between gap-2 text-[0.6875rem] tabular-nums text-muted-foreground">
          <span class="font-mono tabular-nums" title="Downloaded this session">
            ↓ {formatBytes(props.store.sessionStats()?.counters.fetched_bytes ?? 0)}
          </span>
          <span class="font-mono tabular-nums" title="Uploaded this session">
            ↑ {formatBytes(props.store.sessionStats()?.counters.uploaded_bytes ?? 0)}
          </span>
        </div>

        <div
          class="flex flex-col gap-1 pt-1.5 border-t border-border [&_[data-slot=meter]]:flex [&_[data-slot=meter]]:flex-wrap [&_[data-slot=meter]]:items-baseline [&_[data-slot=meter]]:justify-between [&_[data-slot=meter]]:gap-x-2 [&_[data-slot=meter]]:gap-y-1 [&_[data-slot=meter]]:min-w-0 [&_[data-slot=meter-label]]:text-[0.6875rem] [&_[data-slot=meter-label]]:text-muted-foreground [&_[data-slot=meter-value]]:text-[0.6875rem] [&_[data-slot=meter-value]]:text-muted-foreground [&_[data-slot=meter-value]]:font-mono [&_[data-slot=meter-value]]:tabular-nums [&_[data-slot=meter-track]]:basis-full [&_[data-slot=meter-track]]:w-full [&_[data-slot=meter-track]]:h-1.5"
          data-usage={diskUsageLevel(props.store.diskUsage()?.usedPercent ?? 0)}
          title={
            props.store.diskUsage()?.mounted === false
              ? undefined
              : props.store.settings().defaultDownloadFolder
          }
        >
          <Show
            when={props.store.diskUsage()?.mounted === false ? props.store.diskUsage() : null}
            fallback={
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
            }
          >
            {(info) => (
              <button
                type="button"
                class="flex items-center justify-between gap-2 w-full -mx-1 px-1 py-0.5 border-0 rounded-ui bg-transparent text-left cursor-pointer hover:bg-hover transition-colors duration-150 ease-shoal"
                title={`Disconnected: ${info().mountRoot || info().path || props.store.settings().defaultDownloadFolder}`}
                onClick={() => props.store.openSettings("downloads")}
              >
                <span class="text-[0.6875rem] text-muted-foreground shrink-0">Disk</span>
                <span class="inline-flex items-center gap-1 min-w-0 text-[0.6875rem] font-medium text-paused">
                  <IconAlert width={11} height={11} class="shrink-0" />
                  <span class="truncate">{info().driveName ?? "Drive"} · Disconnected</span>
                </span>
              </button>
            )}
          </Show>
        </div>
      </div>
    </aside>
  )
}
