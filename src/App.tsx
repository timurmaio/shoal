import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Checkbox, CheckboxIndicator } from "@ui-sdk/solid/checkbox"
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProgress,
  ToastRegion,
  ToastTitle,
} from "@ui-sdk/solid/toast"
import { AddTorrentDialog } from "./components/AddTorrentDialog"
import { CommandPalette } from "./components/CommandPalette"
import { DeleteConfirmDialog } from "./components/DeleteConfirmDialog"
import {
  IconClose,
  IconDownload,
  IconFolderMove,
  IconPause,
  IconPlay,
  IconPlus,
  IconSparkleMove,
  IconTag,
  IconTrash,
  ShoalMark,
} from "./components/Icons"
import { InspectorDrawer } from "./components/InspectorDrawer"
import { MoveTorrentDialog } from "./components/MoveTorrentDialog"
import { SettingsDialog } from "./components/SettingsDialog"
import { Sidebar } from "./components/Sidebar"
import { TagManagerDialog } from "./components/TagManagerDialog"
import { Topbar } from "./components/Topbar"
import { TorrentRow } from "./components/TorrentRow"
import { TorrentTable } from "./components/TorrentTable"
import { createShoalStore } from "./state/store"
import type { StatusFilter } from "./types/shoal"

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "All Torrents",
  downloading: "Downloading",
  seeding: "Seeding",
  completed: "Completed",
  paused: "Paused",
  error: "Errors",
}

