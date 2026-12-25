import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Dialog, DialogBackdrop, DialogClose, DialogContent } from "@ui-sdk/solid/dialog"
import { Input } from "@ui-sdk/solid/input"
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@ui-sdk/solid/meter"
import type { FolderListResponse } from "../../../shared/api/rqbit-client"
import { DialogHeader } from "../../../shared/components/DialogHeader"
import { IconAlert, IconArrowUp, IconFolder } from "../../../shared/components/Icons"
import { formatBytes } from "../../../shared/utils/format"
import { isInsideFolder } from "../../tags/utils/tag-folders"
import { PlaceChips } from "./PlaceChips"

interface FolderPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialPath: string
  title?: string
  onSelect: (path: string) => void
  fetchFolders: (path?: string) => Promise<FolderListResponse>
  createFolder: (parent: string, name: string) => Promise<{ ok: boolean; path: string }>
}

interface PathCrumb {
  key: string
  label: string
  path: string
  last: boolean
  sep: boolean
}

function diskUsageLevel(usedPercent: number): "ok" | "high" | "critical" {
  if (usedPercent >= 95) return "critical"
  if (usedPercent >= 85) return "high"
  return "ok"
}

function buildCrumbs(fullPath: string): PathCrumb[] {
  const normalized = fullPath.trim().replace(/\\/g, "/") || "/"
  const drive = normalized.match(/^([A-Za-z]:)(?:\/(.*))?$/)
  const rootLabel = drive?.[1] ?? "/"
  const remainder = drive ? (drive[2] ?? "") : normalized
  const segments = remainder.split("/").filter(Boolean)
  const items: Array<{ label: string; path: string }> = [
    { label: rootLabel, path: drive?.[1] ?? "/" },
  ]
  let accumulated = drive?.[1] ?? ""
  for (const segment of segments) {
    accumulated = `${accumulated}/${segment}`
    items.push({ label: segment, path: accumulated })
  }
  return items.map((item, index) => ({
    key: `${item.path}:${index}`,
    label: item.label,
    path: item.path,
    last: index === items.length - 1,
    sep: index > 0 && !(rootLabel === "/" && index === 1),
  }))
}

function invalidFolderName(name: string): boolean {
  return (
    name === "." ||
    name === ".." ||
    name.includes("/") ||
    name.includes("\\") ||
    name.includes("..")
  )
}

