import { For, Show } from "solid-js"
import type { TagDefinition } from "../../../shared/types/shoal"

export function TagPills(props: { tags: TagDefinition[]; max: number }) {
  const shown = () => props.tags.slice(0, props.max)
  const hidden = () => props.tags.slice(props.max)

  return (
    <Show when={props.tags.length > 0}>
      <span class="shoal-tags-inline">
        <For each={shown()}>
          {(tag) => (
            <span class="shoal-tag-pill" title={tag.name} style={{ "--tag-color": tag.color }}>
              <span class="shoal-tag-pill-dot" />
              <span class="shoal-truncate">{tag.name}</span>
            </span>
          )}
        </For>
        <Show when={hidden().length > 0}>
          <span
            class="shoal-tag-more tabular"
            title={hidden()
              .map((tag) => tag.name)
              .join(", ")}
          >
            +{hidden().length}
          </span>
        </Show>
      </span>
    </Show>
  )
}
