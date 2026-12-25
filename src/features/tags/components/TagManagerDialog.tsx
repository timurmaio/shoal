import { createEffect, createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Dialog, DialogBackdrop, DialogContent } from "@ui-sdk/solid/dialog"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs"
import { DialogHeader } from "../../../shared/components/DialogHeader"
import { IconEdit, IconPlus, IconSparkleMove, IconTrash } from "../../../shared/components/Icons"
import type { SeedLimitAction } from "../../../shared/types/shoal"
import { formatRelativeTime, normalizeFolderPath } from "../../../shared/utils/format"
import { NEW_TAG_ID, TAG_COLOR_SWATCHES, type ShoalStore } from "../../../state/store"
import { FolderPickerDialog } from "../../settings/components/FolderPickerDialog"
import {
  formatSeedDuration,
  hoursInputToMinutes,
  minutesToHoursInput,
  parseOptionalLimit,
} from "../../torrents/utils/seed-limits"

interface TagManagerDialogProps {
  store: ShoalStore
}

export function TagManagerDialog(props: TagManagerDialogProps) {
  const [view, setView] = createSignal<"list" | "form">("list")
  const [editId, setEditId] = createSignal<string | null>(null)
  const [name, setName] = createSignal("")
  const [color, setColor] = createSignal<string>(TAG_COLOR_SWATCHES[0])
  const [targetFolder, setTargetFolder] = createSignal("")
  const [autoMove, setAutoMove] = createSignal(true)
  const [matchPattern, setMatchPattern] = createSignal("")
  const [maxRatio, setMaxRatio] = createSignal("")
  const [maxSeedHours, setMaxSeedHours] = createSignal("")
  const [seedLimitAction, setSeedLimitAction] = createSignal<SeedLimitAction>("pause")
  const [folderPickerOpen, setFolderPickerOpen] = createSignal(false)

  function resetForm() {
    setEditId(null)
    setName("")
    setColor(TAG_COLOR_SWATCHES[0])
    setTargetFolder(`${normalizeFolderPath(props.store.settings().defaultDownloadFolder)}/`)
    setAutoMove(true)
    setMatchPattern("")
    setMaxRatio("")
    setMaxSeedHours("")
    setSeedLimitAction("pause")
  }

  function loadTagForEdit(tagId: string) {
    const found = props.store.tags().find((t) => t.id === tagId)
    if (!found) {
      resetForm()
      return
    }
    setEditId(found.id)
    setName(found.name)
    setColor(found.color)
    setTargetFolder(found.targetFolder)
    setAutoMove(found.autoMoveOnComplete)
    setMatchPattern(found.matchPattern)
    setMaxRatio(found.maxRatio != null && found.maxRatio > 0 ? String(found.maxRatio) : "")
    setMaxSeedHours(minutesToHoursInput(found.maxSeedMinutes))
    setSeedLimitAction(found.seedLimitAction ?? "pause")
  }

  createEffect(
    () => ({
      open: props.store.tagManagerOpen(),
      targetId: props.store.editingTagId(),
    }),
    ({ open, targetId }) => {
      if (open) {
        if (targetId && targetId !== NEW_TAG_ID) loadTagForEdit(targetId)
        else resetForm()
        setView(targetId ? "form" : "list")
      }
    }
  )

  function openForm(tagId: string | null) {
    if (tagId) loadTagForEdit(tagId)
    else resetForm()
    setView("form")
  }

  function handleSave(e: Event) {
    e.preventDefault()
    if (!name().trim() || !targetFolder().trim()) return
    props.store.saveTag({
      id: editId() || undefined,
      name: name().trim(),
      color: color(),
      targetFolder: targetFolder().trim(),
      autoMoveOnComplete: autoMove(),
      matchPattern: matchPattern().trim(),
      maxRatio: parseOptionalLimit(maxRatio()),
      maxSeedMinutes: hoursInputToMinutes(maxSeedHours()),
      seedLimitAction: seedLimitAction(),
    })
    resetForm()
    setView("list")
  }

  return (
    <>
      <Dialog
        open={props.store.tagManagerOpen()}
        onOpenChange={(open) => props.store.setTagManagerOpen(open)}
      >
        <DialogBackdrop />
        <DialogContent class="w-[min(36rem,calc(100%-2rem))]" initialFocus="content">
          <DialogHeader
            title={view() === "list" ? "Tags" : editId() ? "Edit Tag" : "New Tag"}
            description="A tag groups torrents and can move them to its folder when they finish."
          />

          <Show when={view() === "form"}>
            <form class="flex flex-col gap-3.5" onSubmit={handleSave}>
              <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] max-[640px]:grid-cols-[minmax(0,1fr)] gap-2.5">
                <Field>
                  <FieldLabel>Name</FieldLabel>
                  <Input
                    required
                    placeholder="e.g. Movies"
                    value={name()}
                    onInput={(e) => setName(e.currentTarget.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>Folder</FieldLabel>
                  <div class="flex items-center gap-2 [&_[data-slot=input]]:flex-1 [&_[data-slot=input]]:min-w-0 max-[640px]:[&_[data-slot=input]]:h-11 max-[640px]:[&_[data-slot=button]]:h-11">
                    <Input
                      required
                      spellcheck={false}
                      autocomplete="off"
                      title={targetFolder()}
                      value={targetFolder()}
                      onInput={(e) => setTargetFolder(e.currentTarget.value)}
                    />
                    <Button type="button" onClick={() => setFolderPickerOpen(true)}>
                      Browse…
                    </Button>
                  </div>
                </Field>
              </div>

              <Field>
                <FieldLabel>Color</FieldLabel>
                <div class="flex items-center gap-2 max-[860px]:gap-3 flex-wrap">
                  <For each={TAG_COLOR_SWATCHES}>
                    {(swatch) => (
                      <button
                        type="button"
                        class="size-6 max-[860px]:size-8 rounded-full border-2 border-transparent cursor-pointer p-0 transition-[scale] duration-150 ease-shoal hover:scale-110 motion-reduce:transition-[background-color,border-color] motion-reduce:scale-none data-[selected=true]:border-foreground data-[selected=true]:shadow-[0_0_0_2px_var(--ui-background)_inset]"
                        style={{ background: swatch }}
                        data-selected={color() === swatch ? "true" : "false"}
                        aria-pressed={color() === swatch ? "true" : "false"}
                        aria-label={`Select color ${swatch}`}
                        onClick={() => setColor(swatch)}
                      />
                    )}
                  </For>
                </div>
              </Field>

              <Field>
                <FieldLabel>Auto-tag new torrents</FieldLabel>
                <Input
                  placeholder="2160p|1080p|remux|flac"
                  value={matchPattern()}
                  onInput={(e) => setMatchPattern(e.currentTarget.value)}
                />
                <FieldDescription>
                  Optional. Words or a regular expression to look for in the torrent name.
                </FieldDescription>
              </Field>

              <div class="flex flex-col gap-2.5">
                <span class="text-[0.8125rem] font-semibold">Seed limits</span>
                <div class="grid grid-cols-2 gap-2.5">
                  <Field>
                    <FieldLabel>Max Ratio</FieldLabel>
                    <Input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="No limit"
                      value={maxRatio()}
                      onInput={(e) => setMaxRatio(e.currentTarget.value)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Max Seed Time (hours)</FieldLabel>
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder="No limit"
                      value={maxSeedHours()}
                      onInput={(e) => setMaxSeedHours(e.currentTarget.value)}
                    />
                  </Field>
                </div>
                <Field>
                  <FieldLabel>When reached</FieldLabel>
                  <SegmentedControl
                    value={seedLimitAction()}
                    onValueChange={(val) => {
                      if (val === "pause" || val === "forget") setSeedLimitAction(val)
                    }}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="pause">Pause</SegmentedControlItem>
                    <SegmentedControlItem value="forget">Remove (Keep Files)</SegmentedControlItem>
                  </SegmentedControl>
                  <FieldDescription>
                    Leave both empty to use the limits from Settings.
                  </FieldDescription>
                </Field>
              </div>

              <div class="flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface [&>[data-slot=switch]]:shrink-0">
                <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                  <span class="font-medium text-[0.8125rem]">Move when finished</span>
                  <span class="text-xs text-muted-foreground">
                    Move files to this folder when the download finishes.
                  </span>
                </div>
                <Switch
                  aria-label="Move when finished"
                  checked={autoMove()}
                  onCheckedChange={setAutoMove}
                >
                  <SwitchThumb />
                </Switch>
              </div>

              <div
                class="sticky bottom-0 z-[1] -mx-6 px-6 py-3 border-t border-border bg-background flex items-center justify-end gap-2 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&_[data-slot=button]]:h-11"
                data-sticky=""
              >
                <Button type="button" onClick={() => setView("list")}>
                  Cancel
                </Button>
                <Button type="submit" data-variant="solid">
                  {editId() ? "Save Tag" : "Create Tag"}
                </Button>
              </div>
            </form>
          </Show>

          <Show when={view() === "list"}>
            <Tabs defaultValue="rules">
              <TabsList aria-label="Tag sections">
                <TabsTab value="rules">Tags ({props.store.tags().length})</TabsTab>
                <TabsTab value="history">Move History ({props.store.moveHistory().length})</TabsTab>
              </TabsList>

              <TabsPanel value="rules">
                <div class="flex flex-col gap-3.5">
                  <Show
                    when={props.store.tags().length > 0}
                    fallback={
                      <div class="m-auto max-w-md px-6 py-10 text-center flex flex-col items-center gap-3">
                        <p class="m-0 text-muted-foreground text-[0.8125rem]">
                          No tags yet. Create one to sort finished torrents into folders.
                        </p>
                      </div>
                    }
                  >
                    <div class="flex flex-col gap-2 max-h-[min(24rem,50dvh)] overflow-y-auto overscroll-contain">
                      <For each={props.store.tags()}>
                        {(tag) => (
                          <div class="shrink-0 flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface">
                            <div class="flex flex-col gap-[0.1875rem] min-w-0">
                              <div class="flex items-center gap-2 min-w-0">
                                <span
                                  class="size-[0.5625rem] rounded-full shrink-0"
                                  style={{ background: tag.color }}
                                />
                                <span
                                  class="min-w-0 truncate text-[0.8125rem] font-semibold"
                                  title={tag.name}
                                >
                                  {tag.name}
                                </span>
                                <Show
                                  when={
                                    tag.maxRatio != null && tag.maxRatio > 0 ? tag.maxRatio : null
                                  }
                                >
                                  {(ratio) => (
                                    <span
                                      class="inline-flex items-center px-[0.4rem] py-[0.0625rem] rounded-ui font-mono text-[0.6875rem] text-muted-foreground bg-muted border border-border whitespace-nowrap shrink-0 max-w-40 truncate"
                                      title="Max share ratio"
                                    >
                                      {ratio().toFixed(2)}×
                                    </span>
                                  )}
                                </Show>
                                <Show
                                  when={
                                    tag.maxSeedMinutes != null && tag.maxSeedMinutes > 0
                                      ? tag.maxSeedMinutes
                                      : null
                                  }
                                >
                                  {(minutes) => (
                                    <span
                                      class="inline-flex items-center px-[0.4rem] py-[0.0625rem] rounded-ui font-mono text-[0.6875rem] text-muted-foreground bg-muted border border-border whitespace-nowrap shrink-0 max-w-40 truncate"
                                      title="Max seed time"
                                    >
                                      {formatSeedDuration(minutes())}
                                    </span>
                                  )}
                                </Show>
                              </div>
                              <span
                                class="inline-flex items-center gap-[0.3rem] min-w-0 max-w-full font-mono text-[0.6875rem] text-muted-foreground"
                                title={tag.targetFolder}
                              >
                                <Show when={tag.autoMoveOnComplete}>
                                  <span
                                    role="img"
                                    class="inline-flex items-center shrink-0 text-move"
                                    title="Moves here when finished"
                                    aria-label="Moves here when finished"
                                  >
                                    <IconSparkleMove width={11} height={11} />
                                  </span>
                                </Show>
                                <span class="min-w-0 truncate">{tag.targetFolder}</span>
                              </span>
                            </div>
                            <div class="inline-flex gap-1 shrink-0">
                              <Button
                                type="button"
                                aria-label={`Edit ${tag.name}`}
                                onClick={() => openForm(tag.id)}
                              >
                                <IconEdit width={13} height={13} />
                              </Button>
                              <Button
                                type="button"
                                class="hover:border-[color-mix(in_oklab,var(--ui-destructive)_40%,var(--ui-border))] hover:text-destructive"
                                aria-label={`Delete ${tag.name}`}
                                onClick={() => props.store.deleteTag(tag.id)}
                              >
                                <IconTrash width={13} height={13} />
                              </Button>
                            </div>
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>
                  <div class="flex items-center justify-end gap-2 pt-1 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&_[data-slot=button]]:h-11">
                    <Button type="button" data-variant="solid" onClick={() => openForm(null)}>
                      <IconPlus width={14} height={14} />
                      <span>New Tag</span>
                    </Button>
                  </div>
                </div>
              </TabsPanel>

              <TabsPanel value="history">
                <Show
                  when={props.store.moveHistory().length > 0}
                  fallback={
                    <div class="m-auto max-w-md px-6 py-10 text-center flex flex-col items-center gap-3">
                      <p class="m-0 text-muted-foreground text-[0.8125rem]">No moves yet.</p>
                    </div>
                  }
                >
                  <div class="flex flex-col gap-2 max-h-[min(24rem,50dvh)] overflow-y-auto overscroll-contain">
                    <For each={props.store.moveHistory()}>
                      {(ev) => (
                        <div class="shrink-0 flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface">
                          <div class="flex flex-col gap-[0.1875rem] min-w-0">
                            <span
                              class="min-w-0 truncate text-[0.8125rem] font-semibold"
                              title={ev.torrentName}
                            >
                              {ev.torrentName}
                            </span>
                            <span
                              class="inline-flex items-center gap-[0.3rem] min-w-0 max-w-full font-mono text-[0.6875rem] text-muted-foreground"
                              title={`${ev.fromFolder} → ${ev.toFolder}`}
                            >
                              <span class="min-w-0 truncate">→ {ev.toFolder}</span>
                            </span>
                            <Show when={ev.message}>
                              <span class="text-xs text-destructive [overflow-wrap:anywhere]">
                                {ev.message}
                              </span>
                            </Show>
                          </div>
                          <div class="flex flex-col items-end gap-[0.2rem] shrink-0">
                            <span
                              class="inline-flex items-center px-[0.4rem] py-[0.0625rem] rounded-ui font-mono text-[0.6875rem] text-muted-foreground bg-muted border border-border whitespace-nowrap shrink-0 max-w-40 truncate"
                              title={ev.tagName}
                            >
                              {ev.reason === "auto-tag" ? ev.tagName || "Auto" : "Manual"}
                            </span>
                            <span class="font-mono tabular-nums text-[0.6875rem] text-muted-foreground">
                              {formatRelativeTime(ev.timestamp)}
                            </span>
                          </div>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </TabsPanel>
            </Tabs>
          </Show>
        </DialogContent>
      </Dialog>
      <FolderPickerDialog
        open={folderPickerOpen()}
        onOpenChange={setFolderPickerOpen}
        initialPath={targetFolder() || props.store.settings().defaultDownloadFolder}
        title="Choose tag folder"
        onSelect={setTargetFolder}
        fetchFolders={(path) => props.store.listFolders(path)}
        createFolder={(parent, name) => props.store.createFolder(parent, name)}
      />
    </>
  )
}
