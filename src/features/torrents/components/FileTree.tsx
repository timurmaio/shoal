import { createMemo, createSignal, For, Show } from "solid-js"
import { Checkbox, CheckboxIndicator } from "@ui-sdk/solid/checkbox"
import { IconExternal, IconFolder } from "../../../shared/components/Icons"
import type { TorrentFile } from "../../../shared/types/rqbit"
import { formatBytes, isMediaFile } from "../../../shared/utils/format"
import {
  buildFileTree,
  collectTreeFileIds,
  collectTreeTotalBytes,
  type FileTreeNode,
} from "../utils/file-tree"

interface FileTreeProps {
  files: TorrentFile[]
  fileProgress?: number[] | null
  selectedIndices: number[]
  onSelectionChange: (nextIndices: number[]) => void
  showProgress?: boolean
  disabled?: boolean
  getStreamUrl?: (fileIdx: number, filename: string) => string | null
}

function ChevronIcon(props: { expanded: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      width={13}
      height={13}
      aria-hidden="true"
      class="transition-transform duration-150 ease-shoal data-[expanded=true]:rotate-90 motion-reduce:transition-none"
      data-expanded={props.expanded ? "true" : "false"}
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}

function FileTreeBranch(props: {
  node: FileTreeNode
  depth: number
  selectedSet: () => Set<number>
  onToggleIds: (ids: number[], checked: boolean) => void
  showProgress: boolean
  disabled: boolean
  getStreamUrl?: (fileIdx: number, filename: string) => string | null
}) {
  const [expanded, setExpanded] = createSignal(props.depth <= 1)

  const allIds = createMemo(() => collectTreeFileIds(props.node))
  const selectedCount = createMemo(() => {
    const set = props.selectedSet()
    let count = 0
    for (const id of allIds()) {
      if (set.has(id)) count++
    }
    return count
  })

  const checkState = () => {
    const total = allIds().length
    const count = selectedCount()
    if (total === 0 || count === 0) return false as const
    if (count === total) return true as const
    return "indeterminate" as const
  }

  const selectedBytes = createMemo(() => collectTreeTotalBytes(props.node, props.selectedSet()))

  return (
    <div>
      <Show when={props.node.name || props.depth === 0}>
        <div
          class="flex items-center gap-[0.45rem] py-[0.45rem] pe-3 ps-2 border-b border-border bg-[color-mix(in_oklab,var(--shoal-sidebar)_65%,var(--shoal-surface))] text-xs"
          style={{ "padding-inline-start": `${Math.min(props.depth, 6) + 0.5}rem` }}
        >
          <button
            type="button"
            class="inline-flex items-center justify-center size-5 border-0 rounded-ui bg-transparent text-muted-foreground cursor-pointer p-0 shrink-0 hover:bg-hover hover:text-foreground"
            aria-label={expanded() ? "Collapse folder" : "Expand folder"}
            onClick={() => setExpanded((e) => !e)}
          >
            <ChevronIcon expanded={expanded()} />
          </button>

          <Checkbox
            aria-label={`Select folder ${props.node.name || "All files"}`}
            disabled={props.disabled}
            checked={checkState()}
            onCheckedChange={(state) => props.onToggleIds(allIds(), state === true)}
          >
            <CheckboxIndicator />
          </Checkbox>

          <IconFolder width={13} height={13} class="text-muted-foreground shrink-0" />

          <span class="font-semibold flex-1 min-w-0 truncate" title={props.node.name || "All files"}>
            {props.node.name || "All files"}
          </span>

          <span class="text-[0.6875rem] text-muted-foreground shrink-0 font-mono tabular-nums">
            {selectedCount()}/{allIds().length} · {formatBytes(selectedBytes())}
          </span>
        </div>
      </Show>

      <Show when={expanded()}>
        <For each={props.node.dirs} keyed={(dir) => dir.name}>
          {(childDir) => (
            <FileTreeBranch
              node={childDir()}
              depth={props.depth + 1}
              selectedSet={props.selectedSet}
              onToggleIds={props.onToggleIds}
              showProgress={props.showProgress}
              disabled={props.disabled}
              getStreamUrl={props.getStreamUrl}
            />
          )}
        </For>

        <For each={props.node.files} keyed={(file) => file.id}>
          {(file) => {
            const isChecked = () => props.selectedSet().has(file().id)
            const filePct = () =>
              file().length > 0 ? Math.min(100, (file().haveBytes / file().length) * 100) : 100
            const streamUrl = () =>
              props.getStreamUrl && isMediaFile(file().name)
                ? props.getStreamUrl(file().id, file().name)
                : null

            return (
              <div
                class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 px-3 py-2 border-b border-border last:border-b-0 text-xs"
                style={{ "padding-inline-start": `${Math.min(props.depth, 6) + 2.5}rem` }}
              >
                <Checkbox
                  aria-label={`Include ${file().name}`}
                  disabled={props.disabled}
                  checked={isChecked()}
                  onCheckedChange={(checked) => props.onToggleIds([file().id], checked === true)}
                >
                  <CheckboxIndicator />
                </Checkbox>

                <div class="min-w-0 flex flex-col gap-1">
                  <span class="truncate font-medium" title={file().fullPath}>
                    {file().name}
                  </span>
                  <div class="flex items-center gap-2 text-[0.6875rem] text-muted-foreground font-mono tabular-nums">
                    <span>{formatBytes(file().length)}</span>
                    <Show when={props.showProgress}>
                      <div class="w-[4.5rem] h-1 rounded-full bg-muted overflow-hidden">
                        <div
                          class={`h-full ${filePct() >= 100 ? "bg-up" : "bg-down"}`}
                          style={{ width: `${filePct()}%` }}
                        />
                      </div>
                      <span class="min-w-[4ch]">{filePct().toFixed(0)}%</span>
                    </Show>
                  </div>
                </div>

                <Show when={streamUrl()}>
                  {(url) => (
                    <a
                      href={url()}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Stream file directly from rqbit"
                      class="inline-flex items-center gap-[0.2rem]"
                    >
                      <span>Stream</span>
                      <IconExternal width={12} height={12} />
                    </a>
                  )}
                </Show>
              </div>
            )
          }}
        </For>
      </Show>
    </div>
  )
}

export function FileTree(props: FileTreeProps) {
  const tree = createMemo(() => buildFileTree(props.files, props.fileProgress))
  const selectedSet = createMemo(() => new Set(props.selectedIndices))

  function handleToggleIds(ids: number[], checked: boolean) {
    const next = new Set(props.selectedIndices)
    for (const id of ids) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    props.onSelectionChange(Array.from(next).sort((a, b) => a - b))
  }

  return (
    <div class="flex flex-col border border-border rounded-ui overflow-hidden">
      <FileTreeBranch
        node={tree()}
        depth={0}
        selectedSet={selectedSet}
        onToggleIds={handleToggleIds}
        showProgress={Boolean(props.showProgress)}
        disabled={Boolean(props.disabled)}
        getStreamUrl={props.getStreamUrl}
      />
    </div>
  )
}
