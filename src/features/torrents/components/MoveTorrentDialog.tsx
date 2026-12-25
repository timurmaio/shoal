import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Dialog, DialogBackdrop, DialogClose, DialogContent } from "@ui-sdk/solid/dialog"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import type { DiskUsageInfo } from "../../../shared/api/rqbit-client"
import { BreakableName } from "../../../shared/components/BreakableName"
import { DialogHeader } from "../../../shared/components/DialogHeader"
import { IconAlert, IconFolderMove } from "../../../shared/components/Icons"
import { formatBytes } from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { FolderPickerDialog } from "../../settings/components/FolderPickerDialog"

interface MoveTorrentDialogProps {
  store: ShoalStore
}

export function MoveTorrentDialog(props: MoveTorrentDialogProps) {
  const [targetFolder, setTargetFolder] = createSignal("")
  const [selectedPresetTagId, setSelectedPresetTagId] = createSignal<string | null>(null)
  const [resumeAfterMove, setResumeAfterMove] = createSignal(true)
  const [applyTag, setApplyTag] = createSignal(true)
  const [moving, setMoving] = createSignal(false)
  const [folderDisk, setFolderDisk] = createSignal<DiskUsageInfo | null>(null)
  const [folderPickerOpen, setFolderPickerOpen] = createSignal(false)

  const targets = createMemo(() => {
    const ids = props.store.moveTargetIds()
    return props.store.torrents().filter((t) => ids.includes(t.id))
  })

  const isOpen = () => targets().length > 0

  const neededBytes = createMemo(() =>
    targets().reduce((sum, torrent) => sum + (torrent.stats?.total_bytes || 0), 0)
  )

  createEffect(
    () => (isOpen() ? targetFolder().trim() : ""),
    (folder) => {
      if (!folder) {
        setFolderDisk(null)
        return
      }
      let cancelled = false
      const timer = window.setTimeout(() => {
        void props.store.getDiskUsage(folder).then(
          (usage) => {
            if (!cancelled) setFolderDisk(usage)
          },
          () => {
            if (!cancelled) setFolderDisk(null)
          }
        )
      }, 200)
      return () => {
        cancelled = true
        window.clearTimeout(timer)
      }
    }
  )

  const folderTooSmall = () => {
    const disk = folderDisk()
    return Boolean(disk && disk.mounted !== false && neededBytes() > disk.availableBytes)
  }

  createEffect(
    () => props.store.moveTargetIds().join(","),
    (idsKey) => {
      if (!idsKey) return
      const list = untrack(() => targets())
      if (list.length > 0) {
        setTargetFolder(list[0].output_folder)
        setSelectedPresetTagId(null)
        setResumeAfterMove(true)
        setApplyTag(true)
      }
    }
  )

  async function handleMove(e: Event) {
    e.preventDefault()
    const dest = targetFolder().trim()
    if (!dest) return
    setMoving(true)
    try {
      const tagId = selectedPresetTagId()
      for (const item of targets()) {
        if (tagId && applyTag()) {
          props.store.assignTagToTorrent(item.info_hash, tagId, false)
        }
        await props.store.moveTorrent(item, dest, {
          reason: "manual",
          resumeAfterMove: resumeAfterMove(),
        })
      }
      props.store.setMoveTargetIds([])
    } finally {
      setMoving(false)
    }
  }

  return (
    <>
      <Dialog
        open={isOpen()}
        onOpenChange={(open) => {
          if (!open) props.store.setMoveTargetIds([])
        }}
      >
        <DialogBackdrop />
        <DialogContent initialFocus="content">
          <DialogHeader
            title={targets().length === 1 ? "Move Torrent" : `Move ${targets().length} Torrents`}
            description={
              targets().length === 1 ? (
                <BreakableName name={targets()[0]?.name || targets()[0]?.info_hash || ""} />
              ) : (
                "All selected torrents move to the same folder."
              )
            }
          />

          <form class="flex flex-col gap-3.5" onSubmit={handleMove}>
            <Show when={props.store.tags().length > 0}>
              <div class="flex flex-col gap-1.5">
                <span class="text-[0.8125rem] font-semibold">Tag folders</span>
                <div class="flex flex-col gap-1.5 max-h-52 overflow-y-auto overscroll-contain">
                  <For each={props.store.tags()}>
                    {(tag) => (
                      <button
                        type="button"
                        class="shrink-0 flex items-center gap-2 w-full px-3 py-2 max-[860px]:min-h-11 border border-border rounded-ui bg-surface text-foreground text-left cursor-pointer hover:bg-hover hover:border-input data-[active=true]:bg-selected data-[active=true]:border-primary"
                        data-active={selectedPresetTagId() === tag.id ? "true" : "false"}
                        aria-pressed={selectedPresetTagId() === tag.id ? "true" : "false"}
                        onClick={() => {
                          setSelectedPresetTagId(tag.id)
                          setTargetFolder(tag.targetFolder)
                        }}
                      >
                        <span
                          class="size-[0.5625rem] rounded-full shrink-0"
                          style={{ background: tag.color }}
                        />
                        <span class="flex-[0_1_auto] min-w-0 font-medium truncate">{tag.name}</span>
                        <span
                          class="inline-flex items-center gap-[0.3rem] flex-[0_1_auto] min-w-0 max-w-[60%] ms-auto font-mono text-[0.6875rem] text-muted-foreground"
                          title={tag.targetFolder}
                        >
                          <span class="min-w-0 truncate">{tag.targetFolder}</span>
                        </span>
                      </button>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <Field>
              <FieldLabel>Destination Folder</FieldLabel>
              <div class="flex items-center gap-2 [&_[data-slot=input]]:flex-1 [&_[data-slot=input]]:min-w-0 max-[640px]:[&_[data-slot=input]]:h-11 max-[640px]:[&_[data-slot=button]]:h-11">
                <Input
                  required
                  spellcheck={false}
                  autocomplete="off"
                  title={targetFolder()}
                  value={targetFolder()}
                  onInput={(e) => {
                    setTargetFolder(e.currentTarget.value)
                    setSelectedPresetTagId(null)
                  }}
                />
                <Button type="button" onClick={() => setFolderPickerOpen(true)}>
                  Browse…
                </Button>
              </div>
              <Show
                when={folderDisk()?.mounted === false ? folderDisk() : null}
                fallback={
                  <FieldDescription class="tabular-nums">
                    <Show when={folderDisk()} fallback={"\u00a0"}>
                      {(disk) =>
                        `${formatBytes(neededBytes())} to move · ${formatBytes(disk().availableBytes)} free of ${formatBytes(disk().totalBytes)}`
                      }
                    </Show>
                  </FieldDescription>
                }
              >
                {(disk) => (
                  <div
                    role="status"
                    class="flex items-start gap-2 px-2.5 py-2 rounded-ui border border-[color-mix(in_oklab,var(--shoal-paused)_35%,var(--ui-border))] bg-[color-mix(in_oklab,var(--shoal-paused)_10%,var(--ui-background))] text-xs leading-[1.4]"
                  >
                    <span class="text-paused shrink-0 mt-0.5 inline-flex items-center">
                      <IconAlert width={14} height={14} />
                    </span>
                    <span class="min-w-0 [overflow-wrap:anywhere]">
                      External drive{" "}
                      <strong class="font-semibold">
                        "{disk().driveName || "External drive"}"
                      </strong>{" "}
                      is disconnected (
                      <span class="font-mono text-[0.6875rem]">
                        {disk().mountRoot || disk().path}
                      </span>
                      ).
                    </span>
                  </div>
                )}
              </Show>
              <Show when={folderTooSmall() ? folderDisk() : null}>
                {(disk) => (
                  <div
                    class="px-3 py-2 rounded-ui border border-[color-mix(in_oklab,var(--ui-destructive)_45%,var(--ui-border))] bg-[color-mix(in_oklab,var(--ui-destructive)_10%,var(--ui-background))] text-destructive text-xs leading-[1.4]"
                    role="alert"
                  >
                    Not enough free space. These torrents need {formatBytes(neededBytes())} and this
                    folder has {formatBytes(disk().availableBytes)} free.
                  </div>
                )}
              </Show>
              <Show when={!props.store.companionAvailable()}>
                <FieldDescription>
                  Moving files needs the Shoal server. Start it with <code>bun run server</code>.
                </FieldDescription>
              </Show>
            </Field>

            <Show when={selectedPresetTagId()}>
              <div class="flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface [&>[data-slot=switch]]:shrink-0">
                <span class="font-medium text-[0.8125rem]">Also assign selected tag</span>
                <Switch
                  aria-label="Also assign selected tag"
                  checked={applyTag()}
                  onCheckedChange={setApplyTag}
                >
                  <SwitchThumb />
                </Switch>
              </div>
            </Show>

            <div class="flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface [&>[data-slot=switch]]:shrink-0">
              <span class="font-medium text-[0.8125rem]">Resume seeding after move</span>
              <Switch
                aria-label="Resume seeding after move"
                checked={resumeAfterMove()}
                onCheckedChange={setResumeAfterMove}
              >
                <SwitchThumb />
              </Switch>
            </div>

            <div class="flex items-center justify-end gap-2 pt-1 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&>[data-slot=dialog-close]]:flex-auto max-[640px]:[&_[data-slot=button]]:h-11 max-[640px]:[&_[data-slot=dialog-close]]:h-11">
              <DialogClose>Cancel</DialogClose>
              <Button type="submit" data-variant="solid" disabled={moving()}>
                <IconFolderMove width={14} height={14} />
                <span>{moving() ? "Moving…" : "Move Files"}</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <FolderPickerDialog
        open={folderPickerOpen()}
        onOpenChange={setFolderPickerOpen}
        initialPath={targetFolder() || props.store.settings().defaultDownloadFolder}
        title="Choose destination folder"
        onSelect={(path) => {
          setTargetFolder(path)
          setSelectedPresetTagId(null)
        }}
        fetchFolders={(path) => props.store.listFolders(path)}
        createFolder={(parent, name) => props.store.createFolder(parent, name)}
      />
    </>
  )
}
