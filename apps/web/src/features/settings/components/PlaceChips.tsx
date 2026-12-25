import { For, Show } from "solid-js"
import type { FolderPlace } from "../../../shared/api/rqbit-client"
import { IconDrive, IconFolder } from "../../../shared/components/Icons"
import { placeLabel } from "../../tags/utils/tag-folders"

interface PlaceChipsProps {
  places: FolderPlace[]
  activePath?: string
  onPick: (path: string) => void
}

export function PlaceChips(props: PlaceChipsProps) {
  return (
    <Show when={props.places.length > 0}>
      <div class="flex flex-wrap gap-1.5" role="group" aria-label="Drives and folders">
        <For each={props.places}>
          {(place) => (
            <button
              type="button"
              class="inline-flex items-center gap-1.5 min-w-0 max-w-56 h-7 max-[860px]:h-9 px-2.5 border border-border rounded-full bg-surface text-foreground text-xs font-medium cursor-pointer transition-[background-color,border-color,color] duration-150 ease-shoal hover:bg-hover data-[active=true]:bg-selected data-[active=true]:border-[color-mix(in_oklab,var(--ui-primary)_45%,var(--ui-border))] data-[active=true]:text-primary focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[1px] [&_svg]:shrink-0 data-[kind=drive]:[&_svg]:text-primary"
              data-kind={place.kind}
              data-active={props.activePath === place.path ? "true" : "false"}
              aria-pressed={
                props.activePath !== undefined
                  ? props.activePath === place.path
                    ? "true"
                    : "false"
                  : undefined
              }
              title={place.path}
              onClick={() => props.onPick(place.path)}
            >
              {place.kind === "drive" ? (
                <IconDrive width={13} height={13} />
              ) : (
                <IconFolder width={13} height={13} />
              )}
              <span class="truncate">{placeLabel(place, props.places)}</span>
            </button>
          )}
        </For>
      </div>
    </Show>
  )
}
