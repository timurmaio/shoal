import { For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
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
        void navigator.clipboard.writeText(buildMagnetLink(item.info_hash, item.name))
        props.store.toaster("Magnet link copied")
        break
      case "copy-hash":
        void navigator.clipboard.writeText(item.info_hash)
        props.store.toaster("Infohash copied", { description: item.info_hash })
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
      class="shoal-torrent-card"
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
      <div class="shoal-torrent-left" onClick={(e) => e.stopPropagation()}>
        <Checkbox
          aria-label={`Select ${t().name || t().info_hash}`}
          checked={isSelected()}
          onCheckedChange={() => props.store.toggleSelection(t().id)}
        >
          <CheckboxIndicator />
        </Checkbox>

        <div class="shoal-state-badge" data-state={status()}>
          <Show when={status() === "moving" || status() === "initializing"}>
            <IconLoader class="shoal-spin" width={15} height={15} />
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

      <div class="shoal-torrent-body">
        <div class="shoal-torrent-top">
          <span class="shoal-torrent-name" dir="auto" title={t().name || t().info_hash}>
            <BreakableName name={t().name || t().info_hash} />
          </span>

          <TagPills tags={assignedTags()} max={2} />

          <Show when={willAutoMove()}>
            {(tag) => (
              <span
                class="shoal-automove-chip"
                title={`Moves to ${tag().targetFolder} when finished`}
              >
                <IconSparkleMove width={11} height={11} />
                <span class="shoal-truncate">{shortFolder(tag().targetFolder)}</span>
              </span>
            )}
          </Show>
        </div>

        <div class="shoal-progress-wrap" data-tone={progressTone(status())}>
          <Progress
            aria-label={`Download progress for ${t().name || t().info_hash}`}
            value={isMoving() ? null : pct()}
            max={100}
          >
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
          <span class="shoal-progress-pct mono">
            {isMoving() ? "Moving" : `${pct().toFixed(pct() >= 100 ? 0 : 1)}%`}
          </span>
        </div>

        <div class="shoal-torrent-meta">
          <span class="shoal-meta-item shoal-meta-size mono">
            {t().stats?.finished
              ? formatBytes(t().stats?.total_bytes || 0)
              : `${formatBytes(t().stats?.progress_bytes || 0)} / ${formatBytes(t().stats?.total_bytes || 0)}`}
          </span>

          {/* Shown for as long as the torrent is in that state, not only while the
              speed is above zero, so the row doesn't reflow on every poll. */}
          <Show when={status() === "downloading"}>
            <span
              class="shoal-meta-item shoal-meta-speed mono"
              data-emphasis={downMbps() > 0.001 ? "down" : undefined}
            >
              ↓ {formatSpeedMbps(downMbps())}
            </span>
          </Show>

          <Show when={status() === "downloading" || status() === "seeding"}>
            <span
              class="shoal-meta-item shoal-meta-speed mono"
              data-emphasis={upMbps() > 0.001 ? "up" : undefined}
            >
              ↑ {formatSpeedMbps(upMbps())}
            </span>
          </Show>

          <Show when={t().stats?.live?.snapshot.peer_stats}>
            {(peers) => (
              <span class="shoal-meta-item shoal-meta-peers mono" title="Connected / seen peers">
                <IconUsers width={12} height={12} />
                <span>
                  {peers().live}/{peers().seen}
                </span>
              </span>
            )}
          </Show>

          <span class="shoal-meta-item shoal-meta-shrink" title={t().output_folder}>
            <IconFolder width={12} height={12} />
            <span class="shoal-meta-folder">{shortFolder(t().output_folder)}</span>
          </span>

          <Show when={status() === "downloading"}>
            <span class="shoal-meta-item shoal-meta-eta mono">
              ETA {formatEta(t().stats?.live?.time_remaining?.duration?.secs)}
            </span>
          </Show>

          <Show when={t().stats?.error}>
            {(err) => (
              <span class="shoal-meta-item shoal-meta-shrink" data-emphasis="error" title={err()}>
                <span class="shoal-truncate">{err()}</span>
              </span>
            )}
          </Show>
        </div>
      </div>

      <div class="shoal-torrent-actions" onClick={(e) => e.stopPropagation()}>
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
            class="shoal-row-move"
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
                          class="shoal-tag-dot"
                          style={{ background: tag.color, "margin-inline-end": "0.35rem" }}
                        />
                        <span>{tag.name}</span>
                      </MenuCheckboxItem>
                    )
                  }}
                </For>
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
            <MenuItem value="delete" style={{ color: "var(--ui-destructive)" }}>
              Delete with Files…
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  )
}
