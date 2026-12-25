import { createEffect, createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Dialog, DialogBackdrop, DialogClose, DialogContent } from "@ui-sdk/solid/dialog"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import {
  FileInput,
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInputTrigger,
  formatFileSize,
} from "@ui-sdk/solid/file-input"
import { Input } from "@ui-sdk/solid/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/solid/select"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs"
import { Textarea } from "@ui-sdk/solid/textarea"
import type { DiskUsageInfo } from "../../../shared/api/rqbit-client"
import { DialogHeader } from "../../../shared/components/DialogHeader"
import { IconClose, IconDownload, IconFile, IconSparkleMove } from "../../../shared/components/Icons"
import type { TorrentFile } from "../../../shared/types/rqbit"
import { computeOnlyFilesParam, formatBytes, getNonPaddingFileIndices } from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { FolderPickerDialog } from "../../settings/components/FolderPickerDialog"
import { FileTree } from "./FileTree"

interface AddTorrentDialogProps {
  store: ShoalStore
}

export function AddTorrentDialog(props: AddTorrentDialogProps) {
  const [activeTab, setActiveTab] = createSignal("file")
  const [files, setFiles] = createSignal<File[]>([])
  const [magnetText, setMagnetText] = createSignal("")
  const [selectedTagId, setSelectedTagId] = createSignal<string>("__none__")
  const [customFolder, setCustomFolder] = createSignal("")
  const [downloadDirectToTagFolder, setDownloadDirectToTagFolder] = createSignal(false)
  const [startPaused, setStartPaused] = createSignal(false)
  const [overwrite, setOverwrite] = createSignal(true)
  const [submitting, setSubmitting] = createSignal(false)

  const [inspecting, setInspecting] = createSignal(false)
  const [previewFiles, setPreviewFiles] = createSignal<TorrentFile[] | null>(null)
  const [selectedFileIndices, setSelectedFileIndices] = createSignal<number[]>([])
  const [previewName, setPreviewName] = createSignal<string | null>(null)
  const [previewSeenPeers, setPreviewSeenPeers] = createSignal<string[] | null>(null)
  const [folderDisk, setFolderDisk] = createSignal<DiskUsageInfo | null>(null)
  const [folderPickerOpen, setFolderPickerOpen] = createSignal(false)

  createEffect(
    () => props.store.addDialogOpen(),
    (open) => {
      if (open) {
        const dropped = props.store.pendingDropFiles()
        const magnet = props.store.pendingMagnetText()
        const tag = props.store.pendingAddTagId()
        setFiles(dropped)
        setMagnetText(magnet)
        setSelectedTagId(tag || "__none__")
        setActiveTab(magnet && dropped.length === 0 ? "magnet" : "file")
        setCustomFolder(props.store.settings().defaultDownloadFolder)
        setDownloadDirectToTagFolder(false)
        setStartPaused(false)
        setOverwrite(true)
        setPreviewFiles(null)
        setPreviewName(null)
        setPreviewSeenPeers(null)
        setSelectedFileIndices([])
      }
    }
  )

  const chosenTag = () => {
    const id = selectedTagId()
    if (id === "__none__") return null
    return props.store.tags().find((t) => t.id === id) || null
  }

  const tagSelectItems = () => [
    { value: "__none__", label: "No tag (auto-match by name)" },
    ...props.store.tags().map((t) => ({
      value: t.id,
      label: t.autoMoveOnComplete ? `${t.name} (→ ${t.targetFolder})` : t.name,
    })),
  ]

  const effectiveOutputFolder = () => {
    const tag = chosenTag()
    if (tag && downloadDirectToTagFolder() && tag.targetFolder.trim()) {
      return tag.targetFolder.trim()
    }
    return customFolder().trim() || undefined
  }

  const displayedFolder = () =>
    effectiveOutputFolder() || props.store.settings().defaultDownloadFolder

  createEffect(
    () => (props.store.addDialogOpen() ? displayedFolder() : ""),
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

  const selectedBytes = () => {
    const list = previewFiles()
    if (!list) return 0
    const selected = new Set(selectedFileIndices())
    let total = 0
    list.forEach((file, index) => {
      if (selected.has(index)) total += file.length
    })
    return total
  }

  const folderTooSmall = () => {
    const disk = folderDisk()
    const needed = selectedBytes()
    return Boolean(disk && needed > disk.availableBytes)
  }

  async function handleInspect() {
    const source: string | File | undefined =
      activeTab() === "file"
        ? files()[0]
        : magnetText()
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find(Boolean)

    if (!source) {
      props.store.toaster("Add a .torrent file or magnet link first", { type: "error" })
      return
    }

    setInspecting(true)
    try {
      const res = await props.store.inspectBeforeAdd(source)
      setPreviewFiles(res.details.files)
      setPreviewName(res.details.name)
      setPreviewSeenPeers(res.seen_peers ? res.seen_peers.slice(0, 32) : null)
      setSelectedFileIndices(getNonPaddingFileIndices(res.details.files))
      if (res.output_folder && !customFolder().trim()) {
        setCustomFolder(res.output_folder)
      }
    } catch (err) {
      props.store.toaster("Preview failed", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setInspecting(false)
    }
  }

  async function handleSubmit(e: Event) {
    e.preventDefault()
    const tag = chosenTag()
    const sources: Array<string | File> =
      activeTab() === "file"
        ? files()
        : magnetText()
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)

    if (sources.length === 0) {
      props.store.toaster("Choose a .torrent file or paste a magnet/URL", { type: "error" })
      return
    }

    const preview = previewFiles()
    if (preview && sources.length === 1 && selectedFileIndices().length === 0) {
      props.store.toaster("Select at least one file to download", { type: "error" })
      return
    }

    setSubmitting(true)
    try {
      const onlyFiles =
        preview && sources.length === 1
          ? computeOnlyFilesParam(preview, selectedFileIndices())
          : undefined
      const initialPeers = sources.length === 1 ? previewSeenPeers() : null

      for (const src of sources) {
        await props.store.addTorrent(src, {
          output_folder: effectiveOutputFolder(),
          paused: startPaused(),
          overwrite: overwrite(),
          only_files: onlyFiles,
          initial_peers: initialPeers,
          tagIds: tag ? [tag.id] : [],
          autoMatchTags: true,
        })
      }
      props.store.setAddDialogOpen(false)
    } catch (err) {
      props.store.toaster("Failed to add torrent", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Dialog
        open={props.store.addDialogOpen()}
        onOpenChange={(open) => props.store.setAddDialogOpen(open)}
      >
        <DialogBackdrop />
        <DialogContent class="shoal-dialog-wide" initialFocus="content">
          <DialogHeader
            title="Add Torrent"
            description="Add .torrent files, magnet links, or URLs."
          />

          <form class="shoal-form-stack" onSubmit={handleSubmit}>
            <Tabs
              value={activeTab()}
              onValueChange={(val) => {
                if (typeof val === "string") setActiveTab(val)
              }}
            >
              <TabsList aria-label="Torrent source type">
                <TabsTab value="file">.torrent File</TabsTab>
                <TabsTab value="magnet">Magnet / URL</TabsTab>
              </TabsList>

              <TabsPanel value="file" class="shoal-source-panel">
                <FileInput
                  class="shoal-full-file-input"
                  multiple
                  accept=".torrent,application/x-bittorrent"
                  value={files()}
                  onValueChange={(next) => {
                    setFiles(next)
                    setPreviewFiles(null)
                    setPreviewSeenPeers(null)
                  }}
                >
                  <FileInputDropzone>
                    <IconDownload width={22} height={22} />
                    <p>Drop .torrent files here</p>
                    <FileInputTrigger>Choose Files…</FileInputTrigger>
                  </FileInputDropzone>
                  <FileInputList aria-label="Selected torrent files">
                    <FileInputItem>
                      {({ file }) => (
                        <>
                          <IconFile width={15} height={15} />
                          <span class="shoal-truncate" title={file.name}>
                            {file.name}
                          </span>
                          <span data-slot="hint" class="tabular">
                            {formatFileSize(file.size)}
                          </span>
                          <FileInputItemRemove aria-label={`Remove ${file.name}`}>
                            <IconClose width={13} height={13} />
                          </FileInputItemRemove>
                        </>
                      )}
                    </FileInputItem>
                  </FileInputList>
                </FileInput>
              </TabsPanel>

              <TabsPanel value="magnet" class="shoal-source-panel">
                <Field>
                  <FieldLabel>Magnet links or .torrent URLs, one per line</FieldLabel>
                  <Textarea
                    rows={5}
                    spellcheck={false}
                    placeholder="magnet:?xt=urn:btih:…"
                    value={magnetText()}
                    onInput={(e) => {
                      setMagnetText(e.currentTarget.value)
                      setPreviewFiles(null)
                      setPreviewSeenPeers(null)
                    }}
                  />
                </Field>
              </TabsPanel>
            </Tabs>

            <Field>
              <FieldLabel>Tag</FieldLabel>
              <Select
                items={tagSelectItems()}
                value={selectedTagId()}
                onValueChange={(val) => {
                  if (typeof val === "string") setSelectedTagId(val)
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <For each={tagSelectItems()}>
                    {(item) => <SelectItem value={item.value}>{item.label}</SelectItem>}
                  </For>
                </SelectContent>
              </Select>
              <Show when={chosenTag()?.autoMoveOnComplete && !downloadDirectToTagFolder()}>
                <FieldDescription>
                  <span class="shoal-move-hint">
                    <IconSparkleMove width={12} height={12} />
                    <span>
                      Moves to <code>{chosenTag()!.targetFolder}</code> when finished.
                    </span>
                  </span>
                </FieldDescription>
              </Show>
            </Field>

            <Show when={chosenTag()}>
              {(tag) => (
                <div class="shoal-inline-switch">
                  <div class="shoal-inline-switch-text">
                    <span class="shoal-inline-switch-title">
                      Download straight into the {tag().name} folder
                    </span>
                    <span class="shoal-inline-switch-desc">Skips the move when it finishes.</span>
                  </div>
                  <Switch
                    aria-label="Download straight into tag folder"
                    checked={downloadDirectToTagFolder()}
                    onCheckedChange={setDownloadDirectToTagFolder}
                  >
                    <SwitchThumb />
                  </Switch>
                </div>
              )}
            </Show>

            <Field>
              <FieldLabel>Download Folder</FieldLabel>
              <div class="shoal-folder-row">
                <Input
                  spellcheck={false}
                  autocomplete="off"
                  placeholder="rqbit's default folder"
                  title={displayedFolder()}
                  disabled={Boolean(chosenTag() && downloadDirectToTagFolder())}
                  value={
                    chosenTag() && downloadDirectToTagFolder()
                      ? chosenTag()!.targetFolder
                      : customFolder()
                  }
                  onInput={(e) => setCustomFolder(e.currentTarget.value)}
                />
                <Button type="button" onClick={() => setFolderPickerOpen(true)}>
                  Browse…
                </Button>
              </div>
              <FieldDescription class="tabular">
                <Show when={folderDisk()} fallback={"\u00a0"}>
                  {(disk) =>
                    `${formatBytes(disk().availableBytes)} free of ${formatBytes(disk().totalBytes)}`
                  }
                </Show>
              </FieldDescription>
              <Show when={folderTooSmall() ? folderDisk() : null}>
                {(disk) => (
                  <div class="shoal-space-warning" role="alert">
                    Not enough free space. Selected files are {formatBytes(selectedBytes())} and
                    this folder has {formatBytes(disk().availableBytes)} free.
                  </div>
                )}
              </Show>
            </Field>

            <div class="shoal-field-pair">
              <div class="shoal-inline-switch">
                <span class="shoal-inline-switch-title">Start paused</span>
                <Switch
                  aria-label="Start paused"
                  checked={startPaused()}
                  onCheckedChange={setStartPaused}
                >
                  <SwitchThumb />
                </Switch>
              </div>
              <div class="shoal-inline-switch">
                <span class="shoal-inline-switch-title">Overwrite files</span>
                <Switch
                  aria-label="Overwrite existing files"
                  checked={overwrite()}
                  onCheckedChange={setOverwrite}
                >
                  <SwitchThumb />
                </Switch>
              </div>
            </div>

            <Show when={previewFiles()}>
              {(list) => (
                <div class="shoal-form-stack" style={{ gap: "0.375rem" }}>
                  <div class="shoal-form-row">
                    <span
                      class="shoal-truncate shoal-section-title"
                      title={previewName() ?? undefined}
                    >
                      {previewName() || "Files"}
                    </span>
                    <span class="shoal-section-desc tabular">
                      {selectedFileIndices().length} of {getNonPaddingFileIndices(list()).length}{" "}
                      files
                    </span>
                  </div>
                  <div style={{ "max-height": "13rem", overflow: "auto" }}>
                    <FileTree
                      files={list()}
                      selectedIndices={selectedFileIndices()}
                      onSelectionChange={setSelectedFileIndices}
                    />
                  </div>
                </div>
              )}
            </Show>

            <div class="shoal-dialog-footer" data-split>
              <Button type="button" disabled={inspecting()} onClick={() => void handleInspect()}>
                {inspecting() ? "Loading…" : "Preview Files"}
              </Button>

              <div class="shoal-dialog-footer-end">
                <DialogClose>Cancel</DialogClose>
                <Button type="submit" data-variant="solid" disabled={submitting()}>
                  {submitting() ? "Adding…" : "Add Torrent"}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <FolderPickerDialog
        open={folderPickerOpen()}
        onOpenChange={setFolderPickerOpen}
        initialPath={displayedFolder()}
        title="Choose download folder"
        onSelect={(path) => {
          setDownloadDirectToTagFolder(false)
          setCustomFolder(path)
        }}
        fetchFolders={(path) => props.store.listFolders(path)}
        createFolder={(parent, name) => props.store.createFolder(parent, name)}
      />
    </>
  )
}
