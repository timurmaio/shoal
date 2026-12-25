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
import { CommandPalette } from "./features/navigation/components/CommandPalette"
import { Sidebar } from "./features/navigation/components/Sidebar"
import { Topbar } from "./features/navigation/components/Topbar"
import { SettingsDialog } from "./features/settings/components/SettingsDialog"
import { TagManagerDialog } from "./features/tags/components/TagManagerDialog"
import { AddTorrentDialog } from "./features/torrents/components/AddTorrentDialog"
import { DeleteConfirmDialog } from "./features/torrents/components/DeleteConfirmDialog"
import { InspectorDrawer } from "./features/torrents/components/InspectorDrawer"
import { MoveTorrentDialog } from "./features/torrents/components/MoveTorrentDialog"
import { TorrentRow } from "./features/torrents/components/TorrentRow"
import { TorrentTable } from "./features/torrents/components/TorrentTable"
import {
  IconAlert,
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
} from "./shared/components/Icons"
import type { StatusFilter } from "./shared/types/shoal"
import { createShoalStore } from "./state/store"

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

  const disconnectedDrive = createMemo(() => {
    const d = store.diskUsage()
    return d && d.mounted === false ? d : null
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

  function hasOpenDialog(): boolean {
    return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'))
  }

  function resetDragCurtain() {
    dragDepth = 0
    setFileDragActive(false)
    setCurtainHoverTagId(null)
  }

  createEffect(
    () => undefined,
    () => {
      const onDragEnter = (e: DragEvent) => {
        if (!isExternalFileDrag(e) || hasOpenDialog()) return
        e.preventDefault()
        dragDepth++
        setFileDragActive(true)
      }

      const onDragOver = (e: DragEvent) => {
        if (!isExternalFileDrag(e)) return
        if (hasOpenDialog()) {
          if (!e.defaultPrevented) {
            e.preventDefault()
            if (e.dataTransfer) e.dataTransfer.dropEffect = "none"
          }
          return
        }
        e.preventDefault()
      }

      const onDragLeave = (e: DragEvent) => {
        if (!isExternalFileDrag(e)) return
        if (hasOpenDialog() && !fileDragActive()) return
        e.preventDefault()
        dragDepth = Math.max(0, dragDepth - 1)
        if (dragDepth === 0) {
          setFileDragActive(false)
          setCurtainHoverTagId(null)
        }
      }

      const onDropCapture = () => {
        if (hasOpenDialog()) {
          resetDragCurtain()
          return
        }
        // Delay reset to the next macrotask so the bubble-phase `onDrop` listener
        // can read `curtainHoverTagId()` before the curtain clears (microtasks
        // flush between capture and bubble listeners on native browser events).
        window.setTimeout(resetDragCurtain, 0)
      }

      const onDrop = (e: DragEvent) => {
        if (!isExternalFileDrag(e)) return
        if (hasOpenDialog()) {
          if (!e.defaultPrevented) e.preventDefault()
          return
        }
        e.preventDefault()
        const targetTag = curtainHoverTagId()
        resetDragCurtain()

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
        if (hasOpenDialog()) return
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
        if (e.defaultPrevented) return

        const isMod = e.metaKey || e.ctrlKey
        if (isMod && e.key.toLowerCase() === "k") {
          if (!store.commandPaletteOpen() && hasOpenDialog()) return
          e.preventDefault()
          store.setCommandPaletteOpen(!store.commandPaletteOpen())
          return
        }

        const target = e.target as HTMLElement | null
        const inField =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        if (inField) return

        // Ignore global list shortcuts while any dialog, drawer, menu, or listbox is open
        if (
          document.querySelector(
            '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
          )
        ) {
          return
        }

        if ((isMod && e.key.toLowerCase() === "f") || (e.key === "/" && !isMod && !e.altKey)) {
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
        } else if (e.key === "a" && !isMod && !e.altKey && !store.addDialogOpen()) {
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
      window.addEventListener("drop", onDropCapture, true)
      window.addEventListener("drop", onDrop)
      window.addEventListener("dragend", resetDragCurtain)
      window.addEventListener("blur", resetDragCurtain)
      window.addEventListener("paste", onPaste)
      window.addEventListener("keydown", onKeyDown)

      return () => {
        window.removeEventListener("dragenter", onDragEnter)
        window.removeEventListener("dragover", onDragOver)
        window.removeEventListener("dragleave", onDragLeave)
        window.removeEventListener("drop", onDropCapture, true)
        window.removeEventListener("drop", onDrop)
        window.removeEventListener("dragend", resetDragCurtain)
        window.removeEventListener("blur", resetDragCurtain)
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
    <div class="grid grid-cols-[16.5rem_minmax(0,1fr)] max-[860px]:grid-cols-[minmax(0,1fr)] h-dvh w-full bg-background text-foreground overflow-hidden">
      <Sidebar store={store} />

      <main class="flex flex-col min-w-0 min-h-0 h-full bg-background">
        <Topbar store={store} onSearchRef={(el) => (searchEl = el)} />

        <Show when={disconnectedDrive()}>
          {(drive) => (
            <div
              role="status"
              class="flex items-center justify-between gap-3 px-5 py-2 border-b border-[color-mix(in_oklab,var(--shoal-paused)_35%,var(--ui-border))] bg-[color-mix(in_oklab,var(--shoal-paused)_10%,var(--ui-background))] text-xs shrink-0 max-[640px]:flex-wrap max-[860px]:ps-[max(0.75rem,env(safe-area-inset-left))] max-[860px]:pe-[max(0.75rem,env(safe-area-inset-right))] [&_[data-slot=button]]:h-7 [&_[data-slot=button]]:px-2.5 [&_[data-slot=button]]:text-xs max-[860px]:[&_[data-slot=button]]:h-9"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-paused shrink-0 inline-flex items-center">
                  <IconAlert width={15} height={15} />
                </span>
                <span class="min-w-0 leading-[1.4]">
                  External drive{" "}
                  <strong class="font-semibold">
                    "{drive().driveName || "External drive"}"
                  </strong>{" "}
                  is not connected (
                  <span class="font-mono text-[0.6875rem]">
                    {drive().mountRoot || drive().path}
                  </span>
                  ). Downloads and auto-move to this drive are paused until it's plugged back in.
                </span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <Button onClick={() => store.openSettings("downloads")}>Change Folder</Button>
              </div>
            </div>
          )}
        </Show>

        <Show when={store.connectionStatus() === "error"}>
          <div
            role="alert"
            class="flex items-center justify-between gap-3 px-5 py-2 border-b border-b-[color-mix(in_oklab,var(--ui-destructive)_30%,var(--ui-border))] bg-[color-mix(in_oklab,var(--ui-destructive)_10%,var(--ui-background))] text-xs shrink-0 max-[640px]:flex-wrap max-[860px]:ps-[max(0.75rem,env(safe-area-inset-left))] max-[860px]:pe-[max(0.75rem,env(safe-area-inset-right))] [&_[data-slot=button]]:h-7 [&_[data-slot=button]]:px-2.5 [&_[data-slot=button]]:text-xs max-[860px]:[&_[data-slot=button]]:h-9"
          >
            <div class="flex items-center gap-2.5 min-w-0 [&>strong]:shrink-0">
              <strong>Can't reach rqbit</strong>
              <span class="min-w-0 truncate" title={store.connectionError() ?? undefined}>
                {store.connectionError() || store.settings().rqbitUrl}
              </span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <Button onClick={() => void store.refreshNow()}>Retry</Button>
              <Button onClick={() => store.openSettings("connection")}>Settings</Button>
            </div>
          </div>
        </Show>

        {/* Fixed height so bulk actions replace the title without shifting the list. */}
        <div
          class="flex items-center justify-between gap-3 max-[420px]:gap-2 h-11 max-[860px]:h-12 px-5 border-b border-border bg-background text-xs text-muted-foreground shrink-0 data-[bulk=true]:bg-selected max-[860px]:ps-[max(0.75rem,env(safe-area-inset-left))] max-[860px]:pe-[max(0.75rem,env(safe-area-inset-right))] [&_[data-slot=button]]:h-7 [&_[data-slot=button]]:px-2.5 [&_[data-slot=button]]:text-xs max-[860px]:[&_[data-slot=button]]:h-9 max-[640px]:data-[bulk=true]:[&_[data-slot=button]]:w-9 max-[640px]:data-[bulk=true]:[&_[data-slot=button]]:p-0 max-[640px]:data-[bulk=true]:[&_[data-slot=button]_span]:hidden"
          data-bulk={store.selectedIds().length > 0 ? "true" : "false"}
        >
          <div class="flex items-center gap-2.5 min-w-0">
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
                <span class="text-[0.8125rem] font-semibold text-foreground whitespace-nowrap tabular-nums">
                  {store.selectedIds().length}
                  <span class="max-[420px]:hidden"> selected</span>
                </span>
              }
            >
              <Show
                when={activeTag()}
                fallback={
                  <span class="text-[0.8125rem] font-semibold text-foreground whitespace-nowrap">
                    {STATUS_LABELS[store.statusFilter()]}
                  </span>
                }
              >
                {(tag) => (
                  <>
                    <span
                      class="size-[0.5625rem] rounded-full shrink-0"
                      style={{ background: tag().color }}
                    />
                    <span
                      class="text-[0.8125rem] font-semibold text-foreground min-w-0 truncate"
                      title={tag().name}
                    >
                      {tag().name}
                    </span>
                    <span
                      class="inline-flex items-center gap-[0.3rem] min-w-0 max-w-96 font-mono text-[0.6875rem] text-muted-foreground [&>svg]:shrink-0 [&>svg]:text-move"
                      title={
                        tag().autoMoveOnComplete
                          ? `Finished torrents move to ${tag().targetFolder}`
                          : tag().targetFolder
                      }
                    >
                      <Show when={tag().autoMoveOnComplete}>
                        <IconSparkleMove width={11} height={11} />
                      </Show>
                      <span class="min-w-0 truncate">{tag().targetFolder}</span>
                    </span>
                  </>
                )}
              </Show>
              <span class="shrink-0 tabular-nums">
                {store.filteredTorrents().length}
                {store.filteredTorrents().length !== store.torrents().length
                  ? ` of ${store.torrents().length}`
                  : ""}
              </span>
            </Show>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <Show
              when={store.selectedIds().length > 0}
              fallback={
                <Show when={activeTag()}>
                  {(tag) => (
                    <button
                      type="button"
                      class="shrink-0 px-1 py-0.5 border-0 rounded-[calc(var(--ui-radius)*0.75)] bg-transparent text-primary text-xs font-medium cursor-pointer hover:underline hover:underline-offset-[0.1875rem]"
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

        <div class="flex-1 min-h-0 overflow-y-auto px-5 pt-3 pb-8 flex flex-col gap-2 [scrollbar-gutter:stable] max-[860px]:pt-3 max-[860px]:pe-[max(0.75rem,env(safe-area-inset-right))] max-[860px]:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-[860px]:ps-[max(0.75rem,env(safe-area-inset-left))] max-[860px]:overscroll-contain max-[640px]:gap-2.5">
          <Show
            when={store.filteredTorrents().length > 0}
            fallback={
              <div
                class="m-auto max-w-md px-6 py-10 text-center flex flex-col items-center gap-3 data-[pending=true]:invisible"
                data-pending={store.connectionStatus() === "connecting" ? "true" : "false"}
              >
                <div class="size-12 rounded-[calc(var(--ui-radius)*1.5)] border border-dashed border-input bg-surface text-primary inline-flex items-center justify-center">
                  <ShoalMark width={34} height={34} />
                </div>
                <h3 class="m-0 text-[0.9375rem] font-semibold">
                  {store.torrents().length === 0 ? "Your shoal is calm" : "No matching torrents"}
                </h3>
                <p class="m-0 text-muted-foreground text-[0.8125rem]">
                  {store.torrents().length === 0
                    ? "Drop .torrent files anywhere in this window, paste a magnet link, or add one by hand."
                    : "Nothing matches the current search or filter."}
                </p>
                <div class="flex flex-wrap justify-center gap-2 mt-1">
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
        <div class="fixed inset-0 z-[80] bg-[color-mix(in_oklab,var(--ui-background)_84%,transparent)] backdrop-blur-sm flex items-center justify-center p-8">
          <div class="w-[min(36rem,100%)] p-9 rounded-[calc(var(--ui-radius)*2)] border-2 border-dashed border-primary bg-surface shadow-ui flex flex-col items-center gap-4 text-center">
            <div class="size-12 rounded-[calc(var(--ui-radius)*1.5)] border border-dashed border-input bg-surface text-primary inline-flex items-center justify-center">
              <IconDownload width={24} height={24} />
            </div>
            <h2 class="m-0 text-lg font-semibold">Drop to add</h2>
            <p class="m-0 text-muted-foreground">
              Release anywhere, or on a tag to use its folder.
            </p>
            <div class="flex flex-wrap justify-center gap-2 mt-2 w-full">
              <For each={store.tags()}>
                {(tag) => (
                  <div
                    class="min-w-0 max-w-56 inline-flex items-center gap-[0.4rem] px-3.5 py-2 rounded-ui border border-dashed border-[color-mix(in_oklab,var(--tag-color,var(--ui-primary))_55%,var(--ui-border))] bg-[color-mix(in_oklab,var(--tag-color,var(--ui-primary))_10%,var(--ui-background))] text-foreground text-[0.8125rem] font-medium transition-[scale,background-color,border-color] duration-150 ease-shoal motion-reduce:transition-[background-color,border-color] motion-reduce:scale-none [&>*]:pointer-events-none data-[over=true]:border-solid data-[over=true]:border-[var(--tag-color,var(--ui-primary))] data-[over=true]:bg-[color-mix(in_oklab,var(--tag-color,var(--ui-primary))_22%,var(--ui-background))] data-[over=true]:scale-[1.03]"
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
                    <span class="min-w-0 truncate">{tag.name}</span>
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
          <Toast class="overflow-hidden">
            <ToastTitle class="flex-1" />
            <ToastDescription />
            <ToastAction data-variant="solid" class="text-xs font-medium" />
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
