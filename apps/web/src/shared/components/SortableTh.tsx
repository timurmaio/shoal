import type { JSX } from "@solidjs/web"

interface SortableThProps {
  label: JSX.Element
  /** Set when the visible label is a symbol. */
  ariaLabel?: string
  active: boolean
  dir: "asc" | "desc"
  onSort: () => void
  class?: string
}

export function SortableTh(props: SortableThProps) {
  return (
    <th
      class={props.class}
      aria-sort={props.active ? (props.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        class="group inline-flex items-center gap-1 -m-1 p-1 border-0 rounded-[calc(var(--ui-radius)*0.75)] bg-transparent text-inherit whitespace-nowrap cursor-pointer hover:text-foreground data-[active=true]:text-foreground"
        aria-label={props.ariaLabel}
        data-active={props.active ? "true" : "false"}
        onClick={() => props.onSort()}
      >
        <span>{props.label}</span>
        <span class="invisible group-data-[active=true]:visible" aria-hidden="true">
          {props.dir === "asc" ? "↑" : "↓"}
        </span>
      </button>
    </th>
  )
}
