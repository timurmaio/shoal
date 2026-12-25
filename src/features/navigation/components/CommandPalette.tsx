import { For, Show } from "solid-js"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItemText,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@ui-sdk/solid/command"
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/solid/dialog"
import {
  IconAlert,
  IconCheck,
  IconCheckCircle,
  IconDownload,
  IconLayers,
  IconLayoutCards,
  IconLayoutTable,
  IconLoader,
  IconMonitor,
  IconMoon,
  IconPause,
  IconPlay,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSun,
  IconTag,
  IconUpload,
} from "../../../shared/components/Icons"
import type { TorrentListItem } from "../../../shared/types/rqbit"
import type { ColorSchemePreference, StatusFilter, ViewMode } from "../../../shared/types/shoal"
import {
  getDerivedStatus,
  getProgressPercent,
  getStatusLabel,
  shortFolder,
} from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import "../../../styles/command-palette.css"

const STATUS_FILTERS: readonly StatusFilter[] = [
  "all",
  "downloading",
  "seeding",
  "completed",
  "paused",
  "error",
]

const FILTER_COMMANDS: Array<{
  id: StatusFilter
  label: string
  keywords: string[]
  icon: typeof IconLayers
}> = [
  { id: "all", label: "Show All", keywords: ["all", "everything", "reset"], icon: IconLayers },
  {
    id: "downloading",
    label: "Downloading",
    keywords: ["active", "progress", "leech"],
    icon: IconDownload,
  },
  { id: "seeding", label: "Seeding", keywords: ["upload", "share"], icon: IconUpload },
  { id: "completed", label: "Completed", keywords: ["finished", "done"], icon: IconCheckCircle },
  { id: "paused", label: "Paused", keywords: ["stopped", "idle"], icon: IconPause },
  { id: "error", label: "Errors", keywords: ["failed", "problem"], icon: IconAlert },
]

const VIEW_COMMANDS: Array<{
  id: ViewMode
  label: string
  keywords: string[]
  icon: typeof IconLayoutCards
}> = [
  {
    id: "cards",
    label: "Switch Layout to Cards",
    keywords: ["view", "cards", "layout"],
    icon: IconLayoutCards,
  },
  {
    id: "table",
    label: "Switch Layout to Compact Table",
    keywords: ["view", "table", "compact", "layout"],
    icon: IconLayoutTable,
  },
]

const THEME_COMMANDS: Array<{
  id: ColorSchemePreference
  label: string
  keywords: string[]
  icon: typeof IconSun
}> = [
  {
    id: "light",
    label: "Theme: Light",
    keywords: ["appearance", "color", "scheme"],
    icon: IconSun,
  },
  { id: "dark", label: "Theme: Dark", keywords: ["appearance", "color", "scheme"], icon: IconMoon },
  {
    id: "system",
    label: "Theme: System",
    keywords: ["appearance", "color", "scheme", "auto"],
    icon: IconMonitor,
  },
]

type PaletteCommand =
  | { kind: "add-torrent" }
  | { kind: "start-paused" }
  | { kind: "pause-active" }
  | { kind: "manage-tags" }
  | { kind: "settings" }
  | { kind: "view"; mode: ViewMode }
  | { kind: "theme"; scheme: ColorSchemePreference }
  | { kind: "filter"; filter: StatusFilter }
  | { kind: "tag"; tagId: string }
  | { kind: "torrent"; torrentId: number }

function isStatusFilter(value: string): value is StatusFilter {
  return (STATUS_FILTERS as readonly string[]).includes(value)
}

function isViewMode(value: string): value is ViewMode {
  return value === "cards" || value === "table"
}

function isColorScheme(value: string): value is ColorSchemePreference {
  return value === "light" || value === "dark" || value === "system"
}

function parsePaletteCommand(value: string): PaletteCommand | null {
  switch (value) {
    case "add-torrent":
      return { kind: "add-torrent" }
    case "start-paused":
      return { kind: "start-paused" }
    case "pause-active":
      return { kind: "pause-active" }
    case "manage-tags":
      return { kind: "manage-tags" }
    case "settings":
      return { kind: "settings" }
    default:
      break
  }

  const splitAt = value.indexOf(":")
  if (splitAt <= 0) return null
  const prefix = value.slice(0, splitAt)
  const rest = value.slice(splitAt + 1)
  if (!rest) return null

  switch (prefix) {
    case "view":
      return isViewMode(rest) ? { kind: "view", mode: rest } : null
    case "theme":
      return isColorScheme(rest) ? { kind: "theme", scheme: rest } : null
    case "filter":
      return isStatusFilter(rest) ? { kind: "filter", filter: rest } : null
    case "tag":
      return { kind: "tag", tagId: rest }
    case "torrent": {
      const torrentId = Number(rest)
      return Number.isInteger(torrentId) ? { kind: "torrent", torrentId } : null
    }
    default:
      return null
  }
}

