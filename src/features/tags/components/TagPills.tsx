import { For, Show } from "solid-js"
import type { TagDefinition } from "../../../shared/types/shoal"

export function TagPills(props: {
  tags: TagDefinition[]
  max: number
  class?: string
  compact?: boolean
}) {
  const shown = () => props.tags.slice(0, props.max)
  const hidden = () => props.tags.slice(props.max)

  return (
    <Show when={props.tags.length > 0}>
      <span
        class={`inline-flex items-center gap-1 shrink-0 max-w-[45%] max-[640px]:max-w-full overflow-hidden${props.class ? ` ${props.class}` : ""}`}
      >
        <For each={shown()}>
          {(tag) => (
            <span
              class={`inline-flex items-center gap-[0.3rem] px-[0.45rem] py-[0.0625rem] rounded-full text-[0.6875rem] font-medium border border-[color-mix(in_oklab,var(--tag-color,var(--ui-primary))_35%,var(--ui-border))] bg-[color-mix(in_oklab,var(--tag-color,var(--ui-primary))_12%,var(--ui-background))] text-foreground whitespace-nowrap min-w-0 ${props.compact ? "max-w-32" : "max-w-44"}`}
              title={tag.name}
              style={{ "--tag-color": tag.color }}
            >
              <span class="shrink-0 size-1.5 rounded-full bg-[var(--tag-color,var(--ui-primary))]" />
              <span class="min-w-0 truncate">{tag.name}</span>
            </span>
          )}
        </For>
        <Show when={hidden().length > 0}>
          <span
            class="shrink-0 px-0.5 text-[0.6875rem] text-muted-foreground tabular-nums"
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
