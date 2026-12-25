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

const CMD_GROUP_LABEL_CLASS =
  "px-2 pt-2 pb-1 text-muted-foreground text-[0.6875rem] font-semibold tracking-[0.06em] uppercase"
const CMD_SEP_CLASS = "h-px my-[0.3rem] mx-1.5 bg-border"
const CMD_ITEM_CLASS = "gap-2.5 min-h-[2.125rem] px-2 rounded-ui"
const CMD_ICON_CLASS = "w-4 text-muted-foreground"
const CMD_TEXT_CLASS = "min-w-0 flex-1 truncate"
const CMD_SHORTCUT_CLASS =
  "inline-flex items-center justify-center min-w-5 h-5 ms-2 px-[0.3rem] border border-border rounded-[calc(var(--ui-radius)*0.75)] bg-[color-mix(in_oklab,var(--ui-muted)_72%,var(--shoal-surface))] text-muted-foreground font-mono text-[0.6875rem] font-medium leading-none"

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
      <IconCheck class="shrink-0 size-3.5 text-primary" />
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
      <DialogBackdrop class="bg-[color-mix(in_oklab,var(--ui-overlay)_88%,transparent)] transition-none!" />
      <DialogContent class="shoal-cmd-dialog w-[min(36rem,calc(100vw-2rem))] p-0 gap-0 overflow-hidden border border-border rounded-[calc(var(--ui-radius)*3)] bg-surface shadow-ui text-foreground">
        <DialogTitle class="sr-only">Command palette</DialogTitle>
        <Command
          class="shoal-cmd w-full max-w-none border-0 rounded-none bg-transparent shadow-none text-inherit"
          onAction={handleAction}
        >
          <div class="flex items-center gap-2.5 px-3.5 border-b border-border bg-surface text-muted-foreground [&>svg]:shrink-0 [&>svg]:size-4">
            <IconSearch />
            <CommandInput
              class="h-[2.875rem] px-0 border-0 bg-transparent text-foreground text-[0.9375rem] tracking-[-0.011em] placeholder:text-muted-foreground"
              aria-label="Search commands"
              placeholder="Search actions, tags, and torrents…"
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck={false}
            />
          </div>
          <CommandEmpty>No matching commands.</CommandEmpty>
          <CommandList>
            <CommandGroup>
              <CommandGroupLabel class={CMD_GROUP_LABEL_CLASS}>Actions</CommandGroupLabel>
              <CommandItem
                class={CMD_ITEM_CLASS}
                value="add-torrent"
                label="Add Torrent"
                keywords={["magnet", "upload", "file", "new"]}
                shortcut="a"
              >
                <CommandItemIcon class={CMD_ICON_CLASS}>
                  <IconPlus />
                </CommandItemIcon>
                <CommandItemText class={CMD_TEXT_CLASS}>Add Torrent</CommandItemText>
                <CommandShortcut class={CMD_SHORTCUT_CLASS} />
              </CommandItem>
              <CommandItem
                class={CMD_ITEM_CLASS}
                value="start-paused"
                label="Start All Paused Torrents"
                keywords={["resume", "play", "unpause"]}
              >
                <CommandItemIcon class={CMD_ICON_CLASS}>
                  <IconPlay />
                </CommandItemIcon>
                <CommandItemText class={CMD_TEXT_CLASS}>Start All Paused Torrents</CommandItemText>
              </CommandItem>
              <CommandItem
                class={CMD_ITEM_CLASS}
                value="pause-active"
                label="Pause All Active Torrents"
                keywords={["stop", "halt"]}
              >
                <CommandItemIcon class={CMD_ICON_CLASS}>
                  <IconPause />
                </CommandItemIcon>
                <CommandItemText class={CMD_TEXT_CLASS}>Pause All Active Torrents</CommandItemText>
              </CommandItem>
              <CommandItem
                class={CMD_ITEM_CLASS}
                value="manage-tags"
                label="Manage Tags"
                keywords={["tags", "folders", "rules", "organize"]}
              >
                <CommandItemIcon class={CMD_ICON_CLASS}>
                  <IconTag />
                </CommandItemIcon>
                <CommandItemText class={CMD_TEXT_CLASS}>Manage Tags</CommandItemText>
              </CommandItem>
              <CommandItem
                class={CMD_ITEM_CLASS}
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
                <CommandItemIcon class={CMD_ICON_CLASS}>
                  <IconSettings />
                </CommandItemIcon>
                <CommandItemText class={CMD_TEXT_CLASS}>Settings</CommandItemText>
              </CommandItem>
              <For each={VIEW_COMMANDS}>
                {(item) => (
                  <CommandItem
                    class={CMD_ITEM_CLASS}
                    value={`view:${item.id}`}
                    label={item.label}
                    keywords={item.keywords}
                    data-current={viewMode() === item.id ? "true" : "false"}
                  >
                    <CommandItemIcon class={CMD_ICON_CLASS}>
                      <item.icon />
                    </CommandItemIcon>
                    <CommandItemText class={CMD_TEXT_CLASS}>{item.label}</CommandItemText>
                    <CurrentMark on={viewMode() === item.id} />
                  </CommandItem>
                )}
              </For>
              <For each={THEME_COMMANDS}>
                {(item) => (
                  <CommandItem
                    class={CMD_ITEM_CLASS}
                    value={`theme:${item.id}`}
                    label={item.label}
                    keywords={item.keywords}
                    data-current={colorScheme() === item.id ? "true" : "false"}
                  >
                    <CommandItemIcon class={CMD_ICON_CLASS}>
                      <item.icon />
                    </CommandItemIcon>
                    <CommandItemText class={CMD_TEXT_CLASS}>{item.label}</CommandItemText>
                    <CurrentMark on={colorScheme() === item.id} />
                  </CommandItem>
                )}
              </For>
            </CommandGroup>
            <CommandSeparator class={CMD_SEP_CLASS} />
            <CommandGroup>
              <CommandGroupLabel class={CMD_GROUP_LABEL_CLASS}>Filters</CommandGroupLabel>
              <For each={FILTER_COMMANDS}>
                {(item) => (
                  <CommandItem
                    class={CMD_ITEM_CLASS}
                    value={`filter:${item.id}`}
                    label={item.label}
                    keywords={item.keywords}
                    data-current={filterActive(item.id) ? "true" : "false"}
                  >
                    <CommandItemIcon class={CMD_ICON_CLASS}>
                      <item.icon />
                    </CommandItemIcon>
                    <CommandItemText class={CMD_TEXT_CLASS}>{item.label}</CommandItemText>
                    <CurrentMark on={filterActive(item.id)} />
                  </CommandItem>
                )}
              </For>
            </CommandGroup>
            <Show when={props.store.tags().length > 0}>
              <CommandSeparator class={CMD_SEP_CLASS} />
              <CommandGroup>
                <CommandGroupLabel class={CMD_GROUP_LABEL_CLASS}>Tags</CommandGroupLabel>
                <For each={props.store.tags()}>
                  {(tag) => (
                    <CommandItem
                      class={CMD_ITEM_CLASS}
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
                      <CommandItemIcon class={CMD_ICON_CLASS}>
                        <span
                          class="size-2 rounded-full shadow-[0_0_0_1px_color-mix(in_oklab,var(--ui-foreground)_16%,transparent)]"
                          style={{ background: tag.color }}
                        />
                      </CommandItemIcon>
                      <CommandItemText class={CMD_TEXT_CLASS}>{tag.name}</CommandItemText>
                      <span class="shrink-0 max-w-[46%] truncate text-muted-foreground text-[0.6875rem]">
                        {shortFolder(tag.targetFolder)}
                      </span>
                      <CurrentMark on={props.store.activeTagId() === tag.id} />
                    </CommandItem>
                  )}
                </For>
              </CommandGroup>
            </Show>
            <Show when={props.store.torrents().length > 0}>
              <CommandSeparator class={CMD_SEP_CLASS} />
              <CommandGroup>
                <CommandGroupLabel class={CMD_GROUP_LABEL_CLASS}>Torrents</CommandGroupLabel>
                <For each={props.store.torrents()} keyed={(item) => item.id}>
                  {(torrent) => {
                    const name = () => torrentName(torrent())
                    const status = () => getDerivedStatus(torrent())
                    return (
                      <CommandItem
                        class={CMD_ITEM_CLASS}
                        value={`torrent:${torrent().id}`}
                        label={name()}
                        keywords={[
                          torrent().info_hash,
                          torrent().output_folder,
                          getStatusLabel(torrent()),
                        ]}
                        data-status={status()}
                      >
                        <CommandItemIcon class={CMD_ICON_CLASS}>
                          {torrentGlyph(torrent())}
                        </CommandItemIcon>
                        <CommandItemText class={CMD_TEXT_CLASS}>{name()}</CommandItemText>
                        <span class="shrink-0 max-w-[46%] truncate text-muted-foreground text-[0.6875rem] inline-flex items-center gap-[0.45rem]">
                          <span>{getStatusLabel(torrent())}</span>
                          <span class="shoal-cmd-progress text-foreground tabular-nums">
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
        <div
          class="flex items-center gap-3.5 px-3.5 py-[0.45rem] border-t border-border bg-[color-mix(in_oklab,var(--ui-muted)_42%,var(--shoal-surface))] text-muted-foreground text-[0.6875rem] [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1 [&_kbd]:inline-flex [&_kbd]:items-center [&_kbd]:justify-center [&_kbd]:min-w-[1.125rem] [&_kbd]:h-[1.125rem] [&_kbd]:px-1 [&_kbd]:border [&_kbd]:border-border [&_kbd]:rounded-[calc(var(--ui-radius)*0.7)] [&_kbd]:bg-background [&_kbd]:text-muted-foreground [&_kbd]:font-mono [&_kbd]:text-[0.625rem] [&_kbd]:leading-none"
          aria-hidden="true"
        >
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
