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
import { IconAlert } from "../../../shared/components/Icons"
import type { SeedLimitAction } from "../../../shared/types/shoal"
import { formatBytes, normalizeFolderPath } from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { tagsLeftBehind } from "../../tags/utils/tag-folders"
import {
  hoursInputToMinutes,
  minutesToHoursInput,
  parseOptionalLimit,
} from "../../torrents/utils/seed-limits"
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
      <form class="flex flex-col gap-3.5" onSubmit={(e) => void handleSave(e)}>
        <Field>
          <FieldLabel>Download Folder</FieldLabel>
          <div class="flex items-center gap-2 [&_[data-slot=input]]:flex-1 [&_[data-slot=input]]:min-w-0 max-[640px]:[&_[data-slot=input]]:h-11 max-[640px]:[&_[data-slot=button]]:h-11">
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
          <Show
            when={disk()?.mounted === false ? disk() : null}
            fallback={
              <FieldDescription class="tabular-nums">
                <Show when={disk()} fallback="New torrents are saved here.">
                  {(info) =>
                    `${formatBytes(info().availableBytes)} free of ${formatBytes(info().totalBytes)}`
                  }
                </Show>
              </FieldDescription>
            }
          >
            {(info) => (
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
                    "{info().driveName || "External drive"}"
                  </strong>{" "}
                  is currently disconnected (
                  <span class="font-mono text-[0.6875rem]">
                    {info().mountRoot || info().path}
                  </span>
                  ).
                </span>
              </div>
            )}
          </Show>
        </Field>

        <PlaceChips places={places()} onPick={browse} />

        <Show when={affectedTags().length > 0}>
          <div class="flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface [&>[data-slot=switch]]:shrink-0">
            <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
              <span class="font-medium text-[0.8125rem]">Move tag folders too</span>
              <span class="text-xs text-muted-foreground">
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
          <p class="m-0 px-3 py-2 rounded-ui bg-muted text-muted-foreground text-xs leading-[1.45]">
            Saving restarts rqbit for a few seconds. Torrents you already have stay where they are
            unless a tag moves them.
          </p>
        </Show>

        <hr class="my-0.5" />

        <div class="flex flex-col gap-2.5">
          <div class="flex flex-col gap-0.5">
            <span class="text-[0.8125rem] font-semibold">Seed limits</span>
            <span class="text-xs leading-[1.45] text-muted-foreground">
              Used when none of a torrent's tags set their own limit.
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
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

        <div
          class="sticky bottom-0 z-[1] -mx-6 mt-auto px-6 py-3 border-t border-border bg-background flex items-center justify-end gap-2 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&>[data-slot=dialog-close]]:flex-auto max-[640px]:[&_[data-slot=button]]:h-11 max-[640px]:[&_[data-slot=dialog-close]]:h-11"
          data-sticky=""
        >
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
