import { For, Show } from "solid-js"
import { Checkbox, CheckboxIndicator } from "@ui-sdk/solid/checkbox"
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIndicator,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@ui-sdk/solid/menu"
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/solid/progress"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/solid/tooltip"
import { BreakableName } from "../../../shared/components/BreakableName"
import {
  IconAlert,
  IconCheck,
  IconDownload,
  IconFolder,
  IconFolderMove,
  IconLoader,
  IconMore,
  IconPause,
  IconPlay,
  IconSparkleMove,
  IconUpload,
  IconUsers,
} from "../../../shared/components/Icons"
import type { TorrentListItem } from "../../../shared/types/rqbit"
import {
  buildMagnetLink,
  formatBytes,
  formatEta,
  formatSpeedMbps,
  getDerivedStatus,
  getProgressPercent,
  normalizeFolderPath,
  progressTone,
  shortFolder,
} from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { TagPills } from "../../tags/components/TagPills"

interface TorrentRowProps {
  torrent: TorrentListItem
  store: ShoalStore
}

export function TorrentRow(props: TorrentRowProps) {
  const t = () => props.torrent
  const isMoving = () => props.store.movingIds().includes(t().id)
  const isSelected = () => props.store.selectedIds().includes(t().id)
  const isInspected = () => props.store.inspectedId() === t().id
  const status = () => (isMoving() ? "moving" : getDerivedStatus(t()))
  const pct = () => getProgressPercent(t())
  const assignedTags = () => props.store.getTagsForTorrent(t().info_hash)
  const autoMoveTag = () => props.store.getAutoMoveTag(t())

  const willAutoMove = () => {
    const tag = autoMoveTag()
    if (!tag || t().stats?.finished) return null
    if (normalizeFolderPath(tag.targetFolder) === normalizeFolderPath(t().output_folder)) {
      return null
    }
    return tag
  }

  const downMbps = () => t().stats?.live?.download_speed.mbps || 0
  const upMbps = () => t().stats?.live?.upload_speed.mbps || 0

  const isRunning = () => {
    const st = t().stats?.state
    return st === "live" || st === "initializing"
  }

  function handleMenuAction(action: string) {
    const item = t()
    switch (action) {
      case "inspect":
        props.store.setInspectedId(item.id)
        break
      case "toggle-run":
        if (isRunning()) void props.store.pauseTorrent(item.id)
        else void props.store.startTorrent(item.id)
        break
      case "move":
        props.store.setMoveTargetIds([item.id])
        break
      case "copy-magnet":
        void props.store.copyText(
          buildMagnetLink(item.info_hash, item.name),
          "Magnet link copied"
        )
        break
      case "copy-hash":
        void props.store.copyText(item.info_hash, "Infohash copied", item.info_hash)
        break
      case "playlist":
        void props.store.copyPlaylistUrl(item.id)
        break
      case "download-torrent":
        void props.store.downloadTorrentMetadata(item.id)
        break
      case "forget":
        void props.store.removeTorrents([item.id], false)
        break
      case "delete":
        props.store.setDeleteTargetIds([item.id])
        break
    }
  }

  return (
    <div
      class="shrink-0 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3.5 px-3.5 py-3 rounded-ui border border-border bg-surface transition-[border-color,background-color] duration-150 ease-shoal cursor-pointer hover:border-input hover:bg-hover data-[selected=true]:bg-selected data-[selected=true]:border-[color-mix(in_oklab,var(--ui-primary)_45%,var(--ui-border))] data-[inspected=true]:shadow-[inset_0_0_0_1px_var(--ui-primary)] data-[inspected=true]:border-primary data-[moving=true]:border-move data-[moving=true]:bg-[color-mix(in_oklab,var(--shoal-move)_7%,var(--shoal-surface))] max-[640px]:items-start max-[640px]:gap-3 max-[640px]:p-3"
      data-selected={isSelected() ? "true" : "false"}
      data-inspected={isInspected() ? "true" : "false"}
      data-moving={isMoving() ? "true" : "false"}
      draggable="true"
      onDragStart={(e) => {
        e.dataTransfer?.setData("application/x-shoal-torrent-hash", t().info_hash)
        e.dataTransfer?.setData("text/plain", buildMagnetLink(t().info_hash, t().name))
      }}
      onClick={() => props.store.setInspectedId(t().id)}
    >
      <div
        class="flex items-center gap-2.5 max-[640px]:flex-col max-[640px]:gap-3 max-[640px]:pt-0.5"
        onClick={(e) => e.stopPropagation()}
      >
        <Checkbox
          aria-label={`Select ${t().name || t().info_hash}`}
          checked={isSelected()}
          onCheckedChange={() => props.store.toggleSelection(t().id)}
        >
          <CheckboxIndicator />
        </Checkbox>

        <div
          class="inline-flex items-center justify-center size-[1.875rem] rounded-ui border border-border bg-background text-muted-foreground shrink-0 data-[state=downloading]:text-down data-[state=downloading]:border-[color-mix(in_oklab,var(--shoal-down)_35%,var(--ui-border))] data-[state=downloading]:bg-[color-mix(in_oklab,var(--shoal-down)_10%,var(--ui-background))] data-[state=seeding]:text-up data-[state=seeding]:border-[color-mix(in_oklab,var(--shoal-up)_35%,var(--ui-border))] data-[state=seeding]:bg-[color-mix(in_oklab,var(--shoal-up)_10%,var(--ui-background))] data-[state=paused]:text-paused data-[state=paused]:border-[color-mix(in_oklab,var(--shoal-paused)_35%,var(--ui-border))] data-[state=paused]:bg-[color-mix(in_oklab,var(--shoal-paused)_10%,var(--ui-background))] data-[state=moving]:text-move data-[state=moving]:border-[color-mix(in_oklab,var(--shoal-move)_40%,var(--ui-border))] data-[state=moving]:bg-[color-mix(in_oklab,var(--shoal-move)_12%,var(--ui-background))] data-[state=error]:text-destructive data-[state=error]:border-[color-mix(in_oklab,var(--ui-destructive)_40%,var(--ui-border))] data-[state=error]:bg-[color-mix(in_oklab,var(--ui-destructive)_10%,var(--ui-background))]"
          data-state={status()}
        >
          <Show when={status() === "moving" || status() === "initializing"}>
            <IconLoader class="animate-spin" width={15} height={15} />
          </Show>
          <Show when={status() === "downloading"}>
            <IconDownload width={15} height={15} />
          </Show>
          <Show when={status() === "seeding"}>
            <IconUpload width={15} height={15} />
          </Show>
          <Show when={status() === "completed"}>
            <IconCheck width={15} height={15} />
          </Show>
          <Show when={status() === "paused"}>
            <IconPause width={15} height={15} />
          </Show>
          <Show when={status() === "error"}>
            <IconAlert width={15} height={15} />
          </Show>
        </div>
      </div>

      <div class="flex flex-col gap-1.5 min-w-0">
        <div class="flex items-center gap-2 min-w-0 min-h-5 max-[640px]:flex-wrap max-[640px]:gap-y-1.5">
          {/* <wbr> breaks lines even under nowrap, so it only applies when mobile wraps to 2 lines. */}
          <button
            type="button"
            class="border-0 p-0 bg-transparent text-foreground text-sm font-semibold tracking-[-0.01em] truncate min-w-0 text-left cursor-pointer rounded-[calc(var(--ui-radius)*0.5)] [&_wbr]:hidden max-[640px]:line-clamp-2 max-[640px]:basis-full max-[640px]:whitespace-normal max-[640px]:[overflow-wrap:anywhere] max-[640px]:[&_wbr]:inline"
            dir="auto"
            title={t().name || t().info_hash}
            onClick={(e) => {
              e.stopPropagation()
              props.store.setInspectedId(t().id)
            }}
          >
            <BreakableName name={t().name || t().info_hash} />
          </button>

          <TagPills tags={assignedTags()} max={2} />

          <Show when={willAutoMove()}>
            {(tag) => (
              <span
                class="shrink-0 max-w-56 inline-flex items-center gap-1 px-[0.4rem] py-[0.0625rem] rounded-ui font-mono text-[0.6875rem] text-move bg-[color-mix(in_oklab,var(--shoal-move)_10%,var(--ui-background))] border border-[color-mix(in_oklab,var(--shoal-move)_28%,var(--ui-border))] whitespace-nowrap max-[640px]:hidden"
                title={`Moves to ${tag().targetFolder} when finished`}
              >
                <IconSparkleMove width={11} height={11} />
                <span class="min-w-0 truncate">{shortFolder(tag().targetFolder)}</span>
              </span>
            )}
          </Show>
        </div>

        <div
          class="flex items-center gap-2.5 max-[640px]:gap-2 [&_[data-slot=progress]]:min-w-0 [&_[data-slot=progress]]:gap-0 [&_[data-slot=progress-track]]:h-1.5 [&_[data-slot=progress-track]]:rounded-full"
          data-tone={progressTone(status())}
        >
          <Progress
            aria-label={`Download progress for ${t().name || t().info_hash}`}
            value={isMoving() ? null : pct()}
            max={100}
          >
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
          <span class="shrink-0 w-[6ch] text-xs text-end whitespace-nowrap font-mono tabular-nums">
            {isMoving() ? "Moving" : `${pct().toFixed(pct() >= 100 ? 0 : 1)}%`}
          </span>
        </div>

        <div class="flex items-center flex-wrap gap-x-3.5 gap-y-1.5 max-[640px]:gap-x-2 max-[640px]:gap-y-1 text-xs text-muted-foreground">
          <span class="inline-flex items-center gap-1 whitespace-nowrap font-mono tabular-nums max-[640px]:flex-[1_1_55%]">
            {t().stats?.finished
              ? formatBytes(t().stats?.total_bytes || 0)
              : `${formatBytes(t().stats?.progress_bytes || 0)} / ${formatBytes(t().stats?.total_bytes || 0)}`}
          </span>

          {/* Shown for as long as the torrent is in that state, not only while the
              speed is above zero, so the row doesn't reflow on every poll. */}
          <Show when={status() === "downloading"}>
            <span
              class="inline-flex items-center gap-1 whitespace-nowrap min-w-[11ch] font-mono tabular-nums data-[emphasis=down]:text-down data-[emphasis=down]:font-medium max-[640px]:order-2 max-[640px]:flex-[0_0_calc(50%-0.25rem)]"
              data-emphasis={downMbps() > 0.001 ? "down" : undefined}
            >
              ↓ {formatSpeedMbps(downMbps())}
            </span>
          </Show>

          <Show when={status() === "downloading" || status() === "seeding"}>
            <span
              class="inline-flex items-center gap-1 whitespace-nowrap min-w-[11ch] font-mono tabular-nums data-[emphasis=up]:text-up data-[emphasis=up]:font-medium max-[640px]:order-2 max-[640px]:flex-[0_0_calc(50%-0.25rem)]"
              data-emphasis={upMbps() > 0.001 ? "up" : undefined}
            >
              ↑ {formatSpeedMbps(upMbps())}
            </span>
          </Show>

          <Show when={t().stats?.live?.snapshot.peer_stats}>
            {(peers) => (
              <span
                class="inline-flex items-center gap-1 whitespace-nowrap min-w-[8ch] font-mono tabular-nums max-[640px]:order-3 max-[640px]:flex-[0_0_calc(50%-0.25rem)]"
                title="Connected / seen peers"
              >
                <IconUsers width={12} height={12} />
                <span>
                  {peers().live}/{peers().seen}
                </span>
              </span>
            )}
          </Show>

          <span
            class="inline-flex items-center gap-1 whitespace-nowrap flex-[0_1_auto] min-w-0 max-w-full [&_svg]:shrink-0 max-[640px]:order-4 max-[640px]:flex-[1_1_30%]"
            title={t().output_folder}
          >
            <IconFolder width={12} height={12} />
            <span class="max-w-72 max-[640px]:max-w-full truncate font-mono text-[0.6875rem]">
              {shortFolder(t().output_folder)}
            </span>
          </span>

          <Show when={status() === "downloading"}>
            <span class="inline-flex items-center gap-1 whitespace-nowrap ms-auto font-mono tabular-nums max-[640px]:order-1">
              ETA {formatEta(t().stats?.live?.time_remaining?.duration?.secs)}
            </span>
          </Show>

          <Show when={t().stats?.error}>
            {(err) => (
              <span
                class="inline-flex items-center gap-1 whitespace-nowrap flex-[0_1_auto] min-w-0 max-w-full [&_svg]:shrink-0 text-destructive font-medium max-[640px]:order-5 max-[640px]:basis-full"
                title={err()}
              >
                <span class="min-w-0 truncate">{err()}</span>
              </span>
            )}
          </Show>
        </div>
      </div>

      <div
        class="flex items-center gap-1 shrink-0 max-[860px]:[&_[data-slot=tooltip-trigger]]:size-11 max-[860px]:[&_[data-slot=tooltip-trigger]]:p-0 max-[860px]:[&_[data-slot=menu-trigger]]:size-11 max-[860px]:[&_[data-slot=menu-trigger]]:p-0 max-[640px]:flex-col max-[640px]:-mt-1 max-[640px]:-me-1"
        onClick={(e) => e.stopPropagation()}
      >
        <Tooltip>
          <TooltipTrigger
            aria-label={isRunning() ? "Pause torrent" : "Start torrent"}
            disabled={isMoving()}
            onClick={() => {
              if (isRunning()) void props.store.pauseTorrent(t().id)
              else void props.store.startTorrent(t().id)
            }}
          >
            {isRunning() ? (
              <IconPause width={14} height={14} />
            ) : (
              <IconPlay width={14} height={14} />
            )}
          </TooltipTrigger>
          <TooltipContent>{isRunning() ? "Pause" : "Start"}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            class="max-[640px]:hidden"
            aria-label="Move torrent folder"
            disabled={isMoving()}
            onClick={() => props.store.setMoveTargetIds([t().id])}
          >
            <IconFolderMove width={14} height={14} />
          </TooltipTrigger>
          <TooltipContent>Move to folder</TooltipContent>
        </Tooltip>

        <Menu onAction={handleMenuAction}>
          <MenuTrigger aria-label={`More actions for ${t().name || t().info_hash}`}>
            <IconMore width={14} height={14} />
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem value="inspect">Inspect Details</MenuItem>
            <MenuItem value="toggle-run">
              {isRunning() ? "Pause Transfer" : "Resume Transfer"}
            </MenuItem>
            <MenuItem value="move">Move to Folder…</MenuItem>

            <MenuSub>
              <MenuSubTrigger>Tags</MenuSubTrigger>
              <MenuSubContent>
                <Show
                  when={props.store.tags().length > 0}
                  fallback={
                    <MenuItem value="__no-tags__" disabled>
                      No tags yet
                    </MenuItem>
                  }
                >
                  <For each={props.store.tags()}>
                    {(tag) => {
                      const checked = () =>
                        (props.store.torrentTags()[t().info_hash] || []).includes(tag.id)
                      return (
                        <MenuCheckboxItem
                          value={tag.id}
                          checked={checked()}
                          onCheckedChange={() =>
                            props.store.toggleTagForTorrent(t().info_hash, tag.id)
                          }
                        >
                          <MenuItemIndicator />
                          <span
                            class="size-[0.5625rem] rounded-full shrink-0 me-[0.35rem]"
                            style={{ background: tag.color }}
                          />
                          <span>{tag.name}</span>
                        </MenuCheckboxItem>
                      )
                    }}
                  </For>
                </Show>
              </MenuSubContent>
            </MenuSub>

            <MenuSeparator />

            <MenuGroup>
              <MenuGroupLabel>Share & Stream</MenuGroupLabel>
              <MenuItem value="copy-magnet">Copy Magnet Link</MenuItem>
              <MenuItem value="copy-hash">Copy Infohash</MenuItem>
              <MenuItem value="playlist">Copy VLC Playlist URL</MenuItem>
              <MenuItem value="download-torrent">Download .torrent</MenuItem>
            </MenuGroup>

            <MenuSeparator />

            <MenuItem value="forget">Remove (Keep Files)</MenuItem>
            <MenuItem value="delete" class="text-destructive">
              Delete with Files…
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  )
}
