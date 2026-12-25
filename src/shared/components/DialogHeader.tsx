import type { JSX } from "@solidjs/web"
import { DialogClose, DialogDescription, DialogTitle } from "@ui-sdk/solid/dialog"
import { IconClose } from "./Icons"

interface DialogHeaderProps {
  title: JSX.Element
  description: JSX.Element
  class?: string
}

export function DialogHeader(props: DialogHeaderProps) {
  return (
    <div
      class={`flex items-start justify-between gap-4 shrink-0${props.class ? ` ${props.class}` : ""}`}
    >
      <div class="flex flex-col gap-1 min-w-0 [&_[data-slot=dialog-title]]:text-base [&_[data-slot=dialog-title]]:leading-[1.35] [&_[data-slot=dialog-title]]:tracking-[-0.011em] [&_[data-slot=dialog-description]]:m-0 [&_[data-slot=dialog-description]]:leading-[1.45] [&_[data-slot=dialog-description]]:[overflow-wrap:anywhere]">
        <DialogTitle>{props.title}</DialogTitle>
        <DialogDescription>{props.description}</DialogDescription>
      </div>
      <DialogClose
        class="shrink-0 -mt-1 -me-1.5 border-transparent bg-transparent text-muted-foreground max-[860px]:size-11 max-[860px]:-mt-2.5 max-[860px]:-me-3 max-[860px]:-mb-2"
        aria-label="Close"
      >
        <IconClose width={15} height={15} />
      </DialogClose>
    </div>
  )
}