export function FolderPickerDialog(props: FolderPickerDialogProps) {
  const [listing, setListing] = createSignal<FolderListResponse | null>(null)
  const [browsingPath, setBrowsingPath] = createSignal(props.initialPath || "/")
  const [newFolderName, setNewFolderName] = createSignal("")
  const [loading, setLoading] = createSignal(false)
  const [creating, setCreating] = createSignal(false)
  const [error, setError] = createSignal("")
  let loadGeneration = 0
  let crumbsEl: HTMLElement | undefined

  const activePath = createMemo(
    () => listing()?.currentPath || browsingPath() || props.initialPath || "/"
  )
  const crumbs = createMemo(() => buildCrumbs(activePath()))
  const directories = createMemo(() => listing()?.directories ?? [])
  const places = createMemo(() => listing()?.places ?? [])
  // Home contains Downloads, so only the deepest match counts as the current place.
  const activePlace = createMemo(() => {
    let best = ""
    for (const place of places()) {
      if (isInsideFolder(activePath(), place.path) && place.path.length > best.length) {
        best = place.path
      }
    }
    return best
  })
  const disk = createMemo(() => listing()?.disk ?? null)

  const diskLabel = () => {
    const info = disk()
    return info
      ? `${formatBytes(info.availableBytes)} free of ${formatBytes(info.totalBytes)}`
      : "—"
  }

  async function loadPath(next?: string) {
    const generation = ++loadGeneration
    const requested = next?.trim()
    if (requested) setBrowsingPath(requested)
    setLoading(true)
    setError("")
    try {
      const result = await props.fetchFolders(requested || undefined)
      if (generation !== loadGeneration) return
      setListing(result)
      setBrowsingPath(result.currentPath)
    } catch (err) {
      if (generation !== loadGeneration) return
      setError(err instanceof Error ? err.message : "Could not list folders")
      const current = listing()?.currentPath
      if (current) setBrowsingPath(current)
    } finally {
      if (generation === loadGeneration) setLoading(false)
    }
  }

  createEffect(
    () => props.open,
    (open) => {
      if (!open) return
      const path = untrack(() => props.initialPath)
      setNewFolderName("")
      void loadPath(path.trim() ? path : undefined)
      return () => {
        loadGeneration += 1
      }
    }
  )

  // Keep the current folder in view when the path is wider than the bar.
  createEffect(
    () => activePath(),
    () => {
      const frame = requestAnimationFrame(() => {
        if (crumbsEl) crumbsEl.scrollLeft = crumbsEl.scrollWidth
      })
      return () => cancelAnimationFrame(frame)
    }
  )

  async function handleCreate(event: Event) {
    event.preventDefault()
    const parent = listing()?.currentPath
    const name = newFolderName().trim()
    if (!parent || !name) return
    if (invalidFolderName(name)) {
      setError("Folder name cannot contain / or ..")
      return
    }
    setCreating(true)
    setError("")
    try {
      const created = await props.createFolder(parent, name)
      if (!created.ok || !created.path) {
        setError("Could not create folder")
        return
      }
      setNewFolderName("")
      await loadPath(created.path)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create folder")
    } finally {
      setCreating(false)
    }
  }

  function selectCurrent() {
    const current = listing()?.currentPath
    if (!current) return
    props.onSelect(current)
    props.onOpenChange(false)
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        props.onOpenChange(open)
      }}
    >
      <DialogBackdrop />
      <DialogContent class="w-[min(36rem,calc(100%-2rem))]" initialFocus="content">
        <DialogHeader
          title={props.title ?? "Choose Folder"}
          description="Folders on the computer running Shoal."
        />

        <PlaceChips
          places={places()}
          activePath={activePlace()}
          onPick={(path) => void loadPath(path)}
        />

        <div class="flex items-center gap-2 min-w-0 p-1.5 border border-border rounded-ui bg-surface">
          <Button
            type="button"
            class="shrink-0 min-w-9 px-2 font-mono"
            aria-label="Up one folder"
            disabled={!listing()?.parentPath || loading()}
            onClick={() => {
              const parent = listing()?.parentPath
              if (parent) void loadPath(parent)
            }}
          >
            <IconArrowUp width={14} height={14} />
          </Button>
          <nav
            ref={(el: HTMLElement) => (crumbsEl = el)}
            class="flex items-center gap-0.5 min-w-0 overflow-x-auto [scrollbar-width:none] whitespace-nowrap font-mono text-xs"
            aria-label="Current path"
            title={activePath()}
          >
            <For each={crumbs()}>
              {(crumb) => (
                <span class="inline-flex items-center shrink-0">
                  <Show when={crumb.sep}>
                    <span class="mx-0.5 text-muted-foreground" aria-hidden="true">
                      /
                    </span>
                  </Show>
                  <Show
                    when={!crumb.last}
                    fallback={
                      <span class="border-0 rounded-[calc(var(--ui-radius)-0.125rem)] bg-transparent text-foreground font-semibold px-1 py-0.5 cursor-default">
                        {crumb.label}
                      </span>
                    }
                  >
                    <button
                      type="button"
                      class="border-0 rounded-[calc(var(--ui-radius)-0.125rem)] bg-transparent text-muted-foreground px-1 py-0.5 cursor-pointer hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[1px]"
                      onClick={() => void loadPath(crumb.path)}
                    >
                      {crumb.label}
                    </button>
                  </Show>
                </span>
              )}
            </For>
          </nav>
        </div>

        {/* Waits a moment, so a fast folder never flickers. */}
        <div
          class="flex flex-col h-[min(15rem,36dvh)] overflow-y-auto overscroll-contain border border-border rounded-ui bg-surface transition-opacity duration-150 ease-shoal data-[loading=true]:opacity-60 data-[loading=true]:delay-150"
          data-loading={loading() ? "true" : "false"}
          aria-busy={loading() ? "true" : "false"}
        >
          <Show
            when={directories().length > 0}
            fallback={
              <p class="m-0 px-3 py-3.5 text-xs text-muted-foreground">
                {loading() ? "Loading folders…" : "No subfolders"}
              </p>
            }
          >
            <For each={directories()}>
              {(dir) => (
                <button
                  type="button"
                  class="shrink-0 flex items-center gap-2 w-full px-3 py-2 max-[860px]:min-h-11 border-0 border-b border-border last:border-b-0 bg-transparent text-foreground text-left cursor-pointer hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[1px] [&_svg]:shrink-0 [&_svg]:text-down"
                  title={dir.name}
                  onClick={() => void loadPath(dir.path)}
                >
                  <IconFolder width={15} height={15} />
                  <span class="min-w-0 truncate">{dir.name}</span>
                </button>
              )}
            </For>
          </Show>
        </div>

        <form class="flex items-center gap-2" onSubmit={(event) => void handleCreate(event)}>
          <Input
            class="flex-1 min-w-0"
            aria-label="New folder name"
            placeholder="New folder name"
            autocomplete="off"
            spellcheck={false}
            value={newFolderName()}
            onInput={(event) => setNewFolderName(event.currentTarget.value)}
          />
          <Button
            type="submit"
            disabled={creating() || loading() || !listing() || !newFolderName().trim()}
          >
            {creating() ? "Creating…" : "Create"}
          </Button>
        </form>

        <Show when={error()}>
          <p class="m-0 p-0 text-xs text-destructive [overflow-wrap:anywhere]" role="alert">
            {error()}
          </p>
        </Show>

        <Show
          when={disk()?.mounted === false ? disk() : null}
          fallback={
            <div
              class="flex flex-col gap-1.5 [&_[data-slot=meter]]:min-w-0 [&_[data-slot=meter-value]]:text-muted-foreground [&_[data-slot=meter-value]]:tabular-nums"
              data-usage={diskUsageLevel(disk()?.usedPercent ?? 0)}
            >
              <Meter
                min={0}
                max={100}
                value={disk()?.usedPercent ?? 0}
                getValueLabel={(value) => `${diskLabel()}, ${Math.round(value)}% used`}
              >
                <MeterLabel>Disk</MeterLabel>
                <MeterValue>{diskLabel()}</MeterValue>
                <MeterTrack>
                  <MeterIndicator />
                </MeterTrack>
              </Meter>
            </div>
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
                is disconnected (
                <span class="font-mono text-[0.6875rem]">
                  {info().mountRoot || info().path}
                </span>
                ).
              </span>
            </div>
          )}
        </Show>

        <div class="flex items-center justify-end gap-2 pt-1 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&>[data-slot=dialog-close]]:flex-auto max-[640px]:[&_[data-slot=button]]:h-11 max-[640px]:[&_[data-slot=dialog-close]]:h-11">
          <DialogClose>Cancel</DialogClose>
          <Button
            type="button"
            data-variant="solid"
            disabled={!listing() || loading()}
            onClick={selectCurrent}
          >
            Select Folder
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
