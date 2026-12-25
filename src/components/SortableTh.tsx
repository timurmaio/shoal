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
        class="shoal-sort-btn"
        aria-label={props.ariaLabel}
        data-active={props.active ? "true" : "false"}
        onClick={() => props.onSort()}
      >
        <span>{props.label}</span>
        <span class="shoal-sort-arrow" aria-hidden="true">
          {props.dir === "asc" ? "↑" : "↓"}
        </span>
      </button>
    </th>
  )
}
