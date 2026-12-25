import { For, Show } from "solid-js"
import { Checkbox, CheckboxIndicator } from "@ui-sdk/solid/checkbox"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/solid/tooltip"
import {
  IconAlert,
  IconCheck,
  IconDownload,
  IconFolderMove,
  IconLoader,
  IconPause,
  IconPlay,
  IconUpload,
} from "../../../shared/components/Icons"
import { SortableTh } from "../../../shared/components/SortableTh"
import type { SortKey } from "../../../shared/types/shoal"
import {
  buildMagnetLink,
  formatBytes,
  formatEta,
  formatSpeedMbps,
  getDerivedStatus,
  getProgressPercent,
  shortFolder,
} from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { TagPills } from "../../tags/components/TagPills"

interface TorrentTableProps {
  store: ShoalStore
}

export function TorrentTable(props: TorrentTableProps) {
  function toggleSort(key: SortKey) {
    if (props.store.sortKey() === key) {
      props.store.setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      props.store.setSortKey(key)
      props.store.setSortDir("desc")
    }
  }

  const sortProps = (key: SortKey) => ({
    active: props.store.sortKey() === key,
    dir: props.store.sortDir(),
    onSort: () => toggleSort(key),
  })

  return (
    <div class="shoal-table-wrap">
      <table class="shoal-compact-table">
        <thead>
          <tr>
            <th class="shoal-col-check" />
            <SortableTh label="Name" {...sortProps("name")} />
            <SortableTh class="shoal-col-progress" label="Progress" {...sortProps("progress")} />
            <SortableTh class="shoal-col-size" label="Size" {...sortProps("size")} />
            <SortableTh class="shoal-col-down" label="Down" {...sortProps("downloadSpeed")} />
            <SortableTh class="shoal-col-up" label="Up" {...sortProps("uploadSpeed")} />
            <th class="shoal-col-eta">ETA</th>
            <th class="shoal-col-folder">Folder</th>
            <th class="shoal-col-actions">Actions</th>
          </tr>
        </thead>
        <tbody>
          <For each={props.store.filteredTorrents()} keyed={(item) => item.id}>
            {(t) => {
              const isMoving = () => props.store.movingIds().includes(t().id)
              const isSelected = () => props.store.selectedIds().includes(t().id)
              const isInspected = () => props.store.inspectedId() === t().id
              const status = () => (isMoving() ? "moving" : getDerivedStatus(t()))
              const pct = () => getProgressPercent(t())
              const isRunning = () =>
                t().stats?.state === "live" || t().stats?.state === "initializing"
              const tags = () => props.store.getTagsForTorrent(t().info_hash)

              return (
                <tr
                  class="shoal-compact-row"
                  data-selected={isSelected() ? "true" : "false"}
                  data-inspected={isInspected() ? "true" : "false"}
                  draggable="true"
                  onDragStart={(e) => {
                    e.dataTransfer?.setData("application/x-shoal-torrent-hash", t().info_hash)
                    e.dataTransfer?.setData("text/plain", buildMagnetLink(t().info_hash, t().name))
                  }}
                  onClick={() => props.store.setInspectedId(t().id)}
                >
                  <td onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${t().name || t().info_hash}`}
                      checked={isSelected()}
                      onCheckedChange={() => props.store.toggleSelection(t().id)}
                    >
                      <CheckboxIndicator />
                    </Checkbox>
                  </td>
                  <td>
                    <div class="shoal-compact-name-cell">
                      <span class="shoal-compact-status" data-state={status()}>
                        <Show when={status() === "moving" || status() === "initializing"}>
                          <IconLoader class="shoal-spin" width={13} height={13} />
                        </Show>
                        <Show when={status() === "downloading"}>
                          <IconDownload width={13} height={13} />
                        </Show>
                        <Show when={status() === "seeding"}>
                          <IconUpload width={13} height={13} />
                        </Show>
                        <Show when={status() === "completed"}>
                          <IconCheck width={13} height={13} />
                        </Show>
                        <Show when={status() === "paused"}>
                          <IconPause width={13} height={13} />
                        </Show>
                        <Show when={status() === "error"}>
                          <IconAlert width={13} height={13} />
                        </Show>
                      </span>
                      <span class="shoal-compact-name" dir="auto" title={t().name || t().info_hash}>
                        {t().name || t().info_hash}
                      </span>
                      <TagPills tags={tags()} max={1} />
                    </div>
                  </td>
                  <td>
                    <div class="shoal-compact-progress">
                      <div class="shoal-compact-bar">
                        <div
                          class="shoal-compact-bar-fill"
                          data-state={status()}
                          style={{ width: `${pct()}%` }}
                        />
                      </div>
                      <span class="shoal-progress-pct mono">
                        {isMoving() ? "…" : `${pct().toFixed(pct() >= 100 ? 0 : 1)}%`}
                      </span>
                    </div>
                  </td>
                  <td class="mono shoal-col-size">{formatBytes(t().stats?.total_bytes || 0)}</td>
                  <td
                    class="mono shoal-col-down"
                    data-live={
                      (t().stats?.live?.download_speed.mbps || 0) > 0.001 ? "true" : "false"
                    }
                  >
                    {(t().stats?.live?.download_speed.mbps || 0) > 0.001
                      ? formatSpeedMbps(t().stats?.live?.download_speed.mbps)
                      : "—"}
                  </td>
                  <td
                    class="mono shoal-col-up"
                    data-live={(t().stats?.live?.upload_speed.mbps || 0) > 0.001 ? "true" : "false"}
                  >
                    {(t().stats?.live?.upload_speed.mbps || 0) > 0.001
                      ? formatSpeedMbps(t().stats?.live?.upload_speed.mbps)
                      : "—"}
                  </td>
                  <td class="mono shoal-col-eta">
                    {t().stats?.finished
                      ? "Done"
                      : formatEta(t().stats?.live?.time_remaining?.duration?.secs)}
                  </td>
                  <td class="shoal-col-folder" title={t().output_folder}>
                    <span class="shoal-path">
                      <span>{shortFolder(t().output_folder)}</span>
                    </span>
                  </td>
                  <td class="shoal-col-actions" onClick={(e) => e.stopPropagation()}>
                    <div class="shoal-row-actions">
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
                            <IconPause width={12} height={12} />
                          ) : (
                            <IconPlay width={12} height={12} />
                          )}
                        </TooltipTrigger>
                        <TooltipContent>{isRunning() ? "Pause" : "Start"}</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger
                          aria-label="Move folder"
                          disabled={isMoving()}
                          onClick={() => props.store.setMoveTargetIds([t().id])}
                        >
                          <IconFolderMove width={12} height={12} />
                        </TooltipTrigger>
                        <TooltipContent>Move folder</TooltipContent>
                      </Tooltip>
                    </div>
                  </td>
                </tr>
              )
            }}
          </For>
        </tbody>
      </table>
    </div>
  )
}