async function runSequentially(ids: number[], action: (id: number) => Promise<void>) {
  for (const id of ids) {
    await action(id)
  }
}

function runPaletteCommand(store: ShoalStore, command: PaletteCommand) {
  switch (command.kind) {
    case "add-torrent":
      store.setAddDialogOpen(true)
      break
    case "start-paused": {
      const ids = store
        .torrents()
        .filter((torrent) => torrent.stats?.state === "paused")
        .map((torrent) => torrent.id)
      void runSequentially(ids, (id) => store.startTorrent(id))
      break
    }
    case "pause-active": {
      const ids = store
        .torrents()
        .filter((torrent) => {
          const state = torrent.stats?.state
          return state === "live" || state === "initializing"
        })
        .map((torrent) => torrent.id)
      void runSequentially(ids, (id) => store.pauseTorrent(id))
      break
    }
    case "manage-tags":
      store.setEditingTagId(null)
      store.setTagManagerOpen(true)
      break
    case "settings":
      store.setSettingsOpen(true)
      break
    case "view":
      store.setViewMode(command.mode)
      break
    case "theme":
      store.setColorScheme(command.scheme)
      break
    case "filter":
      store.setStatusFilter(command.filter)
      store.setActiveTagId(null)
      break
    case "tag":
      store.setActiveTagId(command.tagId)
      store.setStatusFilter("all")
      break
    case "torrent":
      store.setInspectedId(command.torrentId)
      break
    default: {
      const _exhaustive: never = command
      return _exhaustive
    }
  }
}

function torrentName(torrent: TorrentListItem): string {
  const name = torrent.name?.trim()
  if (name) return name
  return torrent.info_hash.slice(0, 12)
}

function torrentGlyph(torrent: TorrentListItem) {
  const status = getDerivedStatus(torrent)
  switch (status) {
    case "downloading":
      return <IconDownload />
    case "seeding":
      return <IconUpload />
    case "completed":
      return <IconCheckCircle />
    case "paused":
      return <IconPause />
    case "initializing":
      return <IconLoader />
    case "error":
      return <IconAlert />
    default: {
      const _exhaustive: never = status
      return _exhaustive
    }
  }
}

function CurrentMark(props: { on: boolean }) {
  return (
    <Show when={props.on}>
      <IconCheck class="shoal-cmd-check" />
    </Show>
  )
}