export function App() {
  const store = createShoalStore()
  const [fileDragActive, setFileDragActive] = createSignal(false)
  const [curtainHoverTagId, setCurtainHoverTagId] = createSignal<string | null>(null)
  let dragDepth = 0
  let searchEl: HTMLInputElement | undefined

  const activeTag = createMemo(() => {
    const id = store.activeTagId()
    if (!id) return null
    return store.tags().find((t) => t.id === id) || null
  })

  const visibleIds = createMemo(() => store.filteredTorrents().map((t) => t.id))

  const allVisibleSelected = createMemo(() => {
    const ids = visibleIds()
    if (ids.length === 0) return false
    const selected = new Set(store.selectedIds())
    return ids.every((id) => selected.has(id))
  })

  const someVisibleSelected = createMemo(() => {
    const ids = visibleIds()
    const selected = new Set(store.selectedIds())
    return ids.some((id) => selected.has(id)) && !allVisibleSelected()
  })

  function isExternalFileDrag(e: DragEvent): boolean {
    const types = e.dataTransfer?.types
    if (!types) return false
    return Array.from(types).includes("Files")
  }

  createEffect(
    () => undefined,
    () => {
      const onDragEnter = (e: DragEvent) => {
        if (!isExternalFileDrag(e)) return
        e.preventDefault()
        dragDepth++
        setFileDragActive(true)
      }

      const onDragOver = (e: DragEvent) => {
        if (!isExternalFileDrag(e)) return
        e.preventDefault()
      }

      const onDragLeave = (e: DragEvent) => {
        if (!isExternalFileDrag(e)) return
        e.preventDefault()
        dragDepth = Math.max(0, dragDepth - 1)
        if (dragDepth === 0) {
          setFileDragActive(false)
          setCurtainHoverTagId(null)
        }
      }

      const onDrop = (e: DragEvent) => {
        if (!isExternalFileDrag(e)) return
        e.preventDefault()
        dragDepth = 0
        const targetTag = curtainHoverTagId()
        setFileDragActive(false)
        setCurtainHoverTagId(null)

        const files = Array.from(e.dataTransfer?.files || []).filter((f) =>
          f.name.toLowerCase().endsWith(".torrent")
        )
        if (files.length > 0) {
          store.openAddWithFiles(files, targetTag)
        } else {
          store.toaster("Drop .torrent files to add them", { type: "error" })
        }
      }

      const onPaste = (e: ClipboardEvent) => {
        const target = e.target as HTMLElement | null
        if (
          target &&
          (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
        ) {
          return
        }
        const text = e.clipboardData?.getData("text/plain")?.trim()
        if (text && (text.startsWith("magnet:") || /\.torrent(\?|$)/i.test(text))) {
          e.preventDefault()
          store.openAddWithMagnet(text, store.activeTagId())
        }
      }

      const onKeyDown = (e: KeyboardEvent) => {
        const isMod = e.metaKey || e.ctrlKey
        if (isMod && e.key.toLowerCase() === "k") {
          e.preventDefault()
          store.setCommandPaletteOpen(!store.commandPaletteOpen())
          return
        }

        const target = e.target as HTMLElement | null
        const inField =
          target &&
          (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
        if (inField) return

        // Ignore global list shortcuts while any dialog or drawer is open
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return

        if ((isMod && e.key.toLowerCase() === "f") || (e.key === "/" && !isMod)) {
          e.preventDefault()
          searchEl?.focus()
          searchEl?.select()
        } else if (isMod && e.key.toLowerCase() === "a") {
          e.preventDefault()
          store.setSelectedIds(visibleIds())
        } else if (e.key === "Escape" && store.selectedIds().length > 0) {
          e.preventDefault()
          store.clearSelection()
        } else if (
          (e.key === "Delete" || e.key === "Backspace") &&
          store.selectedIds().length > 0
        ) {
          e.preventDefault()
          store.setDeleteTargetIds(store.selectedIds())
        } else if (e.key === "a" && !isMod && !store.addDialogOpen()) {
          e.preventDefault()
          store.setPendingDropFiles([])
          store.setPendingMagnetText("")
          store.setPendingAddTagId(store.activeTagId())
          store.setAddDialogOpen(true)
        }
      }

      window.addEventListener("dragenter", onDragEnter)
      window.addEventListener("dragover", onDragOver)
      window.addEventListener("dragleave", onDragLeave)
      window.addEventListener("drop", onDrop)
      window.addEventListener("paste", onPaste)
      window.addEventListener("keydown", onKeyDown)

      return () => {
        window.removeEventListener("dragenter", onDragEnter)
        window.removeEventListener("dragover", onDragOver)
        window.removeEventListener("dragleave", onDragLeave)
        window.removeEventListener("drop", onDrop)
        window.removeEventListener("paste", onPaste)
        window.removeEventListener("keydown", onKeyDown)
      }
    }
  )

  function handleSelectAll(checked: boolean) {
    if (checked) store.setSelectedIds(visibleIds())
    else store.clearSelection()
  }

  async function runBulkStart() {
    for (const id of store.selectedIds()) {
      await store.startTorrent(id)
    }
  }

  async function runBulkPause() {
    for (const id of store.selectedIds()) {
      await store.pauseTorrent(id)
    }
  }

  return (
    <div class="shoal-shell">
      <Sidebar store={store} />

      <main class="shoal-main">
        <Topbar store={store} onSearchRef={(el) => (searchEl = el)} />

        <Show when={store.connectionStatus() === "demo"}>
          <div class="shoal-subbar">
            <div class="shoal-subbar-left">
              <span>
                <strong>Demo</strong> · Simulated torrents. Nothing is downloaded.
              </span>
            </div>
            <div class="shoal-subbar-right">
              <Button
                onClick={() => {
                  store.updateSettings({ mode: "live" })
                  void store.refreshNow()
                }}
              >
                Connect to rqbit
              </Button>
            </div>
          </div>
        </Show>

        <Show when={store.connectionStatus() === "error"}>
          <div class="shoal-subbar" data-tone="error">
            <div class="shoal-subbar-left">
              <strong>Can't reach rqbit</strong>
              <span class="shoal-truncate" title={store.connectionError() ?? undefined}>
                {store.connectionError() || store.settings().rqbitUrl}
              </span>
            </div>
            <div class="shoal-subbar-right">
              <Button onClick={() => void store.refreshNow()}>Retry</Button>
              <Button
                onClick={() => {
                  store.updateSettings({ mode: "demo" })
                  void store.refreshNow()
                }}
              >
                Use Demo
              </Button>
              <Button onClick={() => store.setSettingsOpen(true)}>Settings</Button>
            </div>
          </div>
        </Show>

        <div
          class="shoal-list-header"
          data-bulk={store.selectedIds().length > 0 ? "true" : "false"}
        >
          <div class="shoal-list-header-left">
            <Checkbox
              aria-label="Select all visible torrents"
              checked={someVisibleSelected() ? "indeterminate" : allVisibleSelected()}
              onCheckedChange={(checked) => handleSelectAll(checked === true)}
            >
              <CheckboxIndicator />
            </Checkbox>

            <Show
              when={store.selectedIds().length === 0}
              fallback={
                <span class="shoal-list-title tabular">{store.selectedIds().length} selected</span>
              }
            >
              <Show
                when={activeTag()}
                fallback={
                  <span class="shoal-list-title">{STATUS_LABELS[store.statusFilter()]}</span>
                }
              >
                {(tag) => (
                  <>
                    <span class="shoal-tag-dot" style={{ background: tag().color }} />
                    <span class="shoal-list-title shoal-truncate" title={tag().name}>
                      {tag().name}
                    </span>
                    <span
                      class="shoal-path shoal-list-path"
                      title={
                        tag().autoMoveOnComplete
                          ? `Finished torrents move to ${tag().targetFolder}`
                          : tag().targetFolder
                      }
                    >
                      <Show when={tag().autoMoveOnComplete}>
                        <IconSparkleMove width={11} height={11} />
                      </Show>
                      <span>{tag().targetFolder}</span>
                    </span>
                  </>
                )}
              </Show>
              <span class="shoal-list-count tabular">
                {store.filteredTorrents().length}
                {store.filteredTorrents().length !== store.torrents().length
                  ? ` of ${store.torrents().length}`
                  : ""}
              </span>
            </Show>
          </div>

          <div class="shoal-list-header-right">
            <Show
              when={store.selectedIds().length > 0}
              fallback={
                <Show when={activeTag()}>
                  {(tag) => (
                    <button
                      type="button"
                      class="shoal-text-btn"
                      onClick={() => {
                        store.setEditingTagId(tag().id)
                        store.setTagManagerOpen(true)
                      }}
                    >
                      Edit Tag
                    </button>
                  )}
                </Show>
              }
            >
              <Button aria-label="Start" onClick={() => void runBulkStart()}>
                <IconPlay width={13} height={13} />
                <span>Start</span>
              </Button>
              <Button aria-label="Pause" onClick={() => void runBulkPause()}>
                <IconPause width={13} height={13} />
                <span>Pause</span>
              </Button>
              <Button
                aria-label="Move…"
                onClick={() => store.setMoveTargetIds(store.selectedIds())}
              >
                <IconFolderMove width={13} height={13} />
                <span>Move…</span>
              </Button>
              <Button
                aria-label="Remove…"
                data-variant="destructive"
                onClick={() => store.setDeleteTargetIds(store.selectedIds())}
              >
                <IconTrash width={13} height={13} />
                <span>Remove…</span>
              </Button>
              <Button aria-label="Clear selection" onClick={() => store.clearSelection()}>
                <IconClose width={13} height={13} />
              </Button>
            </Show>
          </div>
        </div>

        <div class="shoal-list-scroll">
          <Show
            when={store.filteredTorrents().length > 0}
            fallback={
              <div
                class="shoal-empty"
                data-pending={store.connectionStatus() === "connecting" ? "true" : "false"}
              >
                <div class="shoal-empty-icon">
                  <ShoalMark width={34} height={34} />
                </div>
                <h3>
                  {store.torrents().length === 0 ? "Your shoal is calm" : "No matching torrents"}
                </h3>
                <p>
                  {store.torrents().length === 0
                    ? "Drop .torrent files anywhere in this window, paste a magnet link, or add one by hand."
                    : "Nothing matches the current search or filter."}
                </p>
                <div class="shoal-empty-actions">
                  <Show
                    when={
                      store.searchQuery() || store.activeTagId() || store.statusFilter() !== "all"
                    }
                  >
                    <Button
                      onClick={() => {
                        store.setSearchQuery("")
                        store.setActiveTagId(null)
                        store.setStatusFilter("all")
                      }}
                    >
                      Reset Filters
                    </Button>
                  </Show>
                  <Button
                    data-variant="solid"
                    onClick={() => {
                      store.setPendingDropFiles([])
                      store.setPendingMagnetText("")
                      store.setPendingAddTagId(store.activeTagId())
                      store.setAddDialogOpen(true)
                    }}
                  >
                    <IconPlus width={14} height={14} />
                    <span>Add Torrent</span>
                  </Button>
                </div>
              </div>
            }
          >
            <Show
              when={store.settings().viewMode === "table"}
              fallback={
                // Every poll brings new objects. Keyed by id, rows update in place and
                // keep their focus and open menus.
                <For each={store.filteredTorrents()} keyed={(item) => item.id}>
                  {(item) => <TorrentRow torrent={item()} store={store} />}
                </For>
              }
            >
              <TorrentTable store={store} />
            </Show>
          </Show>
        </div>
      </main>

      {/* Full-window drag-and-drop curtain with tag quick-targets */}
      <Show when={fileDragActive()}>
        <div class="shoal-drop-curtain">
          <div class="shoal-drop-card">
            <div class="shoal-empty-icon">
              <IconDownload width={24} height={24} />
            </div>
            <h2>Drop to add</h2>
            <p>Release anywhere, or on a tag to use its folder.</p>
            <div class="shoal-drop-tag-grid">
              <For each={store.tags()}>
                {(tag) => (
                  <div
                    class="shoal-drop-tag-zone"
                    style={{ "--tag-color": tag.color }}
                    data-over={curtainHoverTagId() === tag.id ? "true" : "false"}
                    onDragEnter={() => setCurtainHoverTagId(tag.id)}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setCurtainHoverTagId(tag.id)
                    }}
                    onDragLeave={() => {
                      if (curtainHoverTagId() === tag.id) setCurtainHoverTagId(null)
                    }}
                  >
                    <IconTag width={14} height={14} />
                    <span class="shoal-truncate">{tag.name}</span>
                  </div>
                )}
              </For>
            </div>
          </div>
        </div>
      </Show>

      {/* Modals & Drawers */}
      <CommandPalette
        store={store}
        open={store.commandPaletteOpen()}
        onOpenChange={store.setCommandPaletteOpen}
      />
      <InspectorDrawer store={store} />
      <AddTorrentDialog store={store} />
      <MoveTorrentDialog store={store} />
      <TagManagerDialog store={store} />
      <SettingsDialog store={store} />
      <DeleteConfirmDialog store={store} />

      {/* Native ui-sdk Toast Region */}
      <ToastRegion toaster={store.toaster}>
        {() => (
          <Toast>
            <ToastTitle />
            <ToastDescription />
            <ToastAction data-variant="solid" />
            <ToastClose aria-label="Dismiss notification">
              <IconClose width={13} height={13} />
            </ToastClose>
            <ToastProgress />
          </Toast>
        )}
      </ToastRegion>
    </div>
  )
}
