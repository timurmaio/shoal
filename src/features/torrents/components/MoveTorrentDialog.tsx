import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Dialog, DialogBackdrop, DialogClose, DialogContent } from "@ui-sdk/solid/dialog"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import type { DiskUsageInfo } from "../../../shared/api/rqbit-client"
import { BreakableName } from "../../../shared/components/BreakableName"
import { DialogHeader } from "../../../shared/components/DialogHeader"
import { IconFolderMove } from "../../../shared/components/Icons"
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
      void props.store.getDiskUsage(folder).then(
        (usage) => {
          if (!cancelled) setFolderDisk(usage)
        },
        () => {
          if (!cancelled) setFolderDisk(null)
        }
      )
      return () => {
        cancelled = true
      }
    }
  )

  const folderTooSmall = () => {
    const disk = folderDisk()
    return Boolean(disk && neededBytes() > disk.availableBytes)
  }

  createEffect(
    () => targets(),
    (list) => {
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

          <form class="shoal-form-stack" onSubmit={handleMove}>
            <Show when={props.store.tags().length > 0}>
              <div class="shoal-form-stack" style={{ gap: "0.375rem" }}>
                <span class="shoal-section-title">Tag folders</span>
                <div class="shoal-move-presets">
                  <For each={props.store.tags()}>
                    {(tag) => (
                      <button
                        type="button"
                        class="shoal-move-preset-btn"
                        data-active={selectedPresetTagId() === tag.id ? "true" : "false"}
                        onClick={() => {
                          setSelectedPresetTagId(tag.id)
                          setTargetFolder(tag.targetFolder)
                        }}
                      >
                        <span class="shoal-tag-dot" style={{ background: tag.color }} />
                        <span class="shoal-move-preset-name">{tag.name}</span>
                        <span class="shoal-path" title={tag.targetFolder}>
                          <span>{tag.targetFolder}</span>
                        </span>
                      </button>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <Field>
              <FieldLabel>Destination Folder</FieldLabel>
              <div class="shoal-folder-row">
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
              <FieldDescription class="tabular">
                <Show when={folderDisk()} fallback={"\u00a0"}>
                  {(disk) =>
                    `${formatBytes(neededBytes())} to move · ${formatBytes(disk().availableBytes)} free of ${formatBytes(disk().totalBytes)}`
                  }
                </Show>
              </FieldDescription>
              <Show when={folderTooSmall() ? folderDisk() : null}>
                {(disk) => (
                  <div class="shoal-space-warning" role="alert">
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
              <div class="shoal-inline-switch">
                <span class="shoal-inline-switch-title">Also assign selected tag</span>
                <Switch
                  aria-label="Also assign selected tag"
                  checked={applyTag()}
                  onCheckedChange={setApplyTag}
                >
                  <SwitchThumb />
                </Switch>
              </div>
            </Show>

            <div class="shoal-inline-switch">
              <span class="shoal-inline-switch-title">Resume seeding after move</span>
              <Switch
                aria-label="Resume seeding after move"
                checked={resumeAfterMove()}
                onCheckedChange={setResumeAfterMove}
              >
                <SwitchThumb />
              </Switch>
            </div>

            <div class="shoal-dialog-footer">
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
