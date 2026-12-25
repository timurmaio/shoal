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
      <div class="folder-picker-places" role="group" aria-label="Drives and folders">
        <For each={props.places}>
          {(place) => (
            <button
              type="button"
              class="folder-picker-place"
              data-kind={place.kind}
              data-active={props.activePath === place.path ? "true" : "false"}
              title={place.path}
              onClick={() => props.onPick(place.path)}
            >
              {place.kind === "drive" ? (
                <IconDrive width={13} height={13} />
              ) : (
                <IconFolder width={13} height={13} />
              )}
              <span>{placeLabel(place, props.places)}</span>
            </button>
          )}
        </For>
      </div>
    </Show>
  )
}
