import { createEffect, createMemo, createSignal, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { DialogClose } from "@ui-sdk/solid/dialog"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import type { DiskUsageInfo, FolderPlace } from "../../../shared/api/rqbit-client"
import type { SeedLimitAction } from "../../../shared/types/shoal"
import { formatBytes, normalizeFolderPath } from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { tagsLeftBehind } from "../../tags/utils/tag-folders"
import { hoursInputToMinutes, minutesToHoursInput, parseOptionalLimit } from "../../torrents/utils/seed-limits"
import { FolderPickerDialog } from "./FolderPickerDialog"
import { PlaceChips } from "./PlaceChips"

interface DownloadSettingsSectionProps {
  open: boolean
  store: ShoalStore
  onSaved: () => void
}

export function DownloadSettingsSection(props: DownloadSettingsSectionProps) {
  const [folder, setFolder] = createSignal("")
  const [moveTags, setMoveTags] = createSignal(true)
  const [places, setPlaces] = createSignal<FolderPlace[]>([])
  const [disk, setDisk] = createSignal<DiskUsageInfo | null>(null)
  const [pickerOpen, setPickerOpen] = createSignal(false)
  const [pickerStart, setPickerStart] = createSignal("")
  const [maxRatio, setMaxRatio] = createSignal("")
  const [maxSeedHours, setMaxSeedHours] = createSignal("")
  const [seedLimitAction, setSeedLimitAction] = createSignal<SeedLimitAction>("pause")
  const [saving, setSaving] = createSignal(false)

  createEffect(
    () => props.open,
    (open) => {
      if (!open) return
      const current = props.store.settings()
      setFolder(current.defaultDownloadFolder)
      setMoveTags(true)
      setMaxRatio(
        current.globalMaxRatio != null && current.globalMaxRatio > 0
          ? String(current.globalMaxRatio)
          : ""
      )
      setMaxSeedHours(minutesToHoursInput(current.globalMaxSeedMinutes))
      setSeedLimitAction(current.globalSeedLimitAction)

      let cancelled = false
      void props.store.listFolders(current.defaultDownloadFolder).then(
        (listing) => {
          if (!cancelled) setPlaces(listing.places ?? [])
        },
        () => {
          if (!cancelled) setPlaces([])
        }
      )
      return () => {
        cancelled = true
      }
    }
  )

  createEffect(
    () => (props.open ? folder().trim() : ""),
    (target) => {
      if (!target) {
        setDisk(null)
        return
      }
      let cancelled = false
      const timer = window.setTimeout(() => {
        void props.store.getDiskUsage(target).then(
          (usage) => {
            if (!cancelled) setDisk(usage)
          },
          () => {
            if (!cancelled) setDisk(null)
          }
        )
      }, 200)
      return () => {
        cancelled = true
        window.clearTimeout(timer)
      }
    }
  )

  const savedFolder = () => props.store.settings().defaultDownloadFolder
  const folderChanged = () =>
    folder().trim() !== "" && normalizeFolderPath(folder()) !== normalizeFolderPath(savedFolder())
  const affectedTags = createMemo(() =>
    folderChanged() ? tagsLeftBehind(props.store.tags(), savedFolder(), folder()) : []
  )
  const willRestart = () => folderChanged() && props.store.managedEngine()

  function browse(from: string) {
    setPickerStart(from)
    setPickerOpen(true)
  }

  async function handleSave(e: Event) {
    e.preventDefault()
    setSaving(true)
    try {
      const { restarted } = await props.store.saveDownloadFolder(folder(), {
        moveTags: moveTags() && affectedTags().length > 0,
      })
      props.store.updateSettings({
        globalMaxRatio: parseOptionalLimit(maxRatio()),
        globalMaxSeedMinutes: hoursInputToMinutes(maxSeedHours()),
        globalSeedLimitAction: seedLimitAction(),
      })
      props.store.toaster("Download settings saved", {
        description: restarted
          ? `rqbit restarted. New torrents go to ${savedFolder()}`
          : `New torrents go to ${savedFolder()}`,
      })
      if (restarted) void props.store.refreshNow()
      props.onSaved()
    } catch (err) {
      props.store.toaster("Could not save download settings", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <form class="shoal-form-stack" onSubmit={(e) => void handleSave(e)}>
        <Field>
          <FieldLabel>Download Folder</FieldLabel>
          <div class="shoal-folder-row">
            <Input
              required
              spellcheck={false}
              autocomplete="off"
              placeholder="/Volumes/Drive/Downloads"
              title={folder()}
              value={folder()}
              onInput={(e) => setFolder(e.currentTarget.value)}
            />
            <Button type="button" onClick={() => browse(folder())}>
              Browse…
            </Button>
          </div>
          <FieldDescription class="tabular">
            <Show when={disk()} fallback="New torrents are saved here.">
              {(info) =>
                `${formatBytes(info().availableBytes)} free of ${formatBytes(info().totalBytes)}`
              }
            </Show>
          </FieldDescription>
        </Field>

        <PlaceChips places={places()} onPick={browse} />

        <Show when={affectedTags().length > 0}>
          <div class="shoal-inline-switch">
            <div class="shoal-inline-switch-text">
              <span class="shoal-inline-switch-title">Move tag folders too</span>
              <span class="shoal-inline-switch-desc">
                {affectedTags()
                  .map((tag) => tag.name)
                  .join(", ")}{" "}
                still point inside the old folder. Turn this on to re-create them in the new one.
                Finished torrents with an auto-move tag will be moved there.
              </span>
            </div>
            <Switch
              aria-label="Move tag folders too"
              checked={moveTags()}
              onCheckedChange={setMoveTags}
            >
              <SwitchThumb />
            </Switch>
          </div>
        </Show>

        <Show when={willRestart()}>
          <p class="shoal-note">
            Saving restarts rqbit for a few seconds. Torrents you already have stay where they are
            unless a tag moves them.
          </p>
        </Show>

        <hr class="shoal-divider" />

        <div class="shoal-form-stack" style={{ gap: "0.625rem" }}>
          <div class="shoal-section-heading">
            <span class="shoal-section-title">Seed limits</span>
            <span class="shoal-section-desc">
              Used when none of a torrent's tags set their own limit.
            </span>
          </div>
          <div class="shoal-field-pair">
            <Field>
              <FieldLabel>Max Ratio</FieldLabel>
              <Input
                type="number"
                inputmode="decimal"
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
                inputmode="decimal"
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
          </Field>
        </div>

        <div class="shoal-dialog-footer" data-sticky>
          <DialogClose>Cancel</DialogClose>
          <Button type="submit" data-variant="solid" disabled={saving()}>
            {saving() ? "Saving…" : willRestart() ? "Save & Restart rqbit" : "Save"}
          </Button>
        </div>
      </form>

      <FolderPickerDialog
        open={pickerOpen()}
        onOpenChange={setPickerOpen}
        initialPath={pickerStart()}
        title="Choose download folder"
        onSelect={setFolder}
        fetchFolders={(path) => props.store.listFolders(path)}
        createFolder={(parent, name) => props.store.createFolder(parent, name)}
      />
    </>
  )
}
