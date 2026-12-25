import { For, Show, createSignal } from "solid-js"
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/solid/drawer"
import {
  IconAlert,
  IconCheckCircle,
  IconClose,
  IconDownload,
  IconLayers,
  IconPause,
  IconPlus,
  IconSparkleMove,
  IconUpload,
  IconUsers,
  ShoalMark,
} from "../../../shared/components/Icons"
import type { StatusFilter } from "../../../shared/types/shoal"
import { formatSpeedMbps } from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"

interface MobileNavDrawerProps {
  store: ShoalStore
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

const MOBILE_NAV_ITEM_CLASS =
  "group flex items-center gap-2 w-full min-h-11 h-auto px-2 py-1.5 border border-transparent rounded-ui bg-transparent text-foreground font-medium text-left cursor-pointer transition-[background-color,border-color] duration-150 ease-shoal hover:bg-hover data-[active=true]:bg-selected data-[active=true]:border-[color-mix(in_oklab,var(--ui-primary)_30%,var(--ui-border))] data-[active=true]:font-semibold"

const MOBILE_NAV_COUNT_CLASS =
  "font-mono text-[0.6875rem] tabular-nums text-muted-foreground px-1.5 py-[0.0625rem] rounded-full bg-[color-mix(in_oklab,var(--ui-muted)_80%,transparent)] group-data-[active=true]:bg-[color-mix(in_oklab,var(--ui-primary)_18%,var(--shoal-surface))] group-data-[active=true]:text-foreground"

function MenuIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.85"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  )
}

export function MobileNavDrawer(props: MobileNavDrawerProps) {
  const [open, setOpen] = createSignal(false)

  const connLabel = () => {
    const st = props.store.connectionStatus()
    if (st === "connected")
      return props.store.rqbitVersion() ? `v${props.store.rqbitVersion()}` : "Live"
    if (st === "error") return "Offline"
    return "…"
  }

  const peerLabel = () => {
    const stats = props.store.sessionStats()
    if (!stats) return "Idle"
    return `${stats.peers.live} peers`
  }

  function selectStatus(id: StatusFilter) {
    props.store.setStatusFilter(id)
    props.store.setActiveTagId(null)
    setOpen(false)
  }

  function selectTag(tagId: string) {
    if (props.store.activeTagId() === tagId) {
      props.store.setActiveTagId(null)
    } else {
      props.store.setActiveTagId(tagId)
      props.store.setStatusFilter("all")
    }
    setOpen(false)
  }

  function openTagManager() {
    props.store.setEditingTagId(null)
    props.store.setTagManagerOpen(true)
    setOpen(false)
  }

  function openSettings() {
    props.store.setSettingsOpen(true)
    setOpen(false)
  }

  return (
    <Drawer side="left" open={open()} onOpenChange={(next) => setOpen(next)} preventEdgeSwipe>
      <DrawerTrigger
        class="hidden max-[860px]:inline-flex max-[860px]:shrink-0 max-[860px]:size-11 max-[860px]:p-0 max-[640px]:order-0"
        aria-label="Open menu"
      >
        <MenuIcon />
      </DrawerTrigger>
      <DrawerBackdrop />
      <DrawerContent
        class="flex flex-col gap-0 w-[min(19rem,86vw)] max-w-[min(19rem,86vw)] h-full max-h-none p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] overflow-hidden rounded-none bg-sidebar"
        initialFocus="content"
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
              <DrawerTitle class="m-0 text-[0.9375rem] font-bold tracking-[-0.02em] leading-[1.15]">
                Shoal
              </DrawerTitle>
              <span class="text-[0.6875rem] text-muted-foreground leading-[1.25] truncate">
                rqbit companion
              </span>
            </div>
          </div>
          <div class="inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              class="group inline-flex items-center gap-1.5 min-w-0 max-w-28 px-2 py-[0.1875rem] rounded-full border border-border bg-surface text-[0.6875rem] font-medium tabular-nums text-muted-foreground cursor-pointer whitespace-nowrap hover:border-input hover:text-foreground"
              data-status={props.store.connectionStatus()}
              onClick={openSettings}
              title="Connection & server settings"
            >
              <span class="size-[0.4375rem] rounded-full bg-muted-foreground shrink-0 group-data-[status=connected]:bg-up group-data-[status=error]:bg-destructive" />
              <span class="truncate">{connLabel()}</span>
            </button>
            <DrawerClose
              class="border-transparent bg-transparent size-11 p-0 shrink-0"
              aria-label="Close menu"
            >
              <IconClose width={14} height={14} />
            </DrawerClose>
          </div>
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
                    class={MOBILE_NAV_ITEM_CLASS}
                    data-active={active() ? "true" : "false"}
                    aria-current={active() ? "page" : undefined}
                    onClick={() => selectStatus(item.id)}
                  >
                    <span class="inline-flex items-center justify-center size-4 text-muted-foreground shrink-0 group-data-[active=true]:text-primary">
                      {item.icon()}
                    </span>
                    <span class="flex-1 min-w-0 truncate">{item.label}</span>
                    <span class={MOBILE_NAV_COUNT_CLASS}>{count()}</span>
                  </button>
                )
              }}
            </For>
          </nav>

          <nav class="flex flex-col gap-0.5" aria-label="Tags and auto-move folders">
            <div class="flex items-center justify-between px-2 pb-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              <span>Tags</span>
            </div>
            <For each={props.store.tags()}>
              {(tag) => {
                const active = () => props.store.activeTagId() === tag.id
                const count = () => props.store.tagCounts()[tag.id] || 0
                return (
                  <button
                    type="button"
                    class={MOBILE_NAV_ITEM_CLASS}
                    data-active={active() ? "true" : "false"}
                    aria-current={active() ? "page" : undefined}
                    title={
                      tag.autoMoveOnComplete
                        ? `Auto-moves finished torrents to ${tag.targetFolder}`
                        : `Folder: ${tag.targetFolder}`
                    }
                    onClick={() => selectTag(tag.id)}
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
                      <span class={MOBILE_NAV_COUNT_CLASS}>{count()}</span>
                    </span>
                  </button>
                )
              }}
            </For>
            <Show when={props.store.tags().length === 0}>
              <p class="mt-1 mx-2 mb-1.5 text-muted-foreground text-xs leading-[1.4]">
                No tags yet. Create one to auto-move finished torrents.
              </p>
            </Show>
            <button
              type="button"
              class="inline-flex items-center justify-center gap-1.5 w-full min-h-11 mt-1.5 px-3 border border-dashed border-border rounded-ui bg-transparent text-foreground font-medium cursor-pointer hover:bg-hover hover:border-input"
              onClick={openTagManager}
            >
              <IconPlus width={14} height={14} />
              <span>Manage Tags</span>
            </button>
          </nav>
        </div>

        <div
          class="m-2.5 p-3 rounded-ui border border-border bg-surface grid grid-cols-2 gap-x-2 gap-y-2.5 shrink-0"
          aria-label="Session speeds"
        >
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
          <div class="col-span-full flex items-center gap-1.5 pt-2 border-t border-border text-muted-foreground text-xs">
            <IconUsers width={12} height={12} />
            <span class="font-mono tabular-nums">{peerLabel()}</span>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