export function CommandPalette(props: {
  store: ShoalStore
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  function handleAction(value: string) {
    const command = parsePaletteCommand(value)
    props.onOpenChange(false)
    if (!command) return
    const store = props.store
    queueMicrotask(() => {
      runPaletteCommand(store, command)
    })
  }

  const viewMode = () => props.store.settings().viewMode
  const colorScheme = () => props.store.settings().colorScheme
  const filterActive = (id: StatusFilter) =>
    props.store.statusFilter() === id && props.store.activeTagId() === null

  return (
    <Dialog open={props.open} onOpenChange={(next) => props.onOpenChange(next)}>
      <DialogBackdrop class="shoal-cmd-backdrop" />
      <DialogContent class="shoal-cmd-dialog">
        <DialogTitle class="shoal-cmd-title">Command palette</DialogTitle>
        <Command class="shoal-cmd" onAction={handleAction}>
          <div class="shoal-cmd-search">
            <IconSearch />
            <CommandInput
              aria-label="Search commands"
              placeholder="Search actions, tags, and torrents…"
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck={false}
            />
          </div>
          <CommandEmpty class="shoal-cmd-empty">No matching commands.</CommandEmpty>
          <CommandList>
            <CommandGroup>
              <CommandGroupLabel>Actions</CommandGroupLabel>
              <CommandItem
                value="add-torrent"
                label="Add Torrent"
                keywords={["magnet", "upload", "file", "new"]}
                shortcut="a"
              >
                <CommandItemIcon>
                  <IconPlus />
                </CommandItemIcon>
                <CommandItemText>Add Torrent</CommandItemText>
                <CommandShortcut />
              </CommandItem>
              <CommandItem
                value="start-paused"
                label="Start All Paused Torrents"
                keywords={["resume", "play", "unpause"]}
              >
                <CommandItemIcon>
                  <IconPlay />
                </CommandItemIcon>
                <CommandItemText>Start All Paused Torrents</CommandItemText>
              </CommandItem>
              <CommandItem
                value="pause-active"
                label="Pause All Active Torrents"
                keywords={["stop", "halt"]}
              >
                <CommandItemIcon>
                  <IconPause />
                </CommandItemIcon>
                <CommandItemText>Pause All Active Torrents</CommandItemText>
              </CommandItem>
              <CommandItem
                value="manage-tags"
                label="Manage Tags"
                keywords={["tags", "folders", "rules", "organize"]}
              >
                <CommandItemIcon>
                  <IconTag />
                </CommandItemIcon>
                <CommandItemText>Manage Tags</CommandItemText>
              </CommandItem>
              <CommandItem
                value="settings"
                label="Settings"
                keywords={[
                  "download folder",
                  "drive",
                  "engine",
                  "network",
                  "server",
                  "logs",
                  "connection",
                  "watch",
                ]}
              >
                <CommandItemIcon>
                  <IconSettings />
                </CommandItemIcon>
                <CommandItemText>Settings</CommandItemText>
              </CommandItem>
              <For each={VIEW_COMMANDS}>
                {(item) => (
                  <CommandItem
                    value={`view:${item.id}`}
                    label={item.label}
                    keywords={item.keywords}
                    data-current={viewMode() === item.id ? "true" : "false"}
                  >
                    <CommandItemIcon>
                      <item.icon />
                    </CommandItemIcon>
                    <CommandItemText>{item.label}</CommandItemText>
                    <CurrentMark on={viewMode() === item.id} />
                  </CommandItem>
                )}
              </For>
              <For each={THEME_COMMANDS}>
                {(item) => (
                  <CommandItem
                    value={`theme:${item.id}`}
                    label={item.label}
                    keywords={item.keywords}
                    data-current={colorScheme() === item.id ? "true" : "false"}
                  >
                    <CommandItemIcon>
                      <item.icon />
                    </CommandItemIcon>
                    <CommandItemText>{item.label}</CommandItemText>
                    <CurrentMark on={colorScheme() === item.id} />
                  </CommandItem>
                )}
              </For>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup>
              <CommandGroupLabel>Filters</CommandGroupLabel>
              <For each={FILTER_COMMANDS}>
                {(item) => (
                  <CommandItem
                    value={`filter:${item.id}`}
                    label={item.label}
                    keywords={item.keywords}
                    data-current={filterActive(item.id) ? "true" : "false"}
                  >
                    <CommandItemIcon>
                      <item.icon />
                    </CommandItemIcon>
                    <CommandItemText>{item.label}</CommandItemText>
                    <CurrentMark on={filterActive(item.id)} />
                  </CommandItem>
                )}
              </For>
            </CommandGroup>
            <Show when={props.store.tags().length > 0}>
              <CommandSeparator />
              <CommandGroup>
                <CommandGroupLabel>Tags</CommandGroupLabel>
                <For each={props.store.tags()}>
                  {(tag) => (
                    <CommandItem
                      value={`tag:${tag.id}`}
                      label={tag.name}
                      keywords={[
                        tag.targetFolder,
                        "tag",
                        ...(tag.autoMoveOnComplete ? ["auto-move"] : []),
                      ]}
                      title={
                        tag.autoMoveOnComplete
                          ? `Auto-move to ${tag.targetFolder}`
                          : tag.targetFolder
                      }
                      data-current={props.store.activeTagId() === tag.id ? "true" : "false"}
                    >
                      <CommandItemIcon>
                        <span class="shoal-cmd-dot" style={{ background: tag.color }} />
                      </CommandItemIcon>
                      <CommandItemText>{tag.name}</CommandItemText>
                      <span class="shoal-cmd-hint">{shortFolder(tag.targetFolder)}</span>
                      <CurrentMark on={props.store.activeTagId() === tag.id} />
                    </CommandItem>
                  )}
                </For>
              </CommandGroup>
            </Show>
            <Show when={props.store.torrents().length > 0}>
              <CommandSeparator />
              <CommandGroup>
                <CommandGroupLabel>Torrents</CommandGroupLabel>
                <For each={props.store.torrents()} keyed={(item) => item.id}>
                  {(torrent) => {
                    const name = () => torrentName(torrent())
                    const status = () => getDerivedStatus(torrent())
                    return (
                      <CommandItem
                        value={`torrent:${torrent().id}`}
                        label={name()}
                        keywords={[
                          torrent().info_hash,
                          torrent().output_folder,
                          getStatusLabel(torrent()),
                        ]}
                        data-status={status()}
                      >
                        <CommandItemIcon>{torrentGlyph(torrent())}</CommandItemIcon>
                        <CommandItemText>{name()}</CommandItemText>
                        <span class="shoal-cmd-meta">
                          <span>{getStatusLabel(torrent())}</span>
                          <span class="shoal-cmd-progress tabular">
                            {Math.round(getProgressPercent(torrent()))}%
                          </span>
                        </span>
                      </CommandItem>
                    )
                  }}
                </For>
              </CommandGroup>
            </Show>
          </CommandList>
        </Command>
        <div class="shoal-cmd-footer" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            navigate
          </span>
          <span>
            <kbd>↵</kbd>
            run
          </span>
          <span>
            <kbd>esc</kbd>
            close
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
