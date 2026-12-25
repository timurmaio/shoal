import { For } from "solid-js"

/**
 * Release names are one long word joined by dots and dashes. Offering a break
 * after each separator lets them wrap between parts instead of mid-word.
 */
export function BreakableName(props: { name: string }) {
  return (
    <For each={props.name.split(/(?<=[._\-/])/)}>
      {(part) => (
        <>
          {part}
          <wbr />
        </>
      )}
    </For>
  )
}
