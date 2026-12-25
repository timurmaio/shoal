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
    <div class="@container border border-border rounded-ui bg-surface overflow-x-auto shrink-0">
      <table class="w-full border-collapse text-xs table-fixed [&_th]:h-[2.375rem] [&_th]:px-2.5 [&_th]:py-1 [&_th]:overflow-hidden [&_th]:text-left [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-border [&_th]:align-middle [&_th]:bg-sidebar [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:text-muted-foreground [&_td]:h-[2.375rem] [&_td]:px-2.5 [&_td]:py-1 [&_td]:overflow-hidden [&_td]:text-left [&_td]:whitespace-nowrap [&_td]:border-b [&_td]:border-border [&_td]:align-middle">
        <thead>
          <tr>
            <th class="w-9" />
            <SortableTh label="Name" {...sortProps("name")} />
            <SortableTh class="w-36 @max-[34rem]:w-20" label="Progress" {...sortProps("progress")} />
            <SortableTh
              class="w-[5.75rem] @max-[46rem]:hidden"
              label="Size"
              {...sortProps("size")}
            />
            <SortableTh
              class="w-[6.5rem] @max-[34rem]:w-[5.75rem] @max-[22rem]:hidden"
              label="Down"
              {...sortProps("downloadSpeed")}
            />
            <SortableTh
              class="w-[6.5rem] @max-[46rem]:hidden"
              label="Up"
              {...sortProps("uploadSpeed")}
            />
            <th class="w-[5.5rem] @max-[34rem]:hidden">ETA</th>
            <th class="w-44 @max-[60rem]:hidden">Folder</th>
            <th class="w-[5.25rem] text-end! @max-[34rem]:hidden">Actions</th>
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
                  class="cursor-pointer transition-colors duration-150 ease-shoal last:[&_td]:border-b-0 hover:bg-hover data-[selected=true]:bg-selected data-[inspected=true]:shadow-[inset_2px_0_0_var(--ui-primary)]"
                  data-selected={isSelected() ? "true" : "false"}
                  data-inspected={isInspected() ? "true" : "false"}
                  draggable="true"
                  onDragStart={(e) => {
                    e.dataTransfer?.setData("application/x-shoal-torrent-hash", t().info_hash)
                    e.dataTransfer?.setData("text/plain", buildMagnetLink(t().info_hash, t().name))
                  }}
                  onClick={() => props.store.setInspectedId(t().id)}
                >
                  <td class="leading-none" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${t().name || t().info_hash}`}
                      checked={isSelected()}
                      onCheckedChange={() => props.store.toggleSelection(t().id)}
                    >
                      <CheckboxIndicator />
                    </Checkbox>
                  </td>
                  <td>
                    <div class="flex items-center gap-[0.45rem] min-w-0">
                      <span
                        class="inline-flex items-center shrink-0 text-muted-foreground data-[state=downloading]:text-down data-[state=seeding]:text-up data-[state=paused]:text-paused data-[state=moving]:text-move data-[state=error]:text-destructive"
                        data-state={status()}
                      >
                        <Show when={status() === "moving" || status() === "initializing"}>
                          <IconLoader class="animate-spin" width={13} height={13} />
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
                      <button
                        type="button"
                        class="border-0 p-0 bg-transparent text-foreground font-semibold truncate min-w-0 text-left cursor-pointer rounded-[calc(var(--ui-radius)*0.5)]"
                        dir="auto"
                        title={t().name || t().info_hash}
                        onClick={(e) => {
                          e.stopPropagation()
                          props.store.setInspectedId(t().id)
                        }}
                      >
                        {t().name || t().info_hash}
                      </button>
                      <TagPills tags={tags()} max={1} compact class="@max-[34rem]:hidden" />
                    </div>
                  </td>
                  <td>
                    <div class="flex items-center gap-[0.45rem]">
                      <div class="flex-1 h-[0.3125rem] rounded-full bg-muted overflow-hidden @max-[34rem]:hidden">
                        <div
                          class="h-full bg-down data-[state=seeding]:bg-[color-mix(in_oklab,var(--shoal-up)_55%,var(--ui-muted))] data-[state=completed]:bg-[color-mix(in_oklab,var(--shoal-up)_55%,var(--ui-muted))] data-[state=paused]:bg-paused data-[state=moving]:bg-move data-[state=error]:bg-destructive"
                          data-state={status()}
                          style={{ width: `${pct()}%` }}
                        />
                      </div>
                      <span class="shrink-0 w-[6ch] text-xs text-end whitespace-nowrap font-mono tabular-nums">
                        {isMoving() ? "…" : `${pct().toFixed(pct() >= 100 ? 0 : 1)}%`}
                      </span>
                    </div>
                  </td>
                  <td class="font-mono tabular-nums @max-[46rem]:hidden">
                    {formatBytes(t().stats?.total_bytes || 0)}
                  </td>
                  <td
                    class="font-mono tabular-nums text-muted-foreground data-[live=true]:text-down @max-[22rem]:hidden"
                    data-live={
                      (t().stats?.live?.download_speed.mbps || 0) > 0.001 ? "true" : "false"
                    }
                  >
                    {(t().stats?.live?.download_speed.mbps || 0) > 0.001
                      ? formatSpeedMbps(t().stats?.live?.download_speed.mbps)
                      : "—"}
                  </td>
                  <td
                    class="font-mono tabular-nums text-muted-foreground data-[live=true]:text-up @max-[46rem]:hidden"
                    data-live={(t().stats?.live?.upload_speed.mbps || 0) > 0.001 ? "true" : "false"}
                  >
                    {(t().stats?.live?.upload_speed.mbps || 0) > 0.001
                      ? formatSpeedMbps(t().stats?.live?.upload_speed.mbps)
                      : "—"}
                  </td>
                  <td class="font-mono tabular-nums text-muted-foreground @max-[34rem]:hidden">
                    {t().stats?.finished
                      ? "Done"
                      : formatEta(t().stats?.live?.time_remaining?.duration?.secs)}
                  </td>
                  <td class="@max-[60rem]:hidden" title={t().output_folder}>
                    <span class="inline-flex items-center gap-[0.3rem] min-w-0 max-w-full font-mono text-[0.6875rem] text-muted-foreground">
                      <span class="min-w-0 truncate">{shortFolder(t().output_folder)}</span>
                    </span>
                  </td>
                  <td
                    class="text-end! @max-[34rem]:hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div class="inline-flex gap-1 shrink-0 [&_button]:size-[1.625rem]">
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
