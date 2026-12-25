import "../../../styles/mobile.css"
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
      <DrawerTrigger class="shoal-mobile-menu-btn" aria-label="Open menu">
        <MenuIcon />
      </DrawerTrigger>
      <DrawerBackdrop />
      <DrawerContent class="shoal-mobile-drawer" initialFocus="content">
        <div class="shoal-brand">
          <div class="shoal-brand-identity">
            <div
              class="shoal-brand-mark"
              data-active={props.store.hasActiveTransfer() ? "true" : "false"}
            >
              <ShoalMark width={26} height={26} />
            </div>
            <div class="shoal-brand-text">
              <DrawerTitle class="shoal-brand-name">Shoal</DrawerTitle>
              <span class="shoal-brand-sub">rqbit companion</span>
            </div>
          </div>
          <div class="shoal-mobile-brand-actions">
            <button
              type="button"
              class="shoal-conn-pill"
              data-status={props.store.connectionStatus()}
              onClick={openSettings}
              title="Connection & server settings"
            >
              <span class="shoal-conn-dot" />
              <span>{connLabel()}</span>
            </button>
            <DrawerClose class="shoal-mobile-drawer-close" aria-label="Close menu">
              <IconClose width={14} height={14} />
            </DrawerClose>
          </div>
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
                    onClick={() => selectStatus(item.id)}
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
            </div>
            <For each={props.store.tags()}>
              {(tag) => {
                const active = () => props.store.activeTagId() === tag.id
                const count = () => props.store.tagCounts()[tag.id] || 0
                return (
                  <button
                    type="button"
                    class="shoal-nav-item"
                    data-active={active() ? "true" : "false"}
                    title={
                      tag.autoMoveOnComplete
                        ? `Auto-moves finished torrents to ${tag.targetFolder}`
                        : `Folder: ${tag.targetFolder}`
                    }
                    onClick={() => selectTag(tag.id)}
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
                )
              }}
            </For>
            <Show when={props.store.tags().length === 0}>
              <p class="shoal-mobile-empty-tags">
                No tags yet. Create one to auto-move finished torrents.
              </p>
            </Show>
            <button type="button" class="shoal-mobile-manage" onClick={openTagManager}>
              <IconPlus width={14} height={14} />
              <span>Manage Tags</span>
            </button>
          </nav>
        </div>

        <div class="shoal-mobile-telemetry" aria-label="Session speeds">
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
          <div class="shoal-mobile-peers">
            <IconUsers width={12} height={12} />
            <span class="mono">{peerLabel()}</span>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
