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
        <DialogContent class="shoal-dialog-wide" initialFocus="content">
          <DialogHeader
            title={view() === "list" ? "Tags" : editId() ? "Edit Tag" : "New Tag"}
            description="A tag groups torrents and can move them to its folder when they finish."
          />

          <Show when={view() === "form"}>
            <form class="shoal-form-stack" onSubmit={handleSave}>
              <div class="shoal-field-pair" data-wide-end>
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
                  <div class="shoal-folder-row">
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
                <div class="shoal-swatch-grid">
                  <For each={TAG_COLOR_SWATCHES}>
                    {(swatch) => (
                      <button
                        type="button"
                        class="shoal-swatch"
                        style={{ background: swatch }}
                        data-selected={color() === swatch ? "true" : "false"}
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

              <div class="shoal-form-stack" style={{ gap: "0.625rem" }}>
                <span class="shoal-section-title">Seed limits</span>
                <div class="shoal-field-pair">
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

              <div class="shoal-inline-switch">
                <div class="shoal-inline-switch-text">
                  <span class="shoal-inline-switch-title">Move when finished</span>
                  <span class="shoal-inline-switch-desc">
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

              <div class="shoal-dialog-footer" data-sticky>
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
                <div class="shoal-form-stack">
                  <Show
                    when={props.store.tags().length > 0}
                    fallback={
                      <div class="shoal-empty">
                        <p>No tags yet. Create one to sort finished torrents into folders.</p>
                      </div>
                    }
                  >
                    <div class="shoal-tag-manager-list">
                      <For each={props.store.tags()}>
                        {(tag) => (
                          <div class="shoal-tag-manager-item">
                            <div class="shoal-stack-min">
                              <div class="shoal-tag-manager-title">
                                <span class="shoal-tag-dot" style={{ background: tag.color }} />
                                <span class="shoal-truncate shoal-section-title" title={tag.name}>
                                  {tag.name}
                                </span>
                                <Show
                                  when={
                                    tag.maxRatio != null && tag.maxRatio > 0 ? tag.maxRatio : null
                                  }
                                >
                                  {(ratio) => (
                                    <span class="shoal-limit-chip" title="Max share ratio">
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
                                    <span class="shoal-limit-chip" title="Max seed time">
                                      {formatSeedDuration(minutes())}
                                    </span>
                                  )}
                                </Show>
                              </div>
                              <span class="shoal-path" title={tag.targetFolder}>
                                <Show when={tag.autoMoveOnComplete}>
                                  <IconSparkleMove
                                    width={11}
                                    height={11}
                                    aria-label="Moves here when finished"
                                  />
                                </Show>
                                <span>{tag.targetFolder}</span>
                              </span>
                            </div>
                            <div class="shoal-row-actions">
                              <Button
                                type="button"
                                aria-label={`Edit ${tag.name}`}
                                onClick={() => openForm(tag.id)}
                              >
                                <IconEdit width={13} height={13} />
                              </Button>
                              <Button
                                type="button"
                                class="shoal-danger-btn"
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
                  <div class="shoal-dialog-footer">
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
                    <div class="shoal-empty">
                      <p>No moves yet.</p>
                    </div>
                  }
                >
                  <div class="shoal-tag-manager-list">
                    <For each={props.store.moveHistory()}>
                      {(ev) => (
                        <div class="shoal-tag-manager-item">
                          <div class="shoal-stack-min">
                            <span class="shoal-truncate shoal-section-title" title={ev.torrentName}>
                              {ev.torrentName}
                            </span>
                            <span class="shoal-path" title={`${ev.fromFolder} → ${ev.toFolder}`}>
                              <span>→ {ev.toFolder}</span>
                            </span>
                            <Show when={ev.message}>
                              <span class="shoal-error-text">{ev.message}</span>
                            </Show>
                          </div>
                          <div class="shoal-history-end">
                            <span class="shoal-limit-chip" title={ev.tagName}>
                              {ev.reason === "auto-tag" ? ev.tagName || "Auto" : "Manual"}
                            </span>
                            <span
                              class="mono"
                              style={{
                                "font-size": "0.6875rem",
                                color: "var(--ui-muted-foreground)",
                              }}
                            >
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
